use std::{collections::HashMap, fs, path::Path};

use rusqlite::{Connection, OptionalExtension, Row, params, types::Type};
use serde::{Deserialize, Serialize};

use super::{Database, annotations};
use crate::{
    error::{AppError, Result},
    library::import::{Fingerprint, fingerprint, modified},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Format {
    Epub,
    Pdf,
}

impl Format {
    pub fn extension(self) -> &'static str {
        match self {
            Self::Epub => "epub",
            Self::Pdf => "pdf",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Book {
    pub id: i64,
    pub path: String,
    pub managed: bool,
    pub format: Format,
    pub file_size: i64,
    pub title: String,
    pub author: Option<String>,
    pub publisher: Option<String>,
    pub published: Option<String>,
    pub description: Option<String>,
    pub language: Option<String>,
    pub favorite: bool,
    pub inspected: bool,
    pub added_at: String,
    pub last_opened_at: Option<String>,
    pub location: Option<String>,
    pub progress: f64,
    /// Changes whenever the cover does. `None` when there is no cover.
    pub cover_version: Option<i64>,
    pub collections: Vec<i64>,
    /// The file is no longer where it was.
    pub missing: bool,
}

pub struct NewBook {
    pub print: Fingerprint,
    pub path: String,
    pub managed: bool,
    pub format: Format,
    pub title: String,
    pub author: Option<String>,
    pub publisher: Option<String>,
    pub published: Option<String>,
    pub description: Option<String>,
    pub language: Option<String>,
    pub cover: Option<Vec<u8>>,
}

/// The details a reader can edit. An empty string clears a field.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BookPatch {
    title: Option<String>,
    author: Option<String>,
    publisher: Option<String>,
    published: Option<String>,
    description: Option<String>,
    language: Option<String>,
    favorite: Option<bool>,
}

const SELECT: &str = "SELECT b.*, c.version AS cover_version
    FROM books b LEFT JOIN book_covers c ON c.book_id = b.id";

fn from_row(row: &Row) -> rusqlite::Result<Book> {
    let format: String = row.get("format")?;
    let path: String = row.get("path")?;
    Ok(Book {
        id: row.get("id")?,
        missing: !Path::new(&path).is_file(),
        path,
        managed: row.get("managed")?,
        format: match format.as_str() {
            "epub" => Format::Epub,
            "pdf" => Format::Pdf,
            other => {
                return Err(rusqlite::Error::FromSqlConversionFailure(
                    0,
                    Type::Text,
                    format!("unknown format {other}").into(),
                ));
            }
        },
        file_size: row.get("file_size")?,
        title: row.get("title")?,
        author: row.get("author")?,
        publisher: row.get("publisher")?,
        published: row.get("published")?,
        description: row.get("description")?,
        language: row.get("language")?,
        favorite: row.get("favorite")?,
        inspected: row.get("inspected")?,
        added_at: row.get("added_at")?,
        last_opened_at: row.get("last_opened_at")?,
        location: row.get("location")?,
        progress: row.get("progress")?,
        cover_version: row.get("cover_version")?,
        collections: Vec::new(),
    })
}

pub fn list(conn: &Connection) -> Result<Vec<Book>> {
    let mut memberships: HashMap<i64, Vec<i64>> = HashMap::new();
    let mut statement = conn.prepare("SELECT book_id, collection_id FROM book_collections")?;
    for row in statement.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))? {
        let (book, collection) = row?;
        memberships.entry(book).or_default().push(collection);
    }
    let mut statement = conn.prepare(&format!("{SELECT} ORDER BY b.id"))?;
    let mut books = statement
        .query_map([], from_row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for book in &mut books {
        book.collections = memberships.remove(&book.id).unwrap_or_default();
    }
    Ok(books)
}

pub fn get(conn: &Connection, id: i64) -> Result<Book> {
    let mut book = conn
        .query_row(&format!("{SELECT} WHERE b.id = ?1"), [id], from_row)
        .optional()?
        .ok_or(AppError::NotFound("book"))?;
    book.collections = conn
        .prepare("SELECT collection_id FROM book_collections WHERE book_id = ?1")?
        .query_map([id], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(book)
}

pub fn insert(conn: &mut Connection, book: &NewBook) -> Result<i64> {
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO books (content_hash, path, managed, format, file_size, file_modified,
             title, author, publisher, published, description, language, inspected)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            book.print.hash,
            book.path,
            book.managed,
            book.format.extension(),
            book.print.size,
            book.print.modified,
            book.title,
            book.author,
            book.publisher,
            book.published,
            book.description,
            book.language,
            book.format == Format::Epub,
        ],
    )?;
    let id = tx.last_insert_rowid();
    if let Some(cover) = &book.cover {
        set_cover(&tx, id, cover)?;
    }
    tx.commit()?;
    Ok(id)
}

