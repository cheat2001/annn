//! Reading and writing the reader's notes as files other programs can use.

use std::fmt::Write;

use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::{
    annotations::{self, NewAnnotation},
    words::{self, NewWord},
};
use crate::error::{AppError, Result};

const VERSION: u32 = 1;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NotesFile {
    /// The format's version, which also identifies the file as ANNN's.
    annn_notes: u32,
    books: Vec<BookNotes>,
    #[serde(default)]
    words: Vec<NewWord>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BookNotes {
    content_hash: String,
    title: String,
    author: Option<String>,
    annotations: Vec<NewAnnotation>,
}

fn collect(conn: &Connection) -> Result<Vec<BookNotes>> {
    let books = conn
        .prepare("SELECT id, content_hash, title, author FROM books ORDER BY title COLLATE NOCASE")?
        .query_map([], |row| {
            Ok((row.get::<_, i64>(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut all = Vec::new();
    for (id, content_hash, title, author) in books {
        let annotations: Vec<_> = annotations::list(conn, Some(id))?
            .into_iter()
            .map(|annotation| annotation.content)
            .collect();
        if !annotations.is_empty() {
            all.push(BookNotes {
                content_hash,
                title,
                author,
                annotations,
            });
        }
    }
    Ok(all)
}

pub fn json(conn: &Connection) -> Result<String> {
    Ok(serde_json::to_string_pretty(&NotesFile {
        annn_notes: VERSION,
        books: collect(conn)?,
        words: words::list(conn)?
            .into_iter()
            .map(|word| word.content)
            .collect(),
    })?)
}

/// Keeps text from being read as Markdown syntax at the start of a line.
fn quoted(text: &str, prefix: &str) -> String {
    text.lines()
        .map(|line| format!("{prefix}{}\n", line.trim()))
        .collect()
}

pub fn markdown(conn: &Connection) -> Result<String> {
    let mut out = String::from("# Notes from ANNN\n");
    for book in collect(conn)? {
        write!(out, "\n## {}\n", book.title).ok();
        if let Some(author) = &book.author {
            write!(out, "\n*{author}*\n").ok();
        }
        let mut chapter = String::new();
        for note in &book.annotations {
            if note.chapter != chapter {
                chapter.clone_from(&note.chapter);
                write!(out, "\n### {chapter}\n").ok();
            }
            out.push('\n');
            if note.kind == "bookmark" {
                write!(out, "Bookmark at {:.0}%\n\n", note.progress * 100.0).ok();
            }
            out.push_str(&quoted(&note.text, "> "));
            if !note.note.is_empty() {
                out.push('\n');
                out.push_str(&quoted(&note.note, ""));
            }
        }
    }
    Ok(out)
}

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    pub added: u32,
    /// Already in the library, so left as they were.
    pub skipped: u32,
    /// Books in the file that are not in this library.
    pub missing_books: Vec<String>,
}

/// Adds notes from an exported file to the books it was made from. Existing notes win.
pub fn import(conn: &mut Connection, json: &str) -> Result<Imported> {
    let file: NotesFile =
        serde_json::from_str(json).map_err(|error| AppError::BadNotesFile(error.to_string()))?;
    if file.annn_notes != VERSION {
        return Err(AppError::BadNotesFile(format!(
            "unknown version {}",
            file.annn_notes
        )));
    }
    let mut result = Imported::default();
    let tx = conn.transaction()?;
    for book in file.books {
        let id: Option<i64> = tx
            .query_row(
                "SELECT id FROM books WHERE content_hash = ?1",
                [&book.content_hash],
                |row| row.get(0),
            )
            .optional()?;
        let Some(id) = id else {
            result.missing_books.push(book.title);
            continue;
        };
        for note in &book.annotations {
            let known = tx.query_row(
                "SELECT count(*) FROM annotations WHERE book_id = ?1 AND kind = ?2 AND location = ?3",
                (id, &note.kind, &note.location),
                |row| row.get::<_, i64>(0),
            )? > 0;
            if known {
                result.skipped += 1;
            } else {
                // The file came from outside, so its locations are checked before use.
                annotations::add(&tx, id, note, "unchecked")?;
                result.added += 1;
            }
        }
    }
    for word in &file.words {
        match words::add(&tx, None, word)? {
            (_, true) => result.added += 1,
            (_, false) => result.skipped += 1,
        }
    }
    tx.commit()?;
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::annotations::tests::{library, sample};

    #[test]
    fn exported_notes_come_back() {
        let source = library();
        let made = annotations::add(&source, 1, &sample("a"), "ok").unwrap();
        annotations::update(&source, made.id, None, Some("my thought")).unwrap();
        let file = json(&source).unwrap();

        let mut target = library();
        let first = import(&mut target, &file).unwrap();
        assert_eq!((first.added, first.skipped), (1, 0));
        let again = import(&mut target, &file).unwrap();
        assert_eq!((again.added, again.skipped), (0, 1));
        let notes = annotations::list(&target, None).unwrap();
        assert_eq!(notes[0].content.note, "my thought");
        assert_eq!(notes[0].state, "unchecked");

        target.execute("DELETE FROM books", []).unwrap();
        let without = import(&mut target, &file).unwrap();
        assert_eq!(without.missing_books, ["Quiet Hours"]);
        assert!(import(&mut target, "{\"a\": 1}").is_err());
    }

    #[test]
    fn markdown_is_readable() {
        let conn = library();
        let made = annotations::add(&conn, 1, &sample("a"), "ok").unwrap();
        annotations::update(&conn, made.id, None, Some("my thought")).unwrap();
        let text = markdown(&conn).unwrap();
        assert!(text.contains(
            "## Quiet Hours\n\n*M. Chenda*\n\n### One\n\n> a quiet room\n\nmy thought\n"
        ));
    }
}
