//! Model registry: identifiers, file names, input sizes and download locations.

use std::path::{Path, PathBuf};

/// The background-removal models this tool knows about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, serde::Serialize, serde::Deserialize)]
pub enum ModelId {
    /// `u2netp` — tiny (~4.7 MB), fast, bundled with the app.
    #[default]
    #[serde(rename = "u2netp")]
    U2NetP,
    /// `isnet-general-use` — ~178 MB, good edges, downloaded on demand.
    #[serde(rename = "isnet")]
    IsNetGeneralUse,
    /// `birefnet-general-lite` — ~214 MB, best for fine foliage, downloaded on demand.
    #[serde(rename = "birefnet")]
    BiRefNetGeneralLite,
    /// `birefnet-general` - ~973 MB, highest quality, downloaded on demand.
    #[serde(rename = "birefnet-general")]
    BiRefNetGeneral,
}

/// Static metadata for a model.
#[derive(Debug, Clone, Copy)]
pub struct ModelSpec {
    pub id: ModelId,
    pub name: &'static str,
    pub file_name: &'static str,
    /// Square model input resolution, in pixels.
    pub input_size: u32,
    /// Whether the model ships inside the app bundle.
    pub bundled: bool,
    /// Where to fetch the model from if it is not bundled (plan step 5).
    pub download_url: Option<&'static str>,
    /// Expected SHA-256 of the ONNX file (populated in plan step 5).
    pub sha256: Option<&'static str>,
}

impl ModelId {
    /// All supported models in preference order (fastest first).
    pub const ALL: [ModelId; 4] = [
        ModelId::U2NetP,
        ModelId::IsNetGeneralUse,
        ModelId::BiRefNetGeneralLite,
        ModelId::BiRefNetGeneral,
    ];

    /// Look up the static metadata for this model.
    pub fn spec(self) -> ModelSpec {
        match self {
            ModelId::U2NetP => ModelSpec {
                id: self,
                name: "U2-NetP",
                file_name: "u2netp.onnx",
                input_size: 320,
                bundled: true,
                download_url: Some(
                    "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
                ),
                sha256: Some("309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"),
            },
            ModelId::IsNetGeneralUse => ModelSpec {
                id: self,
                name: "IS-Net (general use)",
                file_name: "isnet-general-use.onnx",
                input_size: 1024,
                bundled: false,
                download_url: Some(
                    "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx",
                ),
                sha256: Some("60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a"),
            },
            ModelId::BiRefNetGeneralLite => ModelSpec {
                id: self,
                name: "BiRefNet (general lite)",
                file_name: "BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx",
                input_size: 1024,
                bundled: false,
                download_url: Some(
                    "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx",
                ),
                sha256: Some("5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333"),
            },
            ModelId::BiRefNetGeneral => ModelSpec {
                id: self,
                name: "BiRefNet (general)",
                file_name: "BiRefNet-general-epoch_244.onnx",
                input_size: 1024,
                bundled: false,
                download_url: Some(
                    "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-epoch_244.onnx",
                ),
                sha256: Some("58f621f00f5d756097615970a88a791584600dcf7c45b18a0a6267535a1ebd3c"),
            },
        }
    }

    /// The ONNX file name for this model.
    pub fn file_name(self) -> &'static str {
        self.spec().file_name
    }

    /// Parse a user-facing model name. Accepts friendly aliases too.
    pub fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "u2netp" | "u2net-p" | "fast" => Some(ModelId::U2NetP),
            "isnet" | "isnet-general-use" | "balanced" => Some(ModelId::IsNetGeneralUse),
            "birefnet" | "birefnet-general-lite" | "high" => Some(ModelId::BiRefNetGeneralLite),
            "birefnet-general" | "birefnet-full" | "max" => Some(ModelId::BiRefNetGeneral),
            _ => None,
        }
    }
}

/// Return the on-disk path a model is expected at inside `models_dir`.
pub fn resolve_model_path(id: ModelId, models_dir: &Path) -> PathBuf {
    models_dir.join(id.file_name())
}

/// Find a model on disk.
///
/// Searches `models_dir` first, then — for bundled models — the `models/`
/// directory next to the current executable and, during development, the
/// crate's own `models/` directory.
pub fn locate_model(id: ModelId, models_dir: &Path) -> Option<PathBuf> {
    let primary = models_dir.join(id.file_name());
    if primary.exists() {
        return Some(primary);
    }

    if id.spec().bundled {
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                let candidate = dir.join("models").join(id.file_name());
                if candidate.exists() {
                    return Some(candidate);
                }
            }
        }

        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("models")
            .join(id.file_name());
        if manifest.exists() {
            return Some(manifest);
        }
    }

    None
}
