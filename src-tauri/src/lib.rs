use std::path::PathBuf;

use bg_removal::{BgRemoveOptions, ModelId};
use tauri::path::BaseDirectory;
use tauri::{Emitter, Manager};
use tauri_plugin_sql::{Migration, MigrationKind};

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
    let model = match request.model.as_deref() {
        None | Some("") => ModelId::default(),
        Some(name) => ModelId::parse(name)
            .ok_or_else(|| format!("unknown model '{name}' (choose u2netp, isnet or birefnet)"))?,
    };

    let defaults = BgRemoveOptions::default();
    let opts = BgRemoveOptions {
        model,
        feather_px: request.feather.unwrap_or(defaults.feather_px),
        refine_alpha: request.refine.unwrap_or(defaults.refine_alpha),
        threshold: request.threshold,
        matte_choke_px: request.choke.unwrap_or(defaults.matte_choke_px),
        allow_download: request.allow_download.unwrap_or(defaults.allow_download),
    };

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
    }];

    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:garden-planner.db", migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![remove_background])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
