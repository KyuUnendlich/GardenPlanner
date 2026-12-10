//! Command-line front end for the background-removal tool.

use std::path::PathBuf;

use anyhow::Result;
use clap::Parser;

use bg_removal::{
    remove_background_with_progress, BgProgress, BgRemoveError, BgRemoveOptions, ModelId,
};

#[derive(Debug, Parser)]
#[command(
    name = "bg-removal",
    about = "Remove the background from an image offline."
)]
struct Cli {
    /// Input image path (PNG / JPEG / WebP).
    #[arg(short, long)]
    input: PathBuf,

    /// Output path; the cutout is written here (use a `.png` extension).
    #[arg(short, long)]
    output: PathBuf,

    /// Model to use: u2netp (fast), isnet (balanced), birefnet (high), birefnet-general (max, ~1GB).
    #[arg(short, long, default_value = "u2netp", value_parser = parse_model)]
    model: ModelId,

    /// Directory holding `.onnx` model files. Defaults to the app data dir.
    #[arg(long)]
    models_dir: Option<PathBuf>,

    /// Edge feather in pixels (0 disables).
    #[arg(long, default_value_t = 1.0)]
    feather: f32,

    /// Enable alpha-matting edge refinement.
    #[arg(long)]
    refine: bool,

    /// Hard threshold (0.0..=1.0); omit for a soft mask.
    #[arg(long)]
    threshold: Option<f32>,

    /// Shrink the mask by N pixels to remove fringe halos.
    #[arg(long, default_value_t = 0)]
    choke: i32,

    /// Allow fetching the model over the network if it is missing.
    #[arg(long)]
    allow_download: bool,
}

fn parse_model(value: &str) -> Result<ModelId, String> {
    ModelId::parse(value).ok_or_else(|| {
        format!("unknown model '{value}' (choose: u2netp, isnet, birefnet, birefnet-general)")
    })
}

fn default_models_dir() -> PathBuf {
    if let Some(dir) = std::env::var_os("GARDENPLANNER_MODELS_DIR") {
        return PathBuf::from(dir);
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(appdata) = std::env::var_os("APPDATA") {
            return PathBuf::from(appdata).join("GardenPlanner").join("models");
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Some(cache) = std::env::var_os("XDG_CACHE_HOME") {
            return PathBuf::from(cache).join("gardenplanner").join("models");
        }
        if let Some(home) = std::env::var_os("HOME") {
            return PathBuf::from(home)
                .join(".cache")
                .join("gardenplanner")
                .join("models");
        }
    }
    PathBuf::from("models")
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    let models_dir = cli.models_dir.unwrap_or_else(default_models_dir);

    let opts = BgRemoveOptions {
        model: cli.model,
        feather_px: cli.feather,
        refine_alpha: cli.refine,
        threshold: cli.threshold,
        matte_choke_px: cli.choke,
        allow_download: cli.allow_download,
    };

    let mut showing_progress = false;
    let mut on_progress = |progress: BgProgress| match progress {
        BgProgress::Download {
            downloaded, total, ..
        } => {
            if let Some(total) = total.filter(|total| *total > 0) {
                let percent = downloaded.saturating_mul(100) / total;
                eprint!("\rdownloading model… {percent:>3}%");
                showing_progress = true;
                if downloaded == total {
                    eprintln!();
                    showing_progress = false;
                }
            }
        }
        BgProgress::Inference => {
            if showing_progress {
                eprintln!();
                showing_progress = false;
            }
            eprintln!("running model…");
        }
    };

    match remove_background_with_progress(
        &cli.input,
        &cli.output,
        &opts,
        &models_dir,
        &mut on_progress,
    ) {
        Ok(()) => {
            println!("wrote {}", cli.output.display());
            Ok(())
        }
        Err(BgRemoveError::ModelMissing(path)) => {
            let spec = cli.model.spec();
            eprintln!("model not found at {path}");
            if let Some(url) = spec.download_url {
                eprintln!("re-run with --allow-download to fetch it from {url}");
            }
            std::process::exit(2);
        }
        Err(err) => {
            eprintln!("error: {err}");
            std::process::exit(1);
        }
    }
}
