//! Mask post-processing: refinement, compositing and encoding.

use std::path::Path;

use anyhow::{Context, Result};
use image::{DynamicImage, Rgb, RgbImage, Rgba, RgbaImage};

use crate::BgRemoveOptions;

/// Turn a raw saliency mask into a full-resolution alpha channel (`0..=255`).
pub fn refine_mask(mask: &[f32], width: u32, height: u32, opts: &BgRemoveOptions) -> Vec<u8> {
    // TODO(plan step 3): normalize, resize to (width, height), morphological cleanup,
    //   feather (opts.feather_px), threshold (opts.threshold) and choke (opts.matte_choke_px).
    let _ = (mask, opts);
    vec![255u8; width as usize * height as usize]
}

/// Apply `alpha` as the alpha channel of `image`.
pub fn composite(image: &RgbImage, alpha: &[u8]) -> RgbaImage {
    let (width, height) = image.dimensions();
    let mut out = RgbaImage::new(width, height);
    for (index, (x, y, Rgb([r, g, b]))) in image.enumerate_pixels().enumerate() {
        let a = alpha.get(index).copied().unwrap_or(255);
        out.put_pixel(x, y, Rgba([*r, *g, *b, a]));
    }
    out
}

/// Write an RGBA image to disk (format inferred from the file extension).
pub fn save_rgba(image: &RgbaImage, output: &Path) -> Result<()> {
    DynamicImage::ImageRgba8(image.clone())
        .save(output)
        .with_context(|| format!("failed to save {}", output.display()))
}
