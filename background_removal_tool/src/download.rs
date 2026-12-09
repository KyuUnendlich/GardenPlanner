//! On-demand model downloading with SHA-256 verification and atomic writes.
//!
//! Downloads stream into a temporary `<file>.onnx.part` next to the target,
//! are hashed as they arrive, and only become visible under their real name
//! after the checksum matches — so an interrupted or tampered download never
//! leaves a half-written model behind.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::models::{locate_model, resolve_model_path, ModelId};
use crate::{BgProgress, BgRemoveError};

/// Emit at most one progress event per this many bytes.
const PROGRESS_STEP_BYTES: u64 = 1 << 20;

/// Return a path to `model`, downloading it into `models_dir` if needed.
///
/// When the model is already on disk it is returned untouched. When it is
/// missing the download only happens if `allow_download` is set.
pub(crate) fn ensure_model(
    model: ModelId,
    models_dir: &Path,
    allow_download: bool,
    on_progress: &mut dyn FnMut(BgProgress),
) -> Result<PathBuf, BgRemoveError> {
    if let Some(path) = locate_model(model, models_dir) {
        return Ok(path);
    }

    if !allow_download {
        return Err(BgRemoveError::ModelMissing(
            resolve_model_path(model, models_dir)
                .display()
                .to_string(),
        ));
    }

    let spec = model.spec();
    let url = spec.download_url.ok_or_else(|| {
        BgRemoveError::Download(format!("no download URL is configured for {}", spec.name))
    })?;

    fs::create_dir_all(models_dir)?;
    let final_path = models_dir.join(spec.file_name);
    let part_path = final_path.with_extension("onnx.part");

    if let Err(err) = download_to(url, &part_path, spec.sha256, model, on_progress) {
        let _ = fs::remove_file(&part_path);
        return Err(err);
    }

    fs::rename(&part_path, &final_path)?;
    Ok(final_path)
}

/// Stream `url` into `dest`, hashing as we go, then verify against `expected_sha256`.
fn download_to(
    url: &str,
    dest: &Path,
    expected_sha256: Option<&str>,
    model: ModelId,
    on_progress: &mut dyn FnMut(BgProgress),
) -> Result<(), BgRemoveError> {
    let client = reqwest::blocking::Client::builder()
        .user_agent(concat!("gardenplanner-bg-removal/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| BgRemoveError::Download(format!("could not create HTTP client: {e}")))?;

    let mut response = client
        .get(url)
        .send()
        .map_err(|e| BgRemoveError::Download(format!("could not reach {url}: {e}")))?;

    let status = response.status();
    if !status.is_success() {
        return Err(BgRemoveError::Download(format!(
            "download of {url} failed with HTTP {status}"
        )));
    }

    let total = response.content_length();
    let mut file = File::create(dest)?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_reported: u64 = 0;
    let mut buffer = [0u8; 64 * 1024];

    on_progress(BgProgress::Download {
        model,
        downloaded,
        total,
    });

    loop {
        let read = response
            .read(&mut buffer)
            .map_err(|e| BgRemoveError::Download(format!("download interrupted: {e}")))?;
        if read == 0 {
            break;
        }

        file.write_all(&buffer[..read])?;
        hasher.update(&buffer[..read]);
        downloaded += read as u64;

        if downloaded - last_reported >= PROGRESS_STEP_BYTES || Some(downloaded) == total {
            on_progress(BgProgress::Download {
                model,
                downloaded,
                total,
            });
            last_reported = downloaded;
        }
    }

    file.sync_all()?;
    drop(file);

    on_progress(BgProgress::Download {
        model,
        downloaded,
        total,
    });

    let digest = hasher.finalize();
    let actual = to_hex(digest.as_slice());
    if let Some(expected) = expected_sha256 {
        if !actual.eq_ignore_ascii_case(expected) {
            return Err(BgRemoveError::Checksum {
                expected: expected.to_string(),
                actual,
            });
        }
    }

    Ok(())
}

fn to_hex(bytes: &[u8]) -> String {
    use std::fmt::Write as _;

    let mut hex = String::with_capacity(bytes.len() * 2);
    for &byte in bytes {
        let _ = write!(hex, "{byte:02x}");
    }
    hex
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "downloads the 4.7 MB u2netp model from the network"]
    fn downloads_and_verifies_model() {
        let dir = std::env::temp_dir().join("bg-removal-download-test");
        fs::create_dir_all(&dir).unwrap();
        let dest = dir.join("u2netp.onnx.part");
        let spec = ModelId::U2NetP.spec();

        download_to(
            spec.download_url.unwrap(),
            &dest,
            spec.sha256,
            ModelId::U2NetP,
            &mut |_| {},
        )
        .unwrap();

        assert_eq!(fs::read(&dest).unwrap().len(), 4_574_861);
        let _ = fs::remove_file(&dest);
    }
}
