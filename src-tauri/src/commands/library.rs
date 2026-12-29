use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, State, ipc::Channel};
use tauri_plugin_dialog::DialogExt;

use crate::{
    database::{
        Database,
        books::{self, Book, BookPatch, Opened},
        collections::{self, Collection},
    },
    error::{AppError, Result},
    library::{
        cover,
        import::{self, Outcome},
    },
};

use super::picked;

type Db<'a> = State<'a, Database>;

/// Desktop tests cannot operate a native file dialog, so they name the files here.
#[cfg(feature = "e2e")]
pub fn test_choice() -> Option<Vec<PathBuf>> {
    let list = std::env::var_os("ANNN_E2E_CHOICE_FILE")?;
    let list = std::fs::read_to_string(list).ok()?;
    Some(list.lines().map(PathBuf::from).collect())
}

#[cfg(not(feature = "e2e"))]
pub fn test_choice() -> Option<Vec<PathBuf>> {
    None
}

pub fn choose_files(app: &AppHandle, name: &str, extensions: &[&str], many: bool) -> Vec<PathBuf> {
    if let Some(paths) = test_choice() {
        return paths;
    }
    let dialog = app.dialog().file().add_filter(name, extensions);
    let chosen = if many {
        dialog.blocking_pick_files().unwrap_or_default()
    } else {
        dialog.blocking_pick_file().into_iter().collect()
    };
    chosen
        .into_iter()
        .filter_map(|file| file.into_path().ok())
        .collect()
}

#[tauri::command(async)]
pub fn choose_books(app: AppHandle, picked: State<'_, picked::Books>) -> Vec<PathBuf> {
    let paths = choose_files(&app, "EPUB, PDF", &["epub", "pdf"], true);
    picked.0.add(&paths);
    paths
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum ImportEvent {
    Started {
        total: usize,
    },
    Reading {
        name: String,
    },
    Finished {
        outcome: Outcome,
    },
    Failed {
        name: String,
        error: serde_json::Value,
    },
}

#[tauri::command(async)]
pub fn import_books(
    database: Db<'_>,
    picked: State<'_, picked::Books>,
    paths: Vec<PathBuf>,
    on_event: Channel<ImportEvent>,
) -> Result<()> {
    if !paths.iter().all(|path| picked.0.has(path)) {
        return Err(AppError::NotFound("chosen file"));
    }
    let paths = import::expand(paths);
    on_event.send(ImportEvent::Started { total: paths.len() })?;
    for path in paths {
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        on_event.send(ImportEvent::Reading { name: name.clone() })?;
        on_event.send(match import::import(&database, &path) {
            Ok((_, outcome)) => ImportEvent::Finished { outcome },
            Err(error) => ImportEvent::Failed {
                name,
                error: serde_json::to_value(error)?,
            },
        })?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn list_books(database: Db<'_>) -> Result<Vec<Book>> {
    database.with(|conn| books::list(conn))
}

#[tauri::command(async)]
pub fn open_book(database: Db<'_>, id: i64) -> Result<Opened> {
    books::open(&database, id)
}

#[tauri::command(async)]
pub fn save_position(database: Db<'_>, id: i64, location: String, progress: f64) -> Result<()> {
    database.with(|conn| books::save_position(conn, id, &location, progress))
}

#[tauri::command(async)]
pub fn update_book(database: Db<'_>, id: i64, patch: BookPatch) -> Result<Book> {
    database.with(|conn| books::update(conn, id, &patch))
}

#[tauri::command(async)]
pub fn remove_book(database: Db<'_>, id: i64) -> Result<()> {
    books::remove(&database, id)
}

/// `None` when the reader cancels.
#[tauri::command(async)]
pub fn locate_book(app: AppHandle, database: Db<'_>, id: i64) -> Result<Option<Book>> {
    let chosen = choose_files(&app, "EPUB, PDF", &["epub", "pdf"], false);
    chosen
        .first()
        .map(|path| books::locate(&database, id, path))
        .transpose()
}

/// `None` when the reader cancels.
#[tauri::command(async)]
pub fn choose_cover(app: AppHandle, database: Db<'_>, id: i64) -> Result<Option<Book>> {
    let extensions = ["jpg", "jpeg", "png", "webp", "gif"];
    let chosen = choose_files(&app, "Images", &extensions, false);
    let Some(path) = chosen.first() else {
        return Ok(None);
    };
    let image = cover::prepare(&std::fs::read(path)?)?;
    database.with(|conn| {
        books::get(conn, id)?;
        books::set_cover(conn, id, &image)?;
        books::get(conn, id).map(Some)
    })
}

/// The body is the cover image the interface drew. Details travel as headers,
/// because sending megabytes of image as JSON numbers would be slow.
#[tauri::command(async)]
pub fn save_pdf_details(database: Db<'_>, request: tauri::ipc::Request<'_>) -> Result<Book> {
    let tauri::ipc::InvokeBody::Raw(image) = request.body() else {
        return Err(AppError::DamagedFile("expected image bytes".into()));
    };
    let header = |name: &str| {
        let value = request.headers().get(name)?.to_str().ok()?;
        let value = percent_encoding::percent_decode_str(value)
            .decode_utf8()
            .ok()?;
        Some(value.into_owned())
    };
    let id = header("id")
        .and_then(|id| id.parse().ok())
        .ok_or(AppError::NotFound("book"))?;
    let image = cover::prepare(image).ok();
    database.with(|conn| {
        books::set_pdf_details(
            conn,
            id,
            header("title").as_deref(),
            header("author").as_deref(),
            image.as_deref(),
        )
    })
}

#[tauri::command(async)]
pub fn list_collections(database: Db<'_>) -> Result<Vec<Collection>> {
    database.with(|conn| collections::list(conn))
}

#[tauri::command(async)]
pub fn create_collection(database: Db<'_>, name: String) -> Result<Collection> {
    database.with(|conn| collections::create(conn, &name))
}

#[tauri::command(async)]
pub fn rename_collection(database: Db<'_>, id: i64, name: String) -> Result<()> {
    database.with(|conn| collections::rename(conn, id, &name))
}

#[tauri::command(async)]
pub fn remove_collection(database: Db<'_>, id: i64) -> Result<()> {
    database.with(|conn| collections::remove(conn, id))
}

#[tauri::command(async)]
pub fn set_collection_member(database: Db<'_>, id: i64, book_id: i64, member: bool) -> Result<()> {
    database.with(|conn| collections::set_member(conn, id, book_id, member))
}
