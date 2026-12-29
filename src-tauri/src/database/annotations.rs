use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, Result};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Annotation {
    pub id: i64,
    pub book_id: i64,
    #[serde(flatten)]
    pub content: NewAnnotation,
    pub state: String,
    pub created_at: String,
}

/// Also the shape of an annotation in an exported file.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewAnnotation {
    pub kind: String,
    pub color: String,
    pub location: String,
    pub text: String,
    #[serde(default)]
    pub before: String,
    #[serde(default)]
    pub after: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub progress: f64,
    #[serde(default)]
    pub note: String,
}

fn from_row(row: &Row) -> rusqlite::Result<Annotation> {
    Ok(Annotation {
        id: row.get("id")?,
        book_id: row.get("book_id")?,
        content: NewAnnotation {
            kind: row.get("kind")?,
            color: row.get("color")?,
            location: row.get("location")?,
            text: row.get("text")?,
            before: row.get("before")?,
            after: row.get("after")?,
            chapter: row.get("chapter")?,
            progress: row.get("progress")?,
            note: row.get("note")?,
        },
        state: row.get("state")?,
        created_at: row.get("created_at")?,
    })
}

/// One book's annotations, or everyone's, in reading order.
pub fn list(conn: &Connection, book_id: Option<i64>) -> Result<Vec<Annotation>> {
    Ok(conn
        .prepare(
            "SELECT * FROM annotations WHERE ?1 IS NULL OR book_id = ?1
             ORDER BY book_id, progress, id",
        )?
        .query_map([book_id], from_row)?
        .collect::<rusqlite::Result<_>>()?)
}

pub fn get(conn: &Connection, id: i64) -> Result<Annotation> {
    conn.query_row("SELECT * FROM annotations WHERE id = ?1", [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound("annotation"))
}

/// Marking the same passage again recolours it and keeps its note.
pub fn add(
    conn: &Connection,
    book_id: i64,
    new: &NewAnnotation,
    state: &str,
) -> Result<Annotation> {
    let id: i64 = conn.query_row(
        "INSERT INTO annotations
             (book_id, kind, color, location, text, before, after, chapter, progress, note, state)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, min(max(?9, 0.0), 1.0), ?10, ?11)
         ON CONFLICT (book_id, kind, location) DO UPDATE SET color = excluded.color
         RETURNING id",
        params![
            book_id,
            new.kind,
            new.color,
            new.location,
            new.text,
            new.before,
            new.after,
            new.chapter,
            new.progress,
            new.note,
            state
        ],
        |row| row.get(0),
    )?;
    get(conn, id)
}

pub fn update(
    conn: &Connection,
    id: i64,
    color: Option<&str>,
    note: Option<&str>,
) -> Result<Annotation> {
    conn.execute(
        "UPDATE annotations SET color = coalesce(?2, color), note = coalesce(?3, note),
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?1",
        params![id, color, note],
    )?;
    get(conn, id)
}

/// Records where an annotation is after its book changed, or that it cannot be found.
pub fn settle(conn: &Connection, id: i64, location: Option<&str>) -> Result<Annotation> {
    // Another annotation may already be at the new place; then this one needs a person.
    let moved = conn.execute(
        "UPDATE OR IGNORE annotations SET location = ?2, state = 'ok'
         WHERE id = ?1 AND ?2 IS NOT NULL",
        params![id, location],
    )?;
    if moved == 0 {
        conn.execute("UPDATE annotations SET state = 'lost' WHERE id = ?1", [id])?;
    }
    get(conn, id)
}

pub fn remove(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM annotations WHERE id = ?1", [id])?;
    Ok(())
}

/// Called when a book's file is no longer the one its annotations were made in.
pub fn distrust(conn: &Connection, book_id: i64) -> Result<()> {
    conn.execute(
        "UPDATE annotations SET state = 'unchecked' WHERE book_id = ?1",
        [book_id],
    )?;
    Ok(())
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn sample(location: &str) -> NewAnnotation {
        NewAnnotation {
            kind: "highlight".into(),
            color: "amber".into(),
            location: location.into(),
            text: "a quiet room".into(),
            chapter: "One".into(),
            progress: 0.4,
            ..Default::default()
        }
    }

    pub fn library() -> Connection {
        let mut conn = Connection::open_in_memory().unwrap();
        crate::database::migrations::run(&mut conn).unwrap();
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             INSERT INTO books (id, content_hash, path, format, file_size, file_modified, title, author)
             VALUES (1, 'hash-1', '/a.epub', 'epub', 1, 1, 'Quiet Hours', 'M. Chenda');",
        )
        .unwrap();
        conn
    }

    #[test]
    fn marking_a_passage_twice_keeps_its_note() {
        let conn = library();
        let first = add(&conn, 1, &sample("a"), "ok").unwrap();
        update(&conn, first.id, None, Some("remember this")).unwrap();
        let mut again = sample("a");
        again.color = "blue".into();
        let second = add(&conn, 1, &again, "ok").unwrap();
        assert_eq!(second.id, first.id);
        assert_eq!(second.content.color, "blue");
        assert_eq!(second.content.note, "remember this");
    }

    #[test]
    fn a_changed_book_makes_annotations_prove_themselves() {
        let conn = library();
        let kept = add(&conn, 1, &sample("a"), "ok").unwrap();
        let gone = add(&conn, 1, &sample("b"), "ok").unwrap();
        distrust(&conn, 1).unwrap();
        assert!(
            list(&conn, Some(1))
                .unwrap()
                .iter()
                .all(|a| a.state == "unchecked")
        );

        let kept = settle(&conn, kept.id, Some("c")).unwrap();
        assert_eq!(
            (kept.content.location.as_str(), kept.state.as_str()),
            ("c", "ok")
        );
        assert_eq!(settle(&conn, gone.id, None).unwrap().state, "lost");
        // Two annotations never collapse into one place silently.
        assert_eq!(settle(&conn, gone.id, Some("c")).unwrap().state, "lost");
    }
}
