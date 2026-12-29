use rusqlite::{Connection, ErrorCode, params};
use serde::Serialize;

use crate::error::{AppError, Result};

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Collection {
    pub id: i64,
    pub name: String,
}

/// Names are unique, whatever their capitalization.
fn name_taken(error: rusqlite::Error) -> AppError {
    match error.sqlite_error_code() {
        Some(ErrorCode::ConstraintViolation) => AppError::NameTaken,
        _ => error.into(),
    }
}

pub fn list(conn: &Connection) -> Result<Vec<Collection>> {
    Ok(conn
        .prepare("SELECT id, name FROM collections ORDER BY name COLLATE NOCASE")?
        .query_map([], |row| {
            Ok(Collection {
                id: row.get(0)?,
                name: row.get(1)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?)
}

pub fn create(conn: &Connection, name: &str) -> Result<Collection> {
    let name = name.trim();
    conn.execute("INSERT INTO collections (name) VALUES (?1)", [name])
        .map_err(name_taken)?;
    Ok(Collection {
        id: conn.last_insert_rowid(),
        name: name.to_owned(),
    })
}

pub fn rename(conn: &Connection, id: i64, name: &str) -> Result<()> {
    conn.execute(
        "UPDATE collections SET name = ?2 WHERE id = ?1",
        params![id, name.trim()],
    )
    .map_err(name_taken)?;
    Ok(())
}

pub fn remove(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM collections WHERE id = ?1", [id])?;
    Ok(())
}

pub fn set_member(conn: &Connection, id: i64, book: i64, member: bool) -> Result<()> {
    let sql = if member {
        "INSERT OR IGNORE INTO book_collections (collection_id, book_id) VALUES (?1, ?2)"
    } else {
        "DELETE FROM book_collections WHERE collection_id = ?1 AND book_id = ?2"
    };
    conn.execute(sql, [id, book])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Database;

    #[test]
    fn names_are_unique_and_never_blank() {
        let dir = tempfile::tempdir().unwrap();
        Database::new(dir.path().into())
            .with(|conn| {
                let first = create(conn, " Novels ")?;
                assert_eq!(first.name, "Novels");
                assert!(matches!(create(conn, "novels"), Err(AppError::NameTaken)));
                assert!(create(conn, "  ").is_err());
                rename(conn, first.id, "Khmer novels")?;
                assert_eq!(list(conn)?[0].name, "Khmer novels");
                remove(conn, first.id)?;
                assert!(list(conn)?.is_empty());
                Ok(())
            })
            .unwrap();
    }
}
