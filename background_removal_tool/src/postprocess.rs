//! Mask post-processing: cleanup, edge-aware refinement, feathering, compositing.

use std::path::Path;

use anyhow::{Context, Result};
use image::{imageops, DynamicImage, GrayImage, Luma, RgbImage, Rgba, RgbaImage};

use crate::infer::Mask;
use crate::BgRemoveOptions;

/// Turn a raw saliency mask into a full-resolution alpha channel (`0..=255`).
pub fn refine_mask(mask: &Mask, image: &RgbImage, opts: &BgRemoveOptions) -> Vec<u8> {
    let (out_w, out_h) = image.dimensions();
    let (w, h) = (out_w as usize, out_h as usize);

    // Upscale the saliency mask to the source resolution.
    let mut gray = GrayImage::new(mask.width, mask.height);
    for (index, &value) in mask.data.iter().enumerate() {
        let x = index as u32 % mask.width;
        let y = index as u32 / mask.width;
        let alpha = (value.clamp(0.0, 1.0) * 255.0).round() as u8;
        gray.put_pixel(x, y, Luma([alpha]));
    }
    let resized = imageops::resize(&gray, out_w, out_h, imageops::FilterType::Triangle);
    let mut alpha: Vec<f32> = resized.pixels().map(|pixel| pixel[0] as f32 / 255.0).collect();

    // Light morphological cleanup: open (drop specks) then close (fill pinholes).
    alpha = morph(&alpha, w, h, 1, true);
    alpha = morph(&alpha, w, h, 1, false);
    alpha = morph(&alpha, w, h, 1, false);
    alpha = morph(&alpha, w, h, 1, true);

    // Optional edge-aware refinement using the source image as a guide.
    // Only the uncertain edge band is blended toward the guided result so solid
    // foreground/background regions stay stable.
    if opts.refine_alpha {
        let guide = luma(image);
        let radius = ((out_w.max(out_h) as f32 / 192.0).round() as usize).clamp(6, 16);
        let refined = guided_filter(&guide, &alpha, w, h, radius, 1e-4);
        for (value, refined_value) in alpha.iter_mut().zip(refined) {
            let confidence = ((*value - 0.5).abs() * 2.0).clamp(0.0, 1.0);
            let edge_mix = 1.0 - confidence;
            *value = (*value * (1.0 - edge_mix) + refined_value * edge_mix).clamp(0.0, 1.0);
        }
    }

    // Feather the edge with a small box blur.
    if opts.feather_px > 0.0 {
        let radius = opts.feather_px.round().max(1.0) as usize;
        alpha = box_filter(&alpha, w, h, radius);
    }

    // Optional hard threshold.
    if let Some(threshold) = opts.threshold {
        let threshold = threshold.clamp(0.0, 1.0);
        for value in &mut alpha {
            *value = if *value >= threshold { 1.0 } else { 0.0 };
        }
    }

    // Optional matte choke: erode (positive) or dilate (negative) to remove fringes.
    if opts.matte_choke_px != 0 {
        let radius = opts.matte_choke_px.unsigned_abs() as usize;
        alpha = morph(&alpha, w, h, radius, opts.matte_choke_px > 0);
    }

    alpha
        .iter()
        .map(|value| (value.clamp(0.0, 1.0) * 255.0).round() as u8)
        .collect()
}

/// Perceived luminance of `image`, normalized to `0.0..=1.0`.
fn luma(image: &RgbImage) -> Vec<f32> {
    image
        .pixels()
        .map(|p| (0.299 * p[0] as f32 + 0.587 * p[1] as f32 + 0.114 * p[2] as f32) / 255.0)
        .collect()
}

