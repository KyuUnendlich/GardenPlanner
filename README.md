# GardenPlanner

Desktop garden planning app (Tauri + React).

## Features
- 2D plan editor with zones/plants and 3D view.
- Plant database with image upload.
- Background removal for plant images: Manual cutout, or AI models (Balanced/High/Max).

## Release notes (v0.1.0)
- Initial release.
- Manual cutout editor (draw edge-to-edge cut, select/remove parts, multi-cut).
- AI background removal options with on-demand model download.

## Platform
- Windows (release artifact built on Windows).

## Auto-update & releases
- On startup (after ~2 s), the installed app silently checks GitHub `releases/latest/download/latest.json` via Tauri's updater. If a newer semver version exists, a dialog offers release notes, download progress, passive NSIS installation, and automatic restart.
- Manual check: the `Check for updates` button next to Save in the toolbar (also reports "up to date" or check errors).
- Startup checks fail quietly when offline, in dev mode, or when no non-prerelease release exists. Updates require the installed NSIS app built with updater signing; the prerelease `v0.1.0` build predates this feature and must be replaced manually once.
- Updater signing keypair (minisign, separate from Windows code signing):
  - Private key (keep secret, never commit): `%USERPROFILE%\.tauri\gardenplanner-updater.key` (empty password).
  - Public key (in `src-tauri/tauri.conf.json` under `plugins.updater.pubkey`).
  - GitHub Actions secret required on `KyuUnendlich/GardenPlanner`: `TAURI_SIGNING_PRIVATE_KEY` set to the **full text contents** of the private key file. `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` is optional (leave unset/empty for this passwordless key).
- Publishing an auto-updatable release (`.github/workflows/release.yml`, triggered by tags `v*`):
  1. Bump `"version"` together in `src-tauri/tauri.conf.json`, `package.json`, and `src-tauri/Cargo.toml` to the new version (e.g. `0.1.2`).
  2. Commit and push `main`, then create and push the tag: `git tag v0.1.2` and `git push origin v0.1.2`.
  3. The workflow builds the Windows NSIS installer with `createUpdaterArtifacts: true`, signs it, uploads `latest.json` + installers, and publishes a non-draft, non-prerelease GitHub release so `releases/latest` resolves it.

## Third-party AI models & licenses
Full details, hashes, source URLs, and license texts are recorded in [`background_removal_tool/THIRD_PARTY_NOTICES.md`](background_removal_tool/THIRD_PARTY_NOTICES.md) (also bundled as `THIRD_PARTY_NOTICES.md` next to `GardenPlanner.exe`). ONNX files are fetched from the MIT-licensed `rembg` release mirror (https://github.com/danielgatis/rembg/releases/tag/v0.0.0); model weights keep their own upstream licenses.

- **Default (`u2netp`, U2-NetP, bundled)** — Apache-2.0, commercial use allowed. Source: https://github.com/xuebinqin/U-2-Net (Xuebin Qin et al.).
- **High (`birefnet`, BiRefNet general lite) and Max (`birefnet-general`, BiRefNet general)** — MIT for code **and weights** (author explicitly confirms commercial use is allowed). Attribution: retain `Copyright (c) 2024 ZhengPeng` + MIT license notice. Source: https://github.com/ZhengPeng7/BiRefNet.
- **Balanced (`isnet`, IS-Net general use)** — upstream DIS repo licenses Apache-2.0 to **"code and evaluation metric"** and releases `isnet-general-use` weights "for general use" **without an explicit weight license** (https://github.com/xuebinqin/DIS). The DIS5K training dataset is non-commercial (never used or bundled here). Commercial use of the weights is therefore unconfirmed upstream (open questions in `xuebinqin/DIS#150` and `#151`) — use U2-NetP or BiRefNet for commercial deployments or obtain written permission from the DIS authors.
- ONNX Runtime native binaries are MIT (`Copyright (c) Microsoft Corporation`, https://github.com/microsoft/onnxruntime).
- Local signed build: set `$env:TAURI_SIGNING_PRIVATE_KEY = "$env:USERPROFILE\.tauri\gardenplanner-updater.key"` (path is accepted by `tauri build`) and run `npx tauri build --bundles nsis`. Signed bundles are written under `src-tauri/target/release/bundle/nsis/`.

## Notes / limits
- Balanced/High/Max AI models download on first use and are cached locally.
- Max model is large (~973 MB) and slower.
- AI model files are not bundled except the small default model.
