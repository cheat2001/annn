use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, Result};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Word {
    pub id: i64,
    pub book_id: Option<i64>,
    #[serde(flatten)]
    pub content: NewWord,
}

/// Also the shape of a word in an exported file.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewWord {
    pub word: String,
    pub definition: String,
    pub example: String,
    pub book_title: String,
    pub chapter: String,
    pub location: String,
    pub note: String,
    pub status: Option<String>,
    pub card: String,
    pub due: Option<String>,
    pub created_at: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WordPatch {
    definition: Option<String>,
    note: Option<String>,
    status: Option<String>,
    card: Option<String>,
    due: Option<String>,
}

fn from_row(row: &Row) -> rusqlite::Result<Word> {
    Ok(Word {
        id: row.get("id")?,
        book_id: row.get("book_id")?,
        content: NewWord {
            word: row.get("word")?,
            definition: row.get("definition")?,
            example: row.get("example")?,
            book_title: row.get("book_title")?,
            chapter: row.get("chapter")?,
            location: row.get("location")?,
            note: row.get("note")?,
            status: row.get("status")?,
            card: row.get("card")?,
            due: row.get("due")?,
            created_at: row.get("created_at")?,
        },
    })
}

pub fn list(conn: &Connection) -> Result<Vec<Word>> {
    Ok(conn
        .prepare("SELECT * FROM words ORDER BY created_at DESC, id DESC")?
        .query_map([], from_row)?
        .collect::<rusqlite::Result<_>>()?)
}

pub fn find(conn: &Connection, word: &str) -> Result<Option<Word>> {
    Ok(conn
        .query_row(
            "SELECT * FROM words WHERE word = ?1 COLLATE NOCASE",
            [word.trim()],
            from_row,
        )
        .optional()?)
}

/// Saves a word. One that is saved already stays as it is, with its progress.
/// The second value tells whether it is new.
pub fn add(conn: &Connection, book_id: Option<i64>, new: &NewWord) -> Result<(Word, bool)> {
    let added = conn.execute(
        "INSERT INTO words (word, definition, example, book_id, book_title, chapter, location,
             note, status, card, due, created_at)
         VALUES (trim(?1), ?2, ?3, (SELECT id FROM books WHERE id = ?4), ?5, ?6, ?7, ?8,
             coalesce(?9, 'new'), ?10,
             coalesce(?11, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
             coalesce(?12, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))
         ON CONFLICT DO NOTHING",
        params![
            new.word,
            new.definition,
            new.example,
            book_id,
            new.book_title,
            new.chapter,
            new.location,
            new.note,
            new.status,
            new.card,
            new.due,
            new.created_at
        ],
    )?;
    let word = find(conn, &new.word)?.ok_or(AppError::NotFound("word"))?;
    Ok((word, added > 0))
}

pub fn update(conn: &Connection, id: i64, patch: &WordPatch) -> Result<Word> {
    conn.execute(
        "UPDATE words SET definition = coalesce(?2, definition), note = coalesce(?3, note),
             status = coalesce(?4, status), card = coalesce(?5, card), due = coalesce(?6, due)
         WHERE id = ?1",
        params![
            id,
            patch.definition,
            patch.note,
            patch.status,
            patch.card,
            patch.due
        ],
    )?;
    conn.query_row("SELECT * FROM words WHERE id = ?1", [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound("word"))
}

pub fn remove(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM words WHERE id = ?1", [id])?;
    Ok(())
}

/// A spreadsheet runs a cell that starts like a formula. Text from books must not.
fn cell(text: &str) -> String {
    let guard = if text.starts_with(['=', '+', '-', '@', '\t', '\r']) {
        "'"
    } else {
        ""
    };
    format!("\"{guard}{}\"", text.replace('"', "\"\""))
}

pub fn csv(conn: &Connection) -> Result<String> {
    // The mark lets spreadsheet programs recognise Khmer as Unicode.
    let mut out = String::from("\u{feff}word,definition,example,book,chapter,note,status\r\n");
    for Word { content, .. } in list(conn)? {
        let cells = [
            &content.word,
            &content.definition,
            &content.example,
            &content.book_title,
            &content.chapter,
            &content.note,
            content.status.as_ref().unwrap_or(&String::new()),
        ]
        .map(|text| cell(text));
        out.push_str(&cells.join(","));
        out.push_str("\r\n");
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::annotations::tests::library;

    #[test]
    fn a_word_is_saved_once_and_outlives_its_book() {
        let conn = library();
        let lamp = NewWord {
            word: "lamp".into(),
            definition: "a light".into(),
            book_title: "Quiet Hours".into(),
            ..Default::default()
        };
        let (word, new) = add(&conn, Some(1), &lamp).unwrap();
        assert!(new && word.book_id == Some(1));
        let patch = WordPatch {
            status: Some("learning".into()),
            ..Default::default()
        };
        update(&conn, word.id, &patch).unwrap();
        let again = NewWord {
            word: " Lamp".into(),
            ..Default::default()
        };
        let (same, new) = add(&conn, None, &again).unwrap();
        assert!(!new);
        assert_eq!(same.content.status.as_deref(), Some("learning"));

        conn.execute("DELETE FROM books", []).unwrap();
        let kept = find(&conn, "LAMP").unwrap().unwrap();
        assert_eq!(
            (kept.book_id, kept.content.book_title.as_str()),
            (None, "Quiet Hours")
        );
    }

    #[test]
    fn exported_cells_cannot_become_formulas() {
        assert_eq!(cell("say \"hi\""), "\"say \"\"hi\"\"\"");
        assert_eq!(cell("=1+1"), "\"'=1+1\"");
    }
}