/// Min/max filter (erode/dilate) with a square structuring element.
/// Implemented as two 1D passes (separable), so cost is O(W*H*r) instead of O(W*H*r^2).
#[allow(clippy::needless_range_loop)]
fn morph(src: &[f32], width: usize, height: usize, radius: usize, erode: bool) -> Vec<f32> {
    if radius == 0 {
        return src.to_vec();
    }

    let r = radius as isize;
    let (w, h) = (width as isize, height as isize);
    let mut horizontal = vec![0f32; src.len()];

    for y in 0..h {
        for x in 0..w {
            let mut value = if erode { 1.0f32 } else { 0.0f32 };
            for dx in -r..=r {
                let nx = x + dx;
                let sample = if nx < 0 || nx >= w {
                    0.0
                } else {
                    src[(y * w + nx) as usize]
                };
                value = if erode { value.min(sample) } else { value.max(sample) };
            }
            horizontal[(y * w + x) as usize] = value;
        }
    }

    let mut out = vec![0f32; src.len()];
    for y in 0..h {
        for x in 0..w {
            let mut value = if erode { 1.0f32 } else { 0.0f32 };
            for dy in -r..=r {
                let ny = y + dy;
                let sample = if ny < 0 || ny >= h {
                    0.0
                } else {
                    horizontal[(ny * w + x) as usize]
                };
                value = if erode { value.min(sample) } else { value.max(sample) };
            }
            out[(y * w + x) as usize] = value;
        }
    }

    out
}

/// Mean filter over a `(2*radius+1)` square window, using an integral image.
#[allow(clippy::needless_range_loop)]
fn box_filter(src: &[f32], width: usize, height: usize, radius: usize) -> Vec<f32> {
    let stride = width + 1;
    let mut integral = vec![0f64; stride * (height + 1)];
    for y in 0..height {
        for x in 0..width {
            let value = src[y * width + x] as f64;
            integral[(y + 1) * stride + (x + 1)] =
                value + integral[y * stride + (x + 1)] + integral[(y + 1) * stride + x]
                    - integral[y * stride + x];
        }
    }

    let mut out = vec![0f32; src.len()];
    for y in 0..height {
        for x in 0..width {
            let x0 = x.saturating_sub(radius);
            let y0 = y.saturating_sub(radius);
            let x1 = (x + radius).min(width - 1);
            let y1 = (y + radius).min(height - 1);
            let sum = integral[(y1 + 1) * stride + (x1 + 1)]
                - integral[y0 * stride + (x1 + 1)]
                - integral[(y1 + 1) * stride + x0]
                + integral[y0 * stride + x0];
            let count = (x1 - x0 + 1) * (y1 - y0 + 1);
            out[y * width + x] = (sum / count as f64) as f32;
        }
    }

    out
}

/// Guided filter (He et al.) aligning a soft mask `input` to the `guide` edges.
#[allow(clippy::needless_range_loop)]
fn guided_filter(
    guide: &[f32],
    input: &[f32],
    width: usize,
    height: usize,
    radius: usize,
    eps: f32,
) -> Vec<f32> {
    let mean_guide = box_filter(guide, width, height, radius);
    let mean_input = box_filter(input, width, height, radius);

    let guide_sq: Vec<f32> = guide.iter().map(|v| v * v).collect();
    let guide_input: Vec<f32> = guide.iter().zip(input).map(|(g, p)| g * p).collect();
    let mean_guide_sq = box_filter(&guide_sq, width, height, radius);
    let mean_guide_input = box_filter(&guide_input, width, height, radius);

    let len = width * height;
    let mut a = vec![0f32; len];
    let mut b = vec![0f32; len];
    for i in 0..len {
        let variance = mean_guide_sq[i] - mean_guide[i] * mean_guide[i];
        let covariance = mean_guide_input[i] - mean_guide[i] * mean_input[i];
        a[i] = covariance / (variance + eps);
        b[i] = mean_input[i] - a[i] * mean_guide[i];
    }

    let mean_a = box_filter(&a, width, height, radius);
    let mean_b = box_filter(&b, width, height, radius);

    let mut out = vec![0f32; len];
    for i in 0..len {
        out[i] = (mean_a[i] * guide[i] + mean_b[i]).clamp(0.0, 1.0);
    }
    out
}

/// Apply `alpha` as the alpha channel of `image`.
///
/// Semi-transparent edge pixels are color-decontaminated (defringed) so halos
/// from the original background don't show up against new backdrops/billboards.
pub fn composite(image: &RgbImage, alpha: &[u8]) -> RgbaImage {
    let (width, height) = image.dimensions();
    let (w, h) = (width as usize, height as usize);
    let alpha_f: Vec<f32> = alpha.iter().map(|&v| v as f32 / 255.0).collect();
    let (fr, fg, fb) = defringe_colors(image, &alpha_f, w, h);

    let mut out = RgbaImage::new(width, height);
    for (index, (x, y, pixel)) in image.enumerate_pixels().enumerate() {
        let a = alpha.get(index).copied().unwrap_or(255);
        let (r, g, b) = if a == 0 || a == 255 {
            (pixel[0], pixel[1], pixel[2])
        } else {
            (fr[index], fg[index], fb[index])
        };
        out.put_pixel(x, y, Rgba([r, g, b, a]));
    }
    out
}

