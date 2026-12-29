use rusqlite::{Connection, params};
use serde::Serialize;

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

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    id: i64,
    book_id: Option<i64>,
    title: String,
    day: String,
    started_at: String,
    seconds: u32,
}

/// Every session, latest first.
pub fn list(conn: &Connection) -> Result<Vec<Session>> {
    let sessions = conn
        .prepare(
            "SELECT s.id, s.book_id, coalesce(b.title, s.title), s.day, s.started_at, s.seconds
             FROM reading_sessions s LEFT JOIN books b ON b.id = s.book_id
             WHERE s.seconds > 0 ORDER BY s.day DESC, s.id DESC",
        )?
        .query_map([], |row| {
            Ok(Session {
                id: row.get(0)?,
                book_id: row.get(1)?,
                title: row.get(2)?,
                day: row.get(3)?,
                started_at: row.get(4)?,
                seconds: row.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(sessions)
}

pub fn clear(conn: &Connection) -> Result<()> {
    conn.execute("DELETE FROM reading_sessions", [])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::annotations::tests::library;

    #[test]
    fn history_outlives_a_book_and_can_be_deleted() {
        let conn = library();
        let id = start(&conn, 1, "2026-03-01").unwrap();
        assert!(list(&conn).unwrap().is_empty(), "nothing was read yet");
        extend(&conn, id, 15).unwrap();
        extend(&conn, id, 15).unwrap();
        conn.execute("UPDATE books SET title = 'New name'", [])
            .unwrap();
        let [session] = &list(&conn).unwrap()[..] else {
            panic!("one session")
        };
        assert_eq!((session.seconds, session.title.as_str()), (30, "New name"));

        conn.execute("DELETE FROM books", []).unwrap();
        let sessions = list(&conn).unwrap();
        assert_eq!(sessions[0].book_id, None);
        assert_eq!(sessions[0].title, "Quiet Hours");
        clear(&conn).unwrap();
        assert!(list(&conn).unwrap().is_empty());
    }
}
