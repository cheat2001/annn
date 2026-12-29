use std::{fs, path::PathBuf};

use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use super::library::{choose_files, test_choice};
use crate::{
    database::{
        Database, backup,
        notes_file::{self, Imported},
        words,
    },
    error::{AppError, Result},
};

type Db<'a> = State<'a, Database>;

const BACKUP: &str = "annnbackup";

fn choose_target(app: &AppHandle, name: &str, extension: &str) -> Option<PathBuf> {
    if let Some(paths) = test_choice() {
        return paths.into_iter().next();
    }
    app.dialog()
        .file()
        .set_file_name(format!("{name}.{extension}"))
        .add_filter(extension, &[extension])
        .blocking_save_file()?
        .into_path()
        .ok()
}

fn choose_source(app: &AppHandle, name: &str, extension: &str) -> Option<PathBuf> {
    choose_files(app, name, &[extension], false)
        .into_iter()
        .next()
}

/// Returns whether a file was written; false means the reader changed their mind.
#[tauri::command(async)]
pub fn export_notes(
    app: AppHandle,
    database: Db<'_>,
    name: String,
    format: String,
) -> Result<bool> {
    let (extension, write): (_, fn(&rusqlite::Connection) -> Result<String>) = match format.as_str()
    {
        "markdown" => ("md", notes_file::markdown),
        "json" => ("json", notes_file::json),
        "words" => ("csv", words::csv),
        _ => return Err(AppError::NotFound("format")),
    };
    let Some(target) = choose_target(&app, &name, extension) else {
        return Ok(false);
    };
    fs::write(target, database.with(|conn| write(conn))?)?;
    Ok(true)
}

#[tauri::command(async)]
pub fn import_notes(app: AppHandle, database: Db<'_>) -> Result<Option<Imported>> {
    let Some(source) = choose_source(&app, "JSON", "json") else {
        return Ok(None);
    };
    let json = fs::read_to_string(source)?;
    database
        .with(|conn| notes_file::import(conn, &json))
        .map(Some)
}

#[tauri::command(async)]
pub fn create_backup(app: AppHandle, database: Db<'_>, name: String) -> Result<bool> {
    let Some(target) = choose_target(&app, &name, BACKUP) else {
        return Ok(false);
    };
    backup::create(&database, &target)?;
    Ok(true)
}

/// The interface must reload after this returns true: everything it holds is stale.
#[tauri::command(async)]
pub fn restore_backup(app: AppHandle, database: Db<'_>) -> Result<bool> {
    let Some(source) = choose_source(&app, "ANNN", BACKUP) else {
        return Ok(false);
    };
    backup::restore(&database, &source)?;
    Ok(true)
}

/// Problems found in the library's data. Empty when all is well.
#[tauri::command(async)]
pub fn check_data(database: Db<'_>) -> Result<Vec<String>> {
    database.with(|conn| backup::problems(conn))
}
