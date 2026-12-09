# Background Removal Tool

Standalone offline background-removal (cutout) tool for GardenPlanner. It runs ONNX models locally via `ort` (ONNX Runtime) and writes a transparent RGBA PNG.

## CLI

```powershell
cargo run -p bg-removal -- --input plant.jpg --output plant.png
```

Options:

- `-m, --model <u2netp|isnet|birefnet>` model/quality (default: `u2netp`)
- `--models-dir <DIR>` where `.onnx` models are stored
- `--feather <PX>` edge feather in pixels (default: `1.0`)
- `--refine` edge-aware alpha refinement + defringing
- `--threshold <0..1>` optional hard mask threshold
- `--choke <PX>` shrink mask to reduce halos
- `--allow-download` download missing non-bundled models (off by default)

Examples:

```powershell
# Fast, bundled model
cargo run -p bg-removal -- -i in.jpg -o out.png -m u2netp

# Better quality (downloads model on first use, verifies SHA-256)
cargo run -p bg-removal -- -i in.jpg -o out.png -m isnet --allow-download --refine
```

Model download location defaults to `%APPDATA%\GardenPlanner\models` on Windows (or `GARDENPLANNER_MODELS_DIR`).

## Models

| Model | File | Size | License | Ship |
|---|---|---:|---|---|
| U2-NetP (fast, default) | `u2netp.onnx` | 4.7 MB | Apache-2.0 | bundled |
| IS-Net general use (balanced) | `isnet-general-use.onnx` | ~179 MB | Apache-2.0 | on-demand download |
| BiRefNet general lite (high) | `BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx` | ~224 MB | MIT | on-demand download |

Downloaded models are verified by SHA-256 and written atomically (`.onnx.part` then rename).

## Tauri integration

The desktop app exposes:

- `remove_background` (file paths)
- `remove_background_data_url` (data URL in/out, used by the plant-image UI)

Both emit `bg-progress` events (`download` / `inference`). `u2netp.onnx` is bundled via `src-tauri/tauri.conf.json` resources; larger models download to the app data models directory when `allowDownload` is enabled.

## Packaging notes

- Keep the installer small by bundling only `u2netp.onnx`.
- `ort` uses ONNX Runtime binaries (`download-binaries` feature); confirm the runtime DLLs are present in release builds for target platforms.
- Model/license attributions: see `THIRD_PARTY_NOTICES.md`.
