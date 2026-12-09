# Background Removal (Cutout / Alpha Matting) — Implementation Plan

> Terminology: the process of isolating a subject from its background and returning a
> transparent PNG is commonly called **background removal** (a.k.a. **background
> segmentation**, **image cutout**, or **alpha matting**). This document uses
> "background removal" and "cutout" interchangeably.

## 1. Goal & Scope

Build a **standalone background-removal tool** that:

- Takes an input image + optional parameters.
- Runs a local ONNX model (no network, no Python, no GPU required at runtime).
- Returns a transparent (RGBA) cutout of the subject.
- Ships as part of the GardenPlanner bundle but is usable on its own from the command line.

It must be shareable with family on ordinary laptops: install the app, it just works
offline. Models are **data files bundled in the installer** (not a service to run).

## 2. Recommended Approach

- **Runtime:** Rust using the [`ort`](https://crates.io/crates/ort) crate (ONNX Runtime).
- **Default model (bundled):** `u2netp` (~4.7 MB, Apache-2.0) — tiny, fast on CPU.
- **Optional high-quality models (download on first use):**
  - `isnet-general-use` (~178 MB, Apache-2.0) — good edges, ~1 s CPU.
  - `birefnet-general-lite` (~214 MB, MIT) — best for foliage/thin leaves, ~6 s CPU.
- **Post-processing:** mask cleanup + feathering + optional edge refinement to reduce halos.
- **Delivery:** one shared library crate used by both a CLI binary and a Tauri command.

## 3. Architecture

Use a Cargo **workspace** so the tool is genuinely separate from GardenPlanner but shared.

```
GardenPlanner/
├─ Cargo.toml                       # [workspace] members = ["src-tauri", "background_removal_tool"]
├─ background_removal_tool/         # standalone, reusable cutout tool
│  ├─ Cargo.toml
│  ├─ Background Removal Plan.md
│  └─ src/
│     ├─ lib.rs                     # public API: remove_background(...)
│     ├─ models.rs                  # model registry, sizes, checksums, download
│     ├─ preprocess.rs              # decode, resize, normalize
│     ├─ infer.rs                   # ort session, run model
│     ├─ postprocess.rs             # mask cleanup, feather, alpha refine, composite
│     └─ bin/bg-removal.rs          # CLI entry point
└─ src-tauri/
   ├─ Cargo.toml                    # add: bg-removal = { path = "../background_removal_tool" }
   ├─ tauri.conf.json          # bundle u2netp.onnx as a resource
   └─ src/lib.rs               # expose #[tauri::command] remove_background
```

Components:

1. **`bg-removal` library** — all logic, no UI, no Tauri dependency. Reusable.
2. **`bg-removal` CLI** — `bg-removal --input a.jpg --output a.png --model u2netp`.
3. **Tauri command** — thin wrapper called from the React frontend.

## 4. Models & Licensing

| Model | Size | CPU speed | License | Ship |
|---|---|---|---|---|
| `u2netp` | 4.7 MB | <0.5 s | Apache-2.0 | **bundled default** |
| `isnet-general-use` | ~178 MB | ~1 s | Apache-2.0 | on-demand |
| `birefnet-general-lite` | ~214 MB | ~6 s | MIT | on-demand |
| `birefnet-general` (full) | ~977 MB | ~10 s | MIT | optional/future |

- Only **Apache-2.0 / MIT** weights are used → safe to redistribute.
- Do **not** ship Bria RMBG weights (commercial agreement required).
- Record each model's SHA-256 in `models.rs` and verify after download/before load.

Model sources (official, checksummed): `github.com/danielgatis/rembg/releases/download/v0.0.0/`.

## 5. Model Management

- **Bundled:** `u2netp.onnx` included via Tauri `bundle.resources` and resolved with
  `app.path().resolve("models/u2netp.onnx", BaseDirectory::Resource)`.
- **On-demand:** `isnet-general-use` / `birefnet-general-lite` downloaded from the URL
  above into the app data dir (`app.path().app_data_dir()/models/`), with SHA-256
  verification and atomic write (`.part` → rename).
- **CLI default model dir:** `--models-dir` flag, else `%APPDATA%/GardenPlanner/models`
  on Windows / `~/.cache/gardenplanner/models` elsewhere.
- Cache loaded `ort::Session` per model so repeat calls don't re-parse the graph.

## 6. Image Pipeline

1. **Decode** input (`image` crate; support PNG/JPEG/WebP).
2. **Preserve original size**; downscale a copy to the model input resolution.
3. **Preprocess per model:**
   - `u2netp`: resize 320×320, RGB, ImageNet mean/std.
   - `isnet-general-use`: resize 1024×1024, mean 0.5, std 1.0.
   - `birefnet-general-lite`: ImageNet mean/std, sigmoid applied to the output logits.
4. **Inference** → single-channel saliency mask.
5. **Post-process mask:**
   - Min-max normalize.
   - Resize back to original with LANCZOS.
   - Morphological open/close (remove specks, fill pinholes).
   - Optional **feather / edge blur** (1–2 px) and **matte choke** to kill fringe halos.
   - Optional **alpha matting refinement** (guided filter / closed-form) for thin detail.
6. **Composite** mask as alpha onto original RGB → RGBA.
7. **Encode** premultiplied RGBA PNG (or WebP) to avoid dark fringes in 3D billboards.

## 7. Public API (library)

```rust
pub struct BgRemoveOptions {
    pub model: ModelId,          // U2NetP | IsNet | BiRefNetLite
    pub feather_px: f32,         // default 1.0
    pub refine_alpha: bool,      // guided filter edge refine
    pub threshold: Option<f32>,  // optional binarize
    pub matte_choke_px: i32,     // shrink mask to remove halo
}

pub enum BgRemoveError { ModelNotFound, Download(String), Decode(String), Inference(String) }

pub fn remove_background(
    input: &std::path::Path,
    output: &std::path::Path,
    opts: &BgRemoveOptions,
    models_dir: &std::path::Path,
) -> Result<(), BgRemoveError>;
```

## 8. CLI Interface

```
bg-removal --input plant.jpg --output plant.png \
           [--model u2netp|isnet-general-use|birefnet-general-lite] \
           [--models-dir DIR] [--feather 1.0] [--refine] \
           [--threshold 0.5] [--choke 0] [--allow-download]
```

- `clap` for parsing.
- `--allow-download` gates network model fetches (default off → error if missing).
- Exit non-zero with clear error on missing model / bad input.

## 9. Tauri Integration

```rust
#[tauri::command]
async fn remove_background(
    app: tauri::AppHandle,
    input_path: String,
    output_path: String,
    model: Option<String>,
    opts: Option<BgRemoveOptions>,
) -> Result<(), String> { /* resolve paths, call lib */ }
```

- Resolve bundled resource for `u2netp`; app-data dir for downloads.
- Emit progress events (`bg-progress`) for download/inference.
- Frontend (React): pick image → choose quality tier → call command → get output path.
- Register command in `src-tauri/src/lib.rs` invoke handler.

## 10. Implementation Phases

1. **Scaffold workspace + crate** — `background_removal_tool`, CLI skeleton, `ort` + `image` deps. *(done)*
2. **Bundled `u2netp` end-to-end** — decode → infer → mask → RGBA PNG via CLI. *(done)*
3. **Pre/post-processing** — feather, choke, threshold, morphology, session caching. *(done)*
4. **Tauri command + resource bundling** — `bundle.resources`, path resolution, invoke from UI. *(done)*
5. **On-demand model download** — reqwest, SHA-256 verify, atomic write, progress events. *(done)*
6. **High-quality models** — wire IS-Net and BiRefNet-lite pipelines + quality toggle in UI. *(done)*
7. **Alpha refinement** (optional)** — guided filter / closed-form matting for thin leaves. *(done: guided filter blended on edge band + foreground-color defringe)*
8. **Packaging & docs** — installer size check, README, license attributions. *(done)*

## 11. Testing

- **Unit:** preprocessing shapes/normalization, mask resize, composite (synthetic images).
- **Golden images:** one simple cutout + one thin-foliage image per model; assert IoU/alpha
  bounds against saved references.
- **CLI smoke:** run against fixtures, verify output has alpha channel & expected size.
- **Cross-platform:** Windows (primary), macOS, Linux build checks.
- **Perf sanity:** u2netp <1 s, isnet ~1 s, birefnet-lite <10 s on a mid laptop CPU.

## 12. Packaging

- `tauri.conf.json` → `bundle.resources`: `["../background_removal_tool/models/u2netp.onnx"]`
  (or copy into `src-tauri/resources/`).
- Keep base installer small (~5 MB model). Highest-quality models stay off-installer.
- Verify `ort` static/dynamic runtime linking per target (bundle ONNX Runtime dylib as needed).

## 13. Risks / Notes

- **Thin foliage/stems** are the hardest case; `u2netp` will halo — steer users to
  IS-Net/BiRefNet via the quality toggle.
- **WebView locally** can run WASM models, but native `ort` is faster and simpler for a
  desktop bundle → prefer native.
- **License hygiene:** keep to Apache-2.0/MIT weights; attribute in an About/Licenses screen.
- **Installer size vs quality:** resolve via bundled-small + on-demand-high-quality design.

## 14. Future Enhancements

- Batch mode (folder → folder).
- Automatic model router (pick cheapest model that yields good edges).
- GPU execution provider (DirectML/CoreML) toggle for fast high-quality on capable machines.
- Interactive trimap/paint for difficult cutouts (brush to fix mask).
