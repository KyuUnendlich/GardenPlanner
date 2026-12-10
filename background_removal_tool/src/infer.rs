//! ONNX Runtime session management and mask inference.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use anyhow::{anyhow, Result};
use ort::environment::Environment;
use ort::session::Session;
use ort::value::Tensor;

use crate::models::ModelId;
use crate::preprocess::PreparedInput;

/// A single-channel saliency mask with values in `0.0..=1.0`.
pub struct Mask {
    pub width: u32,
    pub height: u32,
    pub data: Vec<f32>,
}

/// A process-wide ONNX Runtime environment, created once and reused.
fn environment() -> Result<&'static Environment> {
    static ENV: OnceLock<Environment> = OnceLock::new();
    if let Some(env) = ENV.get() {
        return Ok(env);
    }
    let env = ort::init()
        .with_name("bg-removal")
        .build()
        .map_err(|e| anyhow!("failed to initialize ONNX Runtime: {e}"))?;
    let _ = ENV.set(env);
    Ok(ENV.get().expect("environment was just set"))
}

fn build_session(model_path: &Path) -> Result<Session> {
    let env = environment()?;
    Session::builder(env)
        .map_err(|e| anyhow!("failed to create ONNX session: {e}"))?
        .commit_from_file(model_path)
        .map_err(|e| anyhow!("failed to load ONNX model {}: {e}", model_path.display()))
}

/// Load an ONNX model into a fresh (uncached) inference session.
pub fn load_session(model_path: &Path) -> Result<Session> {
    build_session(model_path)
}

fn session_cache() -> &'static Mutex<HashMap<PathBuf, Session>> {
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, Session>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Run `model` on `input`, reusing a cached session for the same model file.
pub fn run(model_path: &Path, model: ModelId, input: &PreparedInput) -> Result<Mask> {
    let key = std::fs::canonicalize(model_path).unwrap_or_else(|_| model_path.to_path_buf());

    let mut cache = session_cache()
        .lock()
        .map_err(|_| anyhow!("session cache was poisoned"))?;
    if !cache.contains_key(&key) {
        let session = build_session(&key)?;
        cache.insert(key.clone(), session);
    }
    let session = cache.get_mut(&key).expect("session inserted above");
    run_mask(session, model, input)
}

fn run_mask(session: &mut Session, model: ModelId, input: &PreparedInput) -> Result<Mask> {
    let input_name = session
        .inputs()
        .first()
        .map(|outlet| outlet.name().to_string())
        .ok_or_else(|| anyhow!("model exposes no inputs"))?;

    let size = input.size as usize;
    let plane = size * size;
    let expected = 3 * plane;
    if input.data.len() != expected {
        return Err(anyhow!(
            "prepared input has {} values, expected {expected}",
            input.data.len()
        ));
    }

    let tensor = Tensor::from_array((
        [1usize, 3, size, size],
        input.data.clone().into_boxed_slice(),
    ))
    .map_err(|e| anyhow!("failed to build input tensor: {e}"))?;

    let outputs = session
        .run(ort::inputs![input_name.as_str() => &tensor])
        .map_err(|e| anyhow!("ONNX inference failed: {e}"))?;

    // U²-Net/DIS/BiRefNet all return several supervision masks; the first graph
    // output is the fused mask. BiRefNet emits logits, so apply a sigmoid first.
    let (_shape, raw) = outputs[0]
        .try_extract_tensor::<f32>()
        .map_err(|e| anyhow!("failed to read output tensor: {e}"))?;

    if raw.len() != plane {
        return Err(anyhow!(
            "unexpected mask size: {} values (expected {plane})",
            raw.len()
        ));
    }

    let activated;
    let values: &[f32] = if matches!(model, ModelId::BiRefNetGeneralLite | ModelId::BiRefNetGeneral) {
        activated = raw.iter().map(|&value| sigmoid(value)).collect::<Vec<_>>();
        &activated
    } else {
        raw
    };

    let (mut min, mut max) = (f32::INFINITY, f32::NEG_INFINITY);
    for &value in values {
        min = min.min(value);
        max = max.max(value);
    }
    let range = (max - min).max(1e-6);
    let data = values
        .iter()
        .map(|&value| ((value - min) / range).clamp(0.0, 1.0))
        .collect();

    Ok(Mask {
        width: size as u32,
        height: size as u32,
        data,
    })
}

fn sigmoid(value: f32) -> f32 {
    1.0 / (1.0 + (-value).exp())
}
