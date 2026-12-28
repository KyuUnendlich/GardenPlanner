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
  1. Bump `"version"` together in `src-tauri/tauri.conf.json`, `package.json`, and `src-tauri/Cargo.toml` to the new version (e.g. `0.1.1`).
  2. Commit and push `main`, then create and push the tag: `git tag v0.1.1` and `git push origin v0.1.1`.
  3. The workflow builds the Windows NSIS installer with `createUpdaterArtifacts: true`, signs it, uploads `latest.json` + installers, and publishes a non-draft, non-prerelease GitHub release so `releases/latest` resolves it.
- Local signed build: set `$env:TAURI_SIGNING_PRIVATE_KEY = "$env:USERPROFILE\.tauri\gardenplanner-updater.key"` (path is accepted by `tauri build`) and run `npx tauri build --bundles nsis`. Signed bundles are written under `src-tauri/target/release/bundle/nsis/`.

## Notes / limits
- Balanced/High/Max AI models download on first use and are cached locally.
- Max model is large (~973 MB) and slower.
- AI model files are not bundled except the small default model.
