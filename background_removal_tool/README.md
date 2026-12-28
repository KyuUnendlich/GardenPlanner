# Background Removal Tool

Standalone offline background-removal (cutout) tool for GardenPlanner. It runs ONNX models locally via `ort` (ONNX Runtime) and writes a transparent RGBA PNG.

## CLI

```powershell
cargo run -p bg-removal -- --input plant.jpg --output plant.png
```

Options:

- `-m, --model <u2netp|isnet|birefnet|birefnet-general>` model/quality (default: `u2netp`)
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
| U2-NetP (fast, default, `u2netp`) | `u2netp.onnx` | 4.57 MB | Apache-2.0 | bundled |
| IS-Net general use (balanced, `isnet`) | `isnet-general-use.onnx` | ~178.6 MB | Code Apache-2.0; weights license not explicitly stated upstream (see `THIRD_PARTY_NOTICES.md`) | on-demand download |
| BiRefNet general lite (high, `birefnet`) | `BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx` | ~224.0 MB | MIT (weights confirmed MIT by author) | on-demand download |
| BiRefNet general (max, `birefnet-general`) | `BiRefNet-general-epoch_244.onnx` | ~972.7 MB | MIT (weights confirmed MIT by author) | on-demand download |

License summary: U2-NetP and both BiRefNet models have clear permissive weight licenses (Apache-2.0 / MIT, commercial use allowed with attribution/notice terms). IS-Net general use is distributed "for general use", but upstream `DIS` explicitly licenses Apache-2.0 to "code and evaluation metric" only and has not explicitly licensed the weights themselves. See `THIRD_PARTY_NOTICES.md` (also bundled into the app's installation directory as `THIRD_PARTY_NOTICES.md`) for full source URLs, SHA-256 hashes, restrictions, and license texts.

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
