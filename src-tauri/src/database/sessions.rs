use rusqlite::{Connection, params};

use crate::error::{AppError, Result};

pub fn start(conn: &Connection, book_id: i64, day: &str) -> Result<i64> {
    let added = conn.execute(
        "INSERT INTO reading_sessions (book_id, title, day)
         SELECT id, title, ?2 FROM books WHERE id = ?1",
        params![book_id, day],
    )?;
    if added == 0 {
        return Err(AppError::NotFound("book"));
    }
    Ok(conn.last_insert_rowid())
}

pub fn extend(conn: &Connection, id: i64, seconds: u32) -> Result<()> {
    conn.execute(
        "UPDATE reading_sessions SET seconds = seconds + ?2 WHERE id = ?1",
        params![id, seconds],
    )?;
    Ok(())
}
