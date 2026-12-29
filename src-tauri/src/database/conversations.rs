use rusqlite::{Connection, params};
use serde::Serialize;

use crate::error::Result;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: i64,
    pub title: String,
    /// The interface's own record of what was asked and answered.
    pub turns: serde_json::Value,
    pub updated_at: String,
}

pub fn list(conn: &Connection, book_id: i64) -> Result<Vec<Conversation>> {
    Ok(conn
        .prepare(
            "SELECT id, title, turns, updated_at FROM conversations
             WHERE book_id = ?1 ORDER BY updated_at DESC, id DESC",
        )?
        .query_map([book_id], |row| {
            Ok(Conversation {
                id: row.get(0)?,
                title: row.get(1)?,
                turns: serde_json::from_str(&row.get::<_, String>(2)?).unwrap_or_default(),
                updated_at: row.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?)
}

/// Adds a conversation, or replaces the one with this id. Returns its id.
pub fn save(
    conn: &Connection,
    id: Option<i64>,
    book_id: i64,
    title: &str,
    turns: &serde_json::Value,
) -> Result<i64> {
    let turns = turns.to_string();
    if let Some(id) = id {
        let changed = conn.execute(
            "UPDATE conversations SET title = ?3, turns = ?4,
                 updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ?1 AND book_id = ?2",
            params![id, book_id, title, turns],
        )?;
        if changed > 0 {
            return Ok(id);
        }
    }
    conn.execute(
        "INSERT INTO conversations (book_id, title, turns) VALUES (?1, ?2, ?3)",
        params![book_id, title, turns],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn remove(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM conversations WHERE id = ?1", [id])?;
    Ok(())
}

pub fn clear(conn: &Connection) -> Result<()> {
    conn.execute("DELETE FROM conversations", [])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::annotations::tests::library;
    use serde_json::json;

    #[test]
    fn conversations_belong_to_their_book() {
        let conn = library();
        let id = save(&conn, None, 1, "Who is she?", &json!([{ "text": "a" }])).unwrap();
        assert_eq!(save(&conn, Some(id), 1, "Who?", &json!([])).unwrap(), id);
        let kept = list(&conn, 1).unwrap();
        assert_eq!((kept.len(), kept[0].title.as_str()), (1, "Who?"));
        conn.execute("DELETE FROM books", []).unwrap();
        assert!(list(&conn, 1).unwrap().is_empty());
    }
}
