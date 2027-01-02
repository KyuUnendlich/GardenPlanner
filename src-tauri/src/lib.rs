use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

use base64::Engine as _;
use bg_removal::{BgRemoveOptions, ModelId};
use tauri::path::BaseDirectory;
use tauri::{Emitter, Manager};
use tauri_plugin_sql::{Migration, MigrationKind};

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

fn app_models_dir(app: &tauri::AppHandle) -> PathBuf {
    if let Ok(dir) = app.path().app_data_dir() {
        return dir.join("models");
    }
    std::env::temp_dir().join("gardenplanner-models")
}

fn models_dir_for(app: &tauri::AppHandle, model: ModelId) -> PathBuf {
    if model.spec().bundled {
        if let Ok(dir) = app.path().resolve("models", BaseDirectory::Resource) {
            return dir;
        }
    }
    app_models_dir(app)
}

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoveBackgroundRequest {
    input_path: String,
    output_path: String,
    model: Option<String>,
    feather: Option<f32>,
    refine: Option<bool>,
    threshold: Option<f32>,
    choke: Option<i32>,
    allow_download: Option<bool>,
}

#[derive(Debug, serde::Serialize)]
struct RemoveBackgroundResult {
    output_path: String,
}

#[tauri::command]
async fn remove_background(
    app: tauri::AppHandle,
    request: RemoveBackgroundRequest,
) -> Result<RemoveBackgroundResult, String> {
    let (model, opts) = build_options(
        request.model.as_deref(),
        request.feather,
        request.refine,
        request.threshold,
        request.choke,
        request.allow_download,
    )?;

    let models_dir = models_dir_for(&app, model);
    let input = PathBuf::from(request.input_path);
    let output = PathBuf::from(request.output_path);
    let output_path = output.display().to_string();

    let progress_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        bg_removal::remove_background_with_progress(
            &input,
            &output,
            &opts,
            &models_dir,
            &mut |progress| {
                let _ = progress_app.emit("bg-progress", progress);
            },
        )
    })
    .await
    .map_err(|e| format!("background removal task failed: {e}"))?
    .map_err(|e| e.to_string())?;

    Ok(RemoveBackgroundResult { output_path })
}

fn build_options(
    model: Option<&str>,
    feather: Option<f32>,
    refine: Option<bool>,
    threshold: Option<f32>,
    choke: Option<i32>,
    allow_download: Option<bool>,
) -> Result<(ModelId, BgRemoveOptions), String> {
    let model = match model {
        None | Some("") => ModelId::default(),
        Some(name) => ModelId::parse(name).ok_or_else(|| {
            format!("unknown model '{name}' (choose u2netp, isnet, birefnet or birefnet-general)")
        })?,
    };

    let defaults = BgRemoveOptions::default();
    let opts = BgRemoveOptions {
        model,
        feather_px: feather.unwrap_or(defaults.feather_px),
        refine_alpha: refine.unwrap_or(defaults.refine_alpha),
        threshold,
        matte_choke_px: choke.unwrap_or(defaults.matte_choke_px),
        allow_download: allow_download.unwrap_or(defaults.allow_download),
    };

    Ok((model, opts))
}

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoveBackgroundDataUrlRequest {
    image_data_url: String,
    model: Option<String>,
    feather: Option<f32>,
    refine: Option<bool>,
    threshold: Option<f32>,
    choke: Option<i32>,
    allow_download: Option<bool>,
}

#[derive(Debug, serde::Serialize)]
struct RemoveBackgroundDataUrlResult {
    image_data_url: String,
}

#[tauri::command]
fn background_model_available(app: tauri::AppHandle, model: Option<String>) -> Result<bool, String> {
    let model = match model.as_deref() {
        None | Some("") => ModelId::default(),
        Some(name) => ModelId::parse(name).ok_or_else(|| {
            format!("unknown model '{name}' (choose u2netp, isnet, birefnet or birefnet-general)")
        })?,
    };
    let models_dir = models_dir_for(&app, model);
    Ok(bg_removal::models::locate_model(model, &models_dir).is_some())
}

#[tauri::command]
async fn remove_background_data_url(
    app: tauri::AppHandle,
    request: RemoveBackgroundDataUrlRequest,
) -> Result<RemoveBackgroundDataUrlResult, String> {
    let (bytes, extension) = decode_data_url(&request.image_data_url)?;
    let (model, opts) = build_options(
        request.model.as_deref(),
        request.feather,
        request.refine,
        request.threshold,
        request.choke,
        request.allow_download,
    )?;

    let models_dir = models_dir_for(&app, model);
    let (input, output) = staged_paths(&app, extension)?;

    std::fs::write(&input, &bytes).map_err(|e| format!("failed to stage image: {e}"))?;

    let task_input = input.clone();
    let task_output = output.clone();
    let progress_app = app.clone();
    let outcome = tauri::async_runtime::spawn_blocking(move || {
        bg_removal::remove_background_with_progress(
            &task_input,
            &task_output,
            &opts,
            &models_dir,
            &mut |progress| {
                let _ = progress_app.emit("bg-progress", progress);
            },
        )
    })
    .await
    .map_err(|e| format!("background removal task failed: {e}"));

    let encoded = outcome.and_then(|result| {
        result.map_err(|e| e.to_string())?;
        let png = std::fs::read(&output).map_err(|e| format!("failed to read output: {e}"))?;
        Ok(format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(png)
        ))
    });

    let _ = std::fs::remove_file(&input);
    let _ = std::fs::remove_file(&output);

    Ok(RemoveBackgroundDataUrlResult {
        image_data_url: encoded?,
    })
}

