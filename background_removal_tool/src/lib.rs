//! Offline background removal (cutout) for the GardenPlanner background-removal tool.
//!
//! Feed an image plus optional parameters and get back an RGBA cutout with a
//! transparent background. Models run locally through ONNX Runtime — no network,
//! Python or GPU required at runtime.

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
}

impl Default for BgRemoveOptions {
    fn default() -> Self {
        Self {
            model: ModelId::U2NetP,
            feather_px: 1.0,
            refine_alpha: false,
            threshold: None,
            matte_choke_px: 0,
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
    /// Underlying I/O failure.
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}

/// Remove the background from `input`, writing an RGBA PNG cutout to `output`.
///
/// `models_dir` is where non-bundled models live (and are downloaded to).
pub fn remove_background(
    input: &Path,
    output: &Path,
    opts: &BgRemoveOptions,
    models_dir: &Path,
) -> Result<(), BgRemoveError> {
    let model_path = models::resolve_model_path(opts.model, models_dir);
    if !model_path.exists() {
        return Err(BgRemoveError::ModelMissing(model_path.display().to_string()));
    }

    let image = preprocess::load_rgb(input).map_err(|e| BgRemoveError::Decode(e.to_string()))?;
    let prepared = preprocess::prepare(&image, opts.model);

    let mut session =
        infer::load_session(&model_path).map_err(|e| BgRemoveError::Inference(e.to_string()))?;
    let mask = infer::run_mask(&mut session, opts.model, &prepared)
        .map_err(|e| BgRemoveError::Inference(e.to_string()))?;

    let alpha = postprocess::refine_mask(&mask, image.width(), image.height(), opts);
    let cutout = postprocess::composite(&image, &alpha);
    postprocess::save_rgba(&cutout, output).map_err(|e| BgRemoveError::Encode(e.to_string()))?;
    Ok(())
}
