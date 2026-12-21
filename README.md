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

## Notes / limits
- Balanced/High/Max AI models download on first use and are cached locally.
- Max model is large (~973 MB) and slower.
- AI model files are not bundled except the small default model.
