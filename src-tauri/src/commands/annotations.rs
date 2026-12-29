use tauri::State;

use crate::{
    database::{
        Database,
        annotations::{self, Annotation, NewAnnotation},
    },
    error::Result,
};

type Db<'a> = State<'a, Database>;

#[tauri::command(async)]
pub fn list_annotations(database: Db<'_>, book_id: Option<i64>) -> Result<Vec<Annotation>> {
    database.with(|conn| annotations::list(conn, book_id))
}

#[tauri::command(async)]
pub fn add_annotation(
    database: Db<'_>,
    book_id: i64,
    annotation: NewAnnotation,
) -> Result<Annotation> {
    database.with(|conn| annotations::add(conn, book_id, &annotation, "ok"))
}

#[tauri::command(async)]
pub fn update_annotation(
    database: Db<'_>,
    id: i64,
    color: Option<String>,
    note: Option<String>,
) -> Result<Annotation> {
    database.with(|conn| annotations::update(conn, id, color.as_deref(), note.as_deref()))
}

#[tauri::command(async)]
pub fn settle_annotation(
    database: Db<'_>,
    id: i64,
    location: Option<String>,
) -> Result<Annotation> {
    database.with(|conn| annotations::settle(conn, id, location.as_deref()))
}

#[tauri::command(async)]
pub fn remove_annotation(database: Db<'_>, id: i64) -> Result<()> {
    database.with(|conn| annotations::remove(conn, id))
}
