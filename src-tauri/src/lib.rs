use tauri_plugin_sql::{Migration, MigrationKind};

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
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