fn defringe_colors(
    image: &RgbImage,
    alpha: &[f32],
    width: usize,
    height: usize,
) -> (Vec<u8>, Vec<u8>, Vec<u8>) {
    let len = width * height;
    let mut premul_r = vec![0f32; len];
    let mut premul_g = vec![0f32; len];
    let mut premul_b = vec![0f32; len];
    let mut weight = vec![0f32; len];

    for (index, pixel) in image.pixels().enumerate() {
        let a = alpha[index];
        if a > 0.0 {
            premul_r[index] = pixel[0] as f32 * a;
            premul_g[index] = pixel[1] as f32 * a;
            premul_b[index] = pixel[2] as f32 * a;
            weight[index] = a;
        }
    }

    let radius = 6;
    let premul_r = box_filter(&premul_r, width, height, radius);
    let premul_g = box_filter(&premul_g, width, height, radius);
    let premul_b = box_filter(&premul_b, width, height, radius);
    let weight = box_filter(&weight, width, height, radius);

    let mut out_r = vec![0u8; len];
    let mut out_g = vec![0u8; len];
    let mut out_b = vec![0u8; len];
    for i in 0..len {
        if weight[i] > 1e-6 {
            out_r[i] = (premul_r[i] / weight[i]).clamp(0.0, 255.0).round() as u8;
            out_g[i] = (premul_g[i] / weight[i]).clamp(0.0, 255.0).round() as u8;
            out_b[i] = (premul_b[i] / weight[i]).clamp(0.0, 255.0).round() as u8;
        } else {
            let pixel = image.get_pixel((i % width) as u32, (i / width) as u32);
            out_r[i] = pixel[0];
            out_g[i] = pixel[1];
            out_b[i] = pixel[2];
        }
    }

    (out_r, out_g, out_b)
}

/// Write an RGBA image to disk (format inferred from the file extension).
pub fn save_rgba(image: &RgbaImage, output: &Path) -> Result<()> {
    DynamicImage::ImageRgba8(image.clone())
        .save(output)
        .with_context(|| format!("failed to save {}", output.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ModelId;

    #[test]
    fn composite_defringes_transparent_edges() {
        let mut image = RgbImage::new(3, 1);
        image.put_pixel(0, 0, image::Rgb([255, 0, 0]));
        image.put_pixel(1, 0, image::Rgb([0, 255, 0])); // green background bleed
        image.put_pixel(2, 0, image::Rgb([0, 0, 255]));

        let alpha = vec![255, 128, 0];
        let out = composite(&image, &alpha);

        assert_eq!(out.get_pixel(0, 0).0, [255, 0, 0, 255]);
        assert_eq!(out.get_pixel(2, 0).0, [0, 0, 255, 0]);
        // Edge pixel should be pulled toward nearby opaque foreground, not pure green.
        let edge = out.get_pixel(1, 0).0;
        assert!(edge[0] > edge[1]);
        assert_eq!(edge[3], 128);
    }

    #[test]
    fn refine_mask_keeps_confident_regions() {
        let mut image = RgbImage::new(32, 32);
        for y in 0..32 {
            for x in 0..32 {
                let color = if x < 16 { [200, 40, 40] } else { [240, 240, 240] };
                image.put_pixel(x, y, image::Rgb(color));
            }
        }
        let mut data = vec![0.0f32; 32 * 32];
        for y in 0..32 {
            for x in 0..16 {
                data[y * 32 + x] = 1.0;
            }
        }
        let mask = Mask {
            width: 32,
            height: 32,
            data,
        };
        let opts = BgRemoveOptions {
            model: ModelId::U2NetP,
            feather_px: 0.0,
            refine_alpha: true,
            threshold: None,
            matte_choke_px: 0,
            allow_download: false,
        };

        let alpha = refine_mask(&mask, &image, &opts);
        assert!(alpha[32 * 8 + 4] > 240);
        assert!(alpha[32 * 8 + 27] < 15);
    }
}
