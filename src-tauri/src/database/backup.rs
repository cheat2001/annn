//! A backup is a ZIP file: the database, and the books ANNN keeps copies of.

use std::{
    fs::{self, File},
    io::{self, BufReader, BufWriter},
    path::{Path, PathBuf},
};

use rusqlite::{Connection, OpenFlags};
use zip::{CompressionMethod, ZipArchive, ZipWriter, write::SimpleFileOptions};

use super::{Database, FILE_NAME, migrations};
use crate::error::{AppError, Result};

const BOOKS: &str = "books/";
/// The library a restore replaced, kept in case the wrong backup was chosen.
const PREVIOUS: &str = "annn-before-restore.db";

fn bad(error: impl ToString) -> AppError {
    AppError::BadBackup(error.to_string())
}

/// Problems SQLite finds in the data, or nothing when all is well.
pub fn problems(conn: &Connection) -> Result<Vec<String>> {
    let mut found: Vec<String> = conn
        .prepare("PRAGMA integrity_check")?
        .query_map([], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    found.retain(|line| line != "ok");
    let broken: i64 =
        conn.query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |row| {
            row.get(0)
        })?;
    if broken > 0 {
        found.push(format!("{broken} records point at something that is gone"));
    }
    Ok(found)
}

pub fn create(database: &Database, target: &Path) -> Result<()> {
    let folder = target.parent().unwrap_or(Path::new("."));
    let snapshot = folder.join(format!(".annn-backup-{}.db", std::process::id()));
    let partial = target.with_extension("partial");
    let _ = fs::remove_file(&snapshot);

    let result = (|| {
        let copies = database.with(|conn| {
            let problems = problems(conn)?;
            if let Some(problem) = problems.first() {
                return Err(bad(problem));
            }
            // Unlike copying the file, this is consistent whatever else is going on.
            conn.execute("VACUUM INTO ?1", [snapshot.to_string_lossy()])?;
            Ok(conn
                .prepare("SELECT path FROM books WHERE managed = 1")?
                .query_map([], |row| row.get::<_, String>(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?)
        })?;

        let mut zip = ZipWriter::new(BufWriter::new(File::create(&partial)?));
        let options = SimpleFileOptions::default().large_file(true);
        zip.start_file(FILE_NAME, options).map_err(bad)?;
        io::copy(&mut File::open(&snapshot)?, &mut zip)?;
        for path in copies.iter().map(Path::new) {
            let (Some(name), Ok(mut book)) = (path.file_name(), File::open(path)) else {
                continue;
            };
            // Books are compressed already.
            let stored = options.compression_method(CompressionMethod::Stored);
            zip.start_file(format!("{BOOKS}{}", name.to_string_lossy()), stored)
                .map_err(bad)?;
            io::copy(&mut book, &mut zip)?;
        }
        zip.finish()
            .map_err(bad)?
            .into_inner()
            .map_err(|error| error.into_error())?
            .sync_all()?;
        // Only a finished backup ever carries the chosen name.
        fs::rename(&partial, target)?;
        Ok(())
    })();
    let _ = fs::remove_file(&snapshot);
    if result.is_err() {
        let _ = fs::remove_file(&partial);
    }
    result
}

/// Checks a backup completely before anything in the library is touched.
fn prepare(archive: &mut ZipArchive<BufReader<File>>, dir: &Path, copy: &Path) -> Result<()> {
    let mut entry = archive.by_name(FILE_NAME).map_err(bad)?;
    io::copy(&mut entry, &mut File::create(copy)?)?;
    drop(entry);

    let flags = OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let mut conn = Connection::open_with_flags(copy, flags).map_err(bad)?;
    let is_annn: bool = conn
        .query_row(
            "SELECT count(*) = 2 FROM sqlite_schema WHERE name IN ('books', 'preferences')",
            [],
            |row| row.get(0),
        )
        .map_err(bad)?;
    if !is_annn {
        return Err(bad("no library inside"));
    }
    if let Some(problem) = problems(&conn).map_err(bad)?.first() {
        return Err(bad(problem));
    }
    migrations::run(&mut conn)?;

    // Agreeing to send text somewhere is a decision for this computer, not for a file.
    // Neither is which program to run.
    conn.execute(
        "UPDATE providers SET allowed = 0, settings = json_remove(settings, '$.path', '$.args')",
        [],
    )?;

    // ANNN's own copies live in this computer's data folder now.
    let copies = conn
        .prepare("SELECT id, path FROM books WHERE managed = 1")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<rusqlite::Result<Vec<(i64, String)>>>()?;
    for (id, path) in copies {
        // The backup may come from another system, with other path separators.
        if let Some(name) = path
            .rsplit(['/', '\\'])
            .next()
            .filter(|name| !name.is_empty())
        {
            let path = dir.join("books").join(name);
            conn.execute(
                "UPDATE books SET path = ?2 WHERE id = ?1",
                (id, path.to_string_lossy()),
            )?;
        }
    }
    Ok(())
}

fn extract_books(archive: &mut ZipArchive<BufReader<File>>, dir: &Path) -> Result<()> {
    let folder = dir.join("books");
    fs::create_dir_all(&folder)?;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(bad)?;
        // Take only a plain file name, so an entry can never leave the books folder.
        let full = entry.name().map_err(bad)?.into_owned();
        let Some(name) = full
            .strip_prefix(BOOKS)
            .filter(|name| !name.is_empty() && !name.contains(['/', '\\', ':']) && *name != "..")
            .map(PathBuf::from)
        else {
            continue;
        };
        let target = folder.join(name);
        if !target.exists() {
            let partial = target.with_extension("partial");
            io::copy(&mut entry, &mut File::create(&partial)?)?;
            fs::rename(partial, target)?;
        }
    }
    Ok(())
}

pub fn restore(database: &Database, source: &Path) -> Result<()> {
    let dir = database.dir().to_path_buf();
    let copy = dir.join("annn-restoring.db");
    let _ = fs::remove_file(&copy);
    let mut archive = ZipArchive::new(BufReader::new(File::open(source)?)).map_err(bad)?;
    let result = prepare(&mut archive, &dir, &copy)
        .and_then(|()| extract_books(&mut archive, &dir))
        .and_then(|()| {
            database.while_closed(|current| {
                fs::rename(current, dir.join(PREVIOUS))?;
                fs::rename(&copy, current).inspect_err(|_| {
                    let _ = fs::rename(dir.join(PREVIOUS), current);
                })?;
                Ok(())
            })
        });
    let _ = fs::remove_file(&copy);
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn titles(database: &Database) -> Vec<String> {
        database
            .with(|conn| {
                Ok(conn
                    .prepare("SELECT title FROM books ORDER BY id")?
                    .query_map([], |row| row.get(0))?
                    .collect::<rusqlite::Result<_>>()?)
            })
            .unwrap()
    }

    fn add(database: &Database, title: &str, path: &Path) {
        database
            .with(|conn| {
                conn.execute(
                    "INSERT INTO books (content_hash, path, managed, format, file_size, file_modified, title)
                     VALUES (?1, ?2, 1, 'epub', 1, 1, ?1)",
                    (title, path.to_string_lossy()),
                )?;
                Ok(())
            })
            .unwrap();
    }

    #[test]
    fn a_backup_restores_the_library_and_its_books_elsewhere() {
        let root = tempfile::tempdir().unwrap();
        let old = Database::new(root.path().join("old"));
        let book = old.dir().join("books/one.epub");
        fs::create_dir_all(book.parent().unwrap()).unwrap();
        fs::write(&book, "contents").unwrap();
        add(&old, "One", &book);
        let file = root.path().join("my.annnbackup");
        create(&old, &file).unwrap();
        // Nothing half-made is left beside it.
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 2);

        let new = Database::new(root.path().join("new"));
        add(&new, "Two", Path::new("/two.epub"));
        restore(&new, &file).unwrap();
        assert_eq!(titles(&new), ["One"]);
        assert_eq!(
            fs::read(new.dir().join("books/one.epub")).unwrap(),
            b"contents"
        );
        let path: String = new
            .with(|conn| Ok(conn.query_row("SELECT path FROM books", [], |row| row.get(0))?))
            .unwrap();
        assert_eq!(Path::new(&path), new.dir().join("books/one.epub"));
        assert!(new.dir().join(PREVIOUS).exists());
    }

    #[test]
    fn a_bad_backup_changes_nothing() {
        let root = tempfile::tempdir().unwrap();
        let database = Database::new(root.path().join("data"));
        add(&database, "Mine", Path::new("/mine.epub"));

        let text = root.path().join("text.annnbackup");
        fs::write(&text, "not a zip").unwrap();
        assert!(matches!(
            restore(&database, &text),
            Err(AppError::BadBackup(_))
        ));

        let other = root.path().join("other.annnbackup");
        let mut zip = ZipWriter::new(File::create(&other).unwrap());
        zip.start_file(FILE_NAME, SimpleFileOptions::default())
            .unwrap();
        io::Write::write_all(&mut zip, &b"garbage ".repeat(600)).unwrap();
        zip.finish().unwrap();
        assert!(matches!(
            restore(&database, &other),
            Err(AppError::BadBackup(_))
        ));

        assert_eq!(titles(&database), ["Mine"]);
        assert!(!database.dir().join(PREVIOUS).exists());
    }
}
