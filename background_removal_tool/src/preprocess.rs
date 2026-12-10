//! Image decoding and model-input preparation.

use std::path::Path;

use anyhow::{Context, Result};
use image::imageops::FilterType;
use image::RgbImage;

use crate::models::ModelId;

/// The model-ready input tensor data plus the resolution it was built for.
pub struct PreparedInput {
    /// Square model input resolution, in pixels.
    pub size: u32,
    /// NCHW normalized tensor data: `1 * 3 * size * size`, row-major.
    pub data: Vec<f32>,
}

/// Load an image from disk as 8-bit RGB.
pub fn load_rgb(path: &Path) -> Result<RgbImage> {
    let image =
        image::open(path).with_context(|| format!("failed to open image {}", path.display()))?;
    Ok(image.to_rgb8())
}

/// Per-model normalization constants `(mean, std)`, in RGB order.
fn normalization(model: ModelId) -> ([f32; 3], [f32; 3]) {
    match model {
        // ImageNet mean/std, matching rembg's U²-Net and BiRefNet preprocessing.
        ModelId::U2NetP | ModelId::BiRefNetGeneralLite | ModelId::BiRefNetGeneral => {
            ([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])
        }
        // DIS / IS-Net: pixels scaled to 0..=1, mean 0.5, std 1.0.
        ModelId::IsNetGeneralUse => ([0.5, 0.5, 0.5], [1.0, 1.0, 1.0]),
    }
}

/// Resize and normalize `image` into the NCHW tensor layout the selected model expects.
pub fn prepare(image: &RgbImage, model: ModelId) -> PreparedInput {
    let size = model.spec().input_size;
    let resized = image::imageops::resize(image, size, size, FilterType::Triangle);
    let (mean, std) = normalization(model);

    let s = size as usize;
    let plane = s * s;
    let mut data = vec![0f32; 3 * plane];
    for (x, y, px) in resized.enumerate_pixels() {
        let (x, y) = (x as usize, y as usize);
        for (channel, value) in px.0.iter().enumerate() {
            let normalized = (*value as f32 / 255.0 - mean[channel]) / std[channel];
            data[channel * plane + y * s + x] = normalized;
        }
    }

    PreparedInput { size, data }
}