fn decode_data_url(data_url: &str) -> Result<(Vec<u8>, &'static str), String> {
    let (header, payload) = data_url
        .split_once(',')
        .ok_or_else(|| "invalid image data URL".to_string())?;

    let extension = if header.starts_with("data:image/png") {
        "png"
    } else if header.starts_with("data:image/jpeg") || header.starts_with("data:image/jpg") {
        "jpg"
    } else if header.starts_with("data:image/webp") {
        "webp"
    } else {
        return Err(format!(
            "unsupported image type in data URL: {}",
            header.chars().take(24).collect::<String>()
        ));
    };

    if !header.contains(";base64") {
        return Err("image data URL must be base64-encoded".to_string());
    }

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload)
        .map_err(|e| format!("invalid base64 image data: {e}"))?;

    Ok((bytes, extension))
}

fn staged_paths(app: &tauri::AppHandle, extension: &str) -> Result<(PathBuf, PathBuf), String> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("bg-removal");
    std::fs::create_dir_all(&dir).map_err(|e| format!("failed to create cache dir: {e}"))?;

    let id = format!(
        "{}-{}",
        std::process::id(),
        TEMP_COUNTER.fetch_add(1, Ordering::Relaxed)
    );
    Ok((
        dir.join(format!("input-{id}.{extension}")),
        dir.join(format!("output-{id}.png")),
    ))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![Migration {
        version: 1,
        description: "create_garden_tables",
        sql: r#"
            CREATE TABLE IF NOT EXISTS plants (
                id TEXT PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                color TEXT NOT NULL,
                bloom_half_months TEXT NOT NULL,
                preferred_location TEXT NOT NULL,
                radius_cm REAL NOT NULL,
                height_cm REAL NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS garden_plans (
                id TEXT PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                width_cm REAL NOT NULL,
                height_cm REAL NOT NULL,
                zones_json TEXT NOT NULL,
                plants_json TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
        "#,
        kind: MigrationKind::Up,
    }, Migration {
        version: 2,
        description: "drop_plant_preferred_location",
        sql: "ALTER TABLE plants DROP COLUMN preferred_location;",
        kind: MigrationKind::Up,
    }, Migration {
        version: 3,
        description: "create_templates_table",
        sql: r#"
            CREATE TABLE IF NOT EXISTS templates (
                id TEXT PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                plan_json TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
        "#,
        kind: MigrationKind::Up,
    }, Migration {
        version: 4,
        description: "add_plant_image_data",
        sql: "ALTER TABLE plants ADD COLUMN image_data TEXT NOT NULL DEFAULT '';",
        kind: MigrationKind::Up,
    }, Migration {
        version: 5,
        description: "add_plant_original_image_data",
        sql: "ALTER TABLE plants ADD COLUMN original_image_data TEXT NOT NULL DEFAULT '';",
        kind: MigrationKind::Up,
    }, Migration {
        version: 6,
        description: "add_plan_measurements",
        sql: "ALTER TABLE garden_plans ADD COLUMN measurements_json TEXT NOT NULL DEFAULT '[]';",
        kind: MigrationKind::Up,
    }];

    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:garden-planner.db", migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            remove_background,
            remove_background_data_url,
            background_model_available
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::decode_data_url;

    #[test]
    fn decodes_png_data_url() {
        let (bytes, extension) = decode_data_url("data:image/png;base64,aGVsbG8=").unwrap();
        assert_eq!(bytes, b"hello");
        assert_eq!(extension, "png");
    }

    #[test]
    fn detects_webp_and_jpeg() {
        assert_eq!(decode_data_url("data:image/webp;base64,aGVsbG8=").unwrap().1, "webp");
        assert_eq!(decode_data_url("data:image/jpeg;base64,aGVsbG8=").unwrap().1, "jpg");
    }

    #[test]
    fn rejects_invalid_data_urls() {
        assert!(decode_data_url("data:image/png,hello").is_err());
        assert!(decode_data_url("data:image/gif;base64,aGVsbG8=").is_err());
        assert!(decode_data_url("not-a-data-url").is_err());
    }
}
