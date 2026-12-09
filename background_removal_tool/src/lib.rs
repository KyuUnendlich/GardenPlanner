//! Offline background removal (cutout) for the GardenPlanner background-removal tool.
//!
//! Feed an image plus optional parameters and get back an RGBA cutout with a
//! transparent background. Models run locally through ONNX Runtime — no network,
//! Python or GPU required at runtime.

mod download;

pub mod infer;
pub mod models;
pub mod postprocess;
pub mod preprocess;

use std::path::Path;

pub use models::ModelId;

/// Parameters that control how a cutout is produced.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct BgRemoveOptions {
    /// Which model to run.
    pub model: ModelId,
    /// Feather (blur) applied to the mask edge, in pixels. `0` disables.
    pub feather_px: f32,
    /// Refine mask edges with an alpha-matting / guided-filter pass.
    pub refine_alpha: bool,
    /// Optional hard threshold (`0.0..=1.0`). `None` keeps a soft mask.
    pub threshold: Option<f32>,
    /// Shrink the mask by this many pixels to remove fringe halos.
    pub matte_choke_px: i32,
    /// Allow fetching a missing model over the network.
    pub allow_download: bool,
}

impl Default for BgRemoveOptions {
    fn default() -> Self {
        Self {
            model: ModelId::U2NetP,
            feather_px: 1.0,
            refine_alpha: false,
            threshold: None,
            matte_choke_px: 0,
            allow_download: false,
        }
    }
}

/// Errors produced by the background-removal pipeline.
#[derive(Debug, thiserror::Error)]
pub enum BgRemoveError {
    /// The requested model is not present in `models_dir` (and was not downloaded).
    #[error("model not available at {0}")]
    ModelMissing(String),
    /// The input image could not be decoded.
    #[error("failed to decode image: {0}")]
    Decode(String),
    /// ONNX inference failed.
    #[error("inference failed: {0}")]
    Inference(String),
    /// The output image could not be encoded or written.
    #[error("failed to write output: {0}")]
    Encode(String),
    /// A model download failed.
    #[error("failed to download model: {0}")]
    Download(String),
    /// A downloaded model failed checksum verification.
    #[error("checksum mismatch for downloaded model: expected {expected}, got {actual}")]
    Checksum { expected: String, actual: String },
    /// Underlying I/O failure.
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}

/// Progress reported while a cutout is produced.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum BgProgress {
    /// A model file is being downloaded.
    Download {
        model: ModelId,
        downloaded: u64,
        total: Option<u64>,
    },
    /// The model is loaded and inference is running.
    Inference,
}

/// Remove the background from `input`, writing an RGBA PNG cutout to `output`.
///
/// `models_dir` is where downloadable models live. A missing model is fetched
/// only when [`BgRemoveOptions::allow_download`] is set.
pub fn remove_background(
    input: &Path,
    output: &Path,
    opts: &BgRemoveOptions,
    models_dir: &Path,
) -> Result<(), BgRemoveError> {
    remove_background_with_progress(input, output, opts, models_dir, &mut |_| {})
}

/// Like [`remove_background`], but reports download/inference progress.
pub fn remove_background_with_progress(
    input: &Path,
    output: &Path,
    opts: &BgRemoveOptions,
    models_dir: &Path,
    on_progress: &mut dyn FnMut(BgProgress),
) -> Result<(), BgRemoveError> {
    let model_path =
        download::ensure_model(opts.model, models_dir, opts.allow_download, on_progress)?;

    let image = preprocess::load_rgb(input).map_err(|e| BgRemoveError::Decode(e.to_string()))?;
    let prepared = preprocess::prepare(&image, opts.model);

    on_progress(BgProgress::Inference);
    let mask = infer::run(&model_path, opts.model, &prepared)
        .map_err(|e| BgRemoveError::Inference(e.to_string()))?;

    let alpha = postprocess::refine_mask(&mask, &image, opts);
    let cutout = postprocess::composite(&image, &alpha);
    postprocess::save_rgba(&cutout, output).map_err(|e| BgRemoveError::Encode(e.to_string()))?;
    Ok(())
}
