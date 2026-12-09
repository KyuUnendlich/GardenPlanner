//! ONNX Runtime session management and mask inference.

use std::path::Path;
use std::sync::OnceLock;

use anyhow::Result;
use ort::environment::Environment;
use ort::session::Session;

use crate::models::ModelId;
use crate::preprocess::PreparedInput;

/// A process-wide ONNX Runtime environment, created once and reused.
fn environment() -> Result<&'static Environment> {
    static ENV: OnceLock<Environment> = OnceLock::new();
    if let Some(env) = ENV.get() {
        return Ok(env);
    }
    let env = ort::init()
        .with_name("bg-removal")
        .build()
        .map_err(|e| anyhow::anyhow!("failed to initialize ONNX Runtime: {e}"))?;
    let _ = ENV.set(env);
    Ok(ENV.get().expect("environment was just set"))
}

/// Load an ONNX model into an inference session.
pub fn load_session(model_path: &Path) -> Result<Session> {
    let env = environment()?;
    let session = Session::builder(env)
        .map_err(|e| anyhow::anyhow!("failed to create ONNX session: {e}"))?
        .commit_from_file(model_path)
        .map_err(|e| {
            anyhow::anyhow!(
                "failed to load ONNX model {}: {e}",
                model_path.display()
            )
        })?;
    Ok(session)
}

/// Run the model and return a single-channel saliency mask (normalized to `0.0..=1.0`).
pub fn run_mask(session: &mut Session, model: ModelId, input: &PreparedInput) -> Result<Vec<f32>> {
    let _ = (session, model, input);
    anyhow::bail!("inference is not implemented yet (plan step 2)")
}
