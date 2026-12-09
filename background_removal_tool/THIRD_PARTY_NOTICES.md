# Third-Party Notices (Background Removal)

This tool runs local ONNX model weights. The model weights are third-party assets and keep their original licenses.

## Bundled / supported model weights

| Model | Upstream | License | Source |
|---|---|---|---|
| U2-NetP (`u2netp.onnx`) | U^2-Net (Xuebin Qin et al.), ONNX export distributed via rembg release assets | Apache-2.0 | https://github.com/xuebinqin/U-2-Net / https://github.com/danielgatis/rembg/releases/tag/v0.0.0 |
| IS-Net General Use (`isnet-general-use.onnx`) | DIS/IS-Net (Xuebin Qin et al.), ONNX export distributed via rembg release assets | Apache-2.0 | https://github.com/xuebinqin/DIS / https://github.com/danielgatis/rembg/releases/tag/v0.0.0 |
| BiRefNet General Lite (`BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx`) | BiRefNet (ZhengPeng7 et al.), ONNX export distributed via rembg/BiRefNet release assets | MIT | https://github.com/ZhengPeng7/BiRefNet / https://github.com/danielgatis/rembg/releases/tag/v0.0.0 |

## Runtime / libraries

- ONNX Runtime is used through the Rust `ort` crate; ONNX Runtime binaries are subject to their upstream license/terms.
- Rust crate dependencies are under their respective licenses (see `Cargo.lock` / crate metadata).

## Notes

- Only Apache-2.0 / MIT model weights are configured by default.
- Do not add non-commercial/restricted model weights (e.g. BRIA RMBG variants requiring a commercial agreement) without an explicit license review.