/// If these contents are in the library, points the book at this file when its
/// own has gone, and returns its id.
pub fn reconnect(conn: &Connection, print: &Fingerprint, path: &Path) -> Result<Option<i64>> {
    let known: Option<(i64, String)> = conn
        .query_row(
            "SELECT id, path FROM books WHERE content_hash = ?1",
            [&print.hash],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let Some((id, old_path)) = known else {
        return Ok(None);
    };
    if !Path::new(&old_path).is_file() {
        conn.execute(
            "UPDATE books SET path = ?2, managed = 0, file_modified = ?3 WHERE id = ?1",
            params![id, path.to_string_lossy(), print.modified],
        )?;
    }
    Ok(Some(id))
}

pub fn update(conn: &mut Connection, id: i64, patch: &BookPatch) -> Result<Book> {
    let tx = conn.transaction()?;
    let title = patch.title.as_deref().map(str::trim);
    if let Some(title) = title.filter(|title| !title.is_empty()) {
        tx.execute(
            "UPDATE books SET title = ?2 WHERE id = ?1",
            params![id, title],
        )?;
    }
    for (column, value) in [
        ("author", &patch.author),
        ("publisher", &patch.publisher),
        ("published", &patch.published),
        ("description", &patch.description),
        ("language", &patch.language),
    ] {
        if let Some(value) = value {
            tx.execute(
                &format!("UPDATE books SET {column} = nullif(trim(?2), '') WHERE id = ?1"),
                params![id, value],
            )?;
        }
    }
    if let Some(favorite) = patch.favorite {
        tx.execute(
            "UPDATE books SET favorite = ?2 WHERE id = ?1",
            params![id, favorite],
        )?;
    }
    tx.commit()?;
    get(conn, id)
}

/// Fills in what the interface learned from a PDF, never replacing an edit.
pub fn set_pdf_details(
    conn: &mut Connection,
    id: i64,
    title: Option<&str>,
    author: Option<&str>,
    cover: Option<&[u8]>,
) -> Result<Book> {
    let tx = conn.transaction()?;
    let changed = tx.execute(
        "UPDATE books SET title = coalesce(nullif(trim(?2), ''), title),
             author = coalesce(author, nullif(trim(?3), '')), inspected = 1
         WHERE id = ?1 AND inspected = 0",
        params![id, title, author],
    )?;
    if changed == 1
        && let Some(cover) = cover
    {
        set_cover(&tx, id, cover)?;
    }
    tx.commit()?;
    get(conn, id)
}

pub fn set_cover(conn: &Connection, id: i64, jpeg: &[u8]) -> Result<()> {
    conn.execute(
        "INSERT INTO book_covers (book_id, image) VALUES (?1, ?2)
         ON CONFLICT (book_id) DO UPDATE SET image = excluded.image, version = version + 1",
        params![id, jpeg],
    )?;
    Ok(())
}

pub fn cover(conn: &Connection, id: i64) -> Result<Vec<u8>> {
    conn.query_row(
        "SELECT image FROM book_covers WHERE book_id = ?1",
        [id],
        |row| row.get(0),
    )
    .optional()?
    .ok_or(AppError::NotFound("cover"))
}

pub fn path(conn: &Connection, id: i64) -> Result<String> {
    conn.query_row("SELECT path FROM books WHERE id = ?1", [id], |row| {
        row.get(0)
    })
    .optional()?
    .ok_or(AppError::NotFound("book"))
}

/// ANNN's own copies sit directly in its books folder. Nothing else may be deleted, or
/// put in a backup, whatever the database says.
pub fn is_own_copy(database: &Database, path: &Path) -> bool {
    path.file_name().is_some() && path.parent() == Some(&database.dir().join("books"))
}

/// Forgets a book. The file stays, unless it is a copy ANNN made for itself.
pub fn remove(database: &Database, id: i64) -> Result<()> {
    let book = database.with(|conn| {
        let book = get(conn, id)?;
        conn.execute("DELETE FROM books WHERE id = ?1", [id])?;
        Ok(book)
    })?;
    let path = Path::new(&book.path);
    if book.managed && is_own_copy(database, path) {
        match fs::remove_file(path) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
            _ => {}
        }
    }
    Ok(())
}

