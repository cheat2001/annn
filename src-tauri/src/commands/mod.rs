//! The complete surface the interface can call. Keep these thin: validate,
//! delegate, return. New commands must also be listed in `build.rs` and allowed
//! in `capabilities/default.json`.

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
