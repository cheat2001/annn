use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use crate::{
    database::{
        Database,
        sessions::{self, Session},
    },
    error::{AppError, Result},
};

#[tauri::command(async)]
pub fn start_session(database: State<'_, Database>, book_id: i64, day: String) -> Result<i64> {
    database.with(|conn| sessions::start(conn, book_id, &day))
}

#[tauri::command(async)]
pub fn extend_session(database: State<'_, Database>, id: i64, seconds: u32) -> Result<()> {
    database.with(|conn| sessions::extend(conn, id, seconds))
}

#[tauri::command(async)]
pub fn list_sessions(database: State<'_, Database>) -> Result<Vec<Session>> {
    database.with(|conn| sessions::list(conn))
}

#[tauri::command(async)]
pub fn clear_sessions(database: State<'_, Database>) -> Result<()> {
    database.with(|conn| sessions::clear(conn))
}

/// Opens a link from a book in the reader's browser. Only web and mail links:
/// other schemes can start programs.
#[tauri::command(async)]
pub fn open_link(app: AppHandle, url: String) -> Result<()> {
    let allowed = ["https://", "http://", "mailto:"]
        .iter()
        .any(|scheme| url.to_ascii_lowercase().starts_with(scheme));
    if !allowed {
        return Err(AppError::BlockedLink);
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|error| std::io::Error::other(error.to_string()).into())
}
