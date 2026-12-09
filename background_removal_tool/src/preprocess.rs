//! Image decoding and model-input preparation.

use std::path::Path;

use anyhow::{Context, Result};
use image::RgbImage;

use crate::models::ModelId;

/// The model-ready input tensor data plus the resolution it was built for.
pub struct PreparedInput {
    /// Square model input resolution, in pixels.
    pub size: u32,
    /// NCHW normalized tensor data: `1 * 3 * size * size`, row-major. Populated in plan step 2.
    pub data: Vec<f32>,
}

/// Load an image from disk as 8-bit RGB.
pub fn load_rgb(path: &Path) -> Result<RgbImage> {
    let image =
        image::open(path).with_context(|| format!("failed to open image {}", path.display()))?;
    Ok(image.to_rgb8())
}

/// Resize and normalize `image` into the tensor layout the selected model expects.
pub fn prepare(image: &RgbImage, model: ModelId) -> PreparedInput {
    let size = model.spec().input_size;
    // TODO(plan step 2): resize to `size` and normalize per model
    //   - U2-NetP: ImageNet mean/std
    //   - IS-Net / BiRefNet: per-model mean/std
    let _ = image;
    PreparedInput {
        size,
        data: Vec::new(),
    }
}