/// Points a book at a file the reader chose, if it really is the same book.
pub fn locate(database: &Database, id: i64, path: &Path) -> Result<Book> {
    let print = fingerprint(path)?;
    database.with(|conn| {
        let changed = conn.execute(
            "UPDATE books SET path = ?2, managed = 0, file_modified = ?3
             WHERE id = ?1 AND content_hash = ?4",
            params![id, path.to_string_lossy(), print.modified, print.hash],
        )?;
        if changed == 0 {
            return Err(AppError::DifferentFile);
        }
        get(conn, id)
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    pub book: Book,
    /// The file's contents are not what they were, so saved places may be off.
    pub changed: bool,
}

pub fn open(database: &Database, id: i64) -> Result<Opened> {
    let (path, hash, size, time): (String, String, i64, i64) = database.with(|conn| {
        conn.query_row(
            "SELECT path, content_hash, file_size, file_modified FROM books WHERE id = ?1",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()?
        .ok_or(AppError::NotFound("book"))
    })?;
    let metadata = fs::metadata(&path)?;
    let mut changed = false;
    // Hashing a large book takes a moment, so only do it if the file looks touched.
    if metadata.len() as i64 != size || modified(&metadata) != time {
        let print = fingerprint(Path::new(&path))?;
        changed = print.hash != hash;
        database.with(|conn| {
            // The new contents may already be another book; then keep the old hash.
            conn.execute(
                "UPDATE OR IGNORE books SET content_hash = ?2, file_size = ?3, file_modified = ?4
                 WHERE id = ?1",
                params![id, print.hash, print.size, print.modified],
            )?;
            if changed {
                annotations::distrust(conn, id)?;
            }
            Ok(())
        })?;
    }
    database.with(|conn| {
        conn.execute(
            "UPDATE books SET last_opened_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1",
            [id],
        )?;
        Ok(Opened {
            book: get(conn, id)?,
            changed,
        })
    })
}

pub fn save_position(conn: &Connection, id: i64, location: &str, progress: f64) -> Result<()> {
    let progress = if progress.is_finite() {
        progress.clamp(0.0, 1.0)
    } else {
        0.0
    };
    conn.execute(
        "UPDATE books SET location = ?2, progress = ?3 WHERE id = ?1",
        params![id, location, progress],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;

    fn add(database: &Database, dir: &Path, name: &str) -> (i64, PathBuf) {
        let path = dir.join(name);
        fs::write(&path, format!("%PDF-1.7 {name}")).unwrap();
        let (id, _) = crate::library::import::import(database, &path).unwrap();
        (id, path)
    }

    #[test]
    fn editing_details_trims_and_clears() {
        let dir = tempfile::tempdir().unwrap();
        let database = Database::new(dir.path().join("data"));
        let (id, _) = add(&database, dir.path(), "a_long_name.pdf");
        let edit = |json: &str| {
            let patch: BookPatch = serde_json::from_str(json).unwrap();
            database.with(|c| update(c, id, &patch)).unwrap()
        };
        assert_eq!(edit("{}").title, "a long name");
        let book = edit(r#"{"title":"  New  ","author":"Someone","favorite":true}"#);
        assert_eq!((book.title.as_str(), book.favorite), ("New", true));
        let book = edit(r#"{"title":"  ","author":" "}"#);
        assert_eq!((book.title.as_str(), book.author), ("New", None));
    }

    #[test]
    fn opening_notices_a_changed_file_once() {
        let dir = tempfile::tempdir().unwrap();
        let database = Database::new(dir.path().join("data"));
        let (id, path) = add(&database, dir.path(), "a.pdf");
        assert!(!open(&database, id).unwrap().changed);
        fs::write(&path, "%PDF-1.7 a different edition").unwrap();
        assert!(open(&database, id).unwrap().changed);
        assert!(!open(&database, id).unwrap().changed);
    }

    #[test]
    fn locating_refuses_a_different_book() {
        let dir = tempfile::tempdir().unwrap();
        let database = Database::new(dir.path().join("data"));
        let (id, path) = add(&database, dir.path(), "a.pdf");
        let (_, other) = add(&database, dir.path(), "b.pdf");
        let moved = dir.path().join("moved.pdf");
        fs::rename(&path, &moved).unwrap();
        assert!(matches!(
            locate(&database, id, &other),
            Err(AppError::DifferentFile)
        ));
        assert!(!locate(&database, id, &moved).unwrap().missing);
    }

    #[test]
    fn position_is_saved_and_kept_in_range() {
        let dir = tempfile::tempdir().unwrap();
        let database = Database::new(dir.path().join("data"));
        let (id, _) = add(&database, dir.path(), "a.pdf");
        database
            .with(|c| save_position(c, id, "page:3", 1.7))
            .unwrap();
        let book = open(&database, id).unwrap().book;
        assert_eq!(
            (book.location.as_deref(), book.progress),
            (Some("page:3"), 1.0)
        );
    }
}
