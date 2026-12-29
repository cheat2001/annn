use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::{
    database::{
        Database,
        preferences::{self, Preferences, PreferencesPatch},
    },
    error::Result,
    window_theme,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: String,
    data_dir: String,
}

#[tauri::command(async)]
pub fn get_preferences(database: State<'_, Database>) -> Result<Preferences> {
    database.with(|conn| preferences::load(conn))
}

#[tauri::command(async)]
pub fn update_preferences(
    app: AppHandle,
    database: State<'_, Database>,
    patch: PreferencesPatch,
) -> Result<Preferences> {
    let updated = database.with(|conn| preferences::update(conn, &patch))?;
    if patch.theme.is_some()
        && let Some(window) = app.get_webview_window("main")
    {
        window.set_theme(window_theme(updated.theme))?;
    }
    Ok(updated)
}

#[tauri::command]
pub fn get_app_info(app: AppHandle, database: State<'_, Database>) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        data_dir: database.dir().display().to_string(),
    }
}

#[tauri::command(async)]
pub fn get_settings(
    database: State<'_, Database>,
) -> Result<serde_json::Map<String, serde_json::Value>> {
    database.with(|conn| preferences::settings(conn))
}

#[tauri::command(async)]
pub fn save_setting(
    database: State<'_, Database>,
    key: String,
    value: serde_json::Value,
) -> Result<()> {
    database.with(|conn| preferences::save_setting(conn, &key, &value))
}
