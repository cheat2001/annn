//! A backup is a ZIP file: the database, and the books ANNN keeps copies of.

use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, BufReader, BufWriter, Read},
    path::{Path, PathBuf},
};

use rusqlite::{Connection, OpenFlags};
use zip::{CompressionMethod, ZipArchive, ZipWriter, write::SimpleFileOptions};

use super::{Database, FILE_NAME, books, migrations, providers};
use crate::error::{AppError, Result};

const BOOKS: &str = "books/";
/// The library a restore replaced, kept in case the wrong backup was chosen.
const PREVIOUS: &str = "annn-before-restore.db";
/// Far more than any library's data, and little enough that a trap cannot fill a disk.
const MAX_DATABASE: u64 = 4 << 30;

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
            if !books::is_own_copy(database, path) {
                continue;
            }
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

/// The file's own name, in a path that may come from another system.
fn plain_name(path: &str) -> Option<&str> {
    path.rsplit(['/', '\\'])
        .next()
        .filter(|name| !matches!(*name, "" | "." | "..") && !name.contains(':'))
}

/// Paths such as `\\server\share`. Only looking at one can sign the reader in to a server.
fn is_network_path(path: &str) -> bool {
    path.len() >= 2 && path.chars().take(2).all(|c| matches!(c, '/' | '\\'))
}

/// Checks a backup completely before anything in the library is touched, and returns the
/// names of the books it should hold. A backup is a file like any other: someone may have
/// made it to do harm.
fn prepare(
    archive: &mut ZipArchive<BufReader<File>>,
    dir: &Path,
    copy: &Path,
) -> Result<HashSet<String>> {
    let entry = archive.by_name(FILE_NAME).map_err(bad)?;
    let size = io::copy(&mut entry.take(MAX_DATABASE), &mut File::create(copy)?).map_err(bad)?;
    if size == MAX_DATABASE {
        return Err(bad("the library inside is too large"));
    }

    let flags = OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let mut conn = Connection::open_with_flags(copy, flags).map_err(bad)?;
    conn.pragma_update(None, "trusted_schema", false)
        .map_err(bad)?;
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

    if !migrations::is_unaltered(&conn)? {
        return Err(bad("the library inside was changed by something else"));
    }

    // Agreeing to send text somewhere is a decision for this computer, not for a file.
    // Neither is which program to run.
    providers::distrust(&conn)?;
    // Nor is going online to look for new versions.
    conn.execute("DELETE FROM preferences WHERE key = 'ui.updates'", [])?;

    let mut names = HashSet::new();
    let paths = conn
        .prepare("SELECT id, path, managed FROM books")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<rusqlite::Result<Vec<(i64, String, bool)>>>()?;
    for (id, path, managed) in paths {
        // An empty path is a missing book, which the reader can locate again.
        let path = match plain_name(&path) {
            // ANNN's own copies live in this computer's data folder now.
            Some(name) if managed => {
                names.insert(name.to_owned());
                dir.join("books").join(name)
            }
            Some(_) if !is_network_path(&path) => continue,
            _ => PathBuf::new(),
        };
        conn.execute(
            "UPDATE books SET path = ?2 WHERE id = ?1",
            (id, path.to_string_lossy()),
        )?;
    }
    Ok(names)
}

/// Takes out the books the library names. `size` is that of the whole backup: books are
/// stored as they are, so together they can never be larger.
fn extract_books(
    archive: &mut ZipArchive<BufReader<File>>,
    dir: &Path,
    names: &HashSet<String>,
    size: u64,
) -> Result<()> {
    let folder = dir.join("books");
    fs::create_dir_all(&folder)?;
    let mut left = size;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(bad)?;
        let full = entry.name().map_err(bad)?.into_owned();
        let Some(name) = full
            .strip_prefix(BOOKS)
            .filter(|name| names.contains(*name))
        else {
            continue;
        };
        if entry.compression() != CompressionMethod::Stored {
            return Err(bad("a book inside is packed in a way ANNN never uses"));
        }
        left = left
            .checked_sub(entry.compressed_size())
            .ok_or_else(|| bad("the books inside are larger than the backup"))?;
        let target = folder.join(name);
        if !target.exists() {
            let partial = target.with_extension("partial");
            let copied = File::create(&partial)
                .and_then(|mut file| io::copy(&mut entry, &mut file))
                .and_then(|_| fs::rename(&partial, &target));
            if let Err(error) = copied {
                let _ = fs::remove_file(&partial);
                return Err(error.into());
            }
        }
    }
    Ok(())
}

pub fn restore(database: &Database, source: &Path) -> Result<()> {
    // Makes sure there is a library to replace.
    database.with(|_| Ok(()))?;
    let dir = database.dir().to_path_buf();
    let copy = dir.join("annn-restoring.db");
    let _ = fs::remove_file(&copy);
    let file = File::open(source)?;
    let size = file.metadata()?.len();
    let mut archive = ZipArchive::new(BufReader::new(file)).map_err(bad)?;
    let result = prepare(&mut archive, &dir, &copy)
        .and_then(|names| extract_books(&mut archive, &dir, &names, size))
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

    /// A backup whose library was changed by `sql` before it was packed.
    fn doctored(root: &Path, sql: &str, books: &[(&str, CompressionMethod)]) -> PathBuf {
        let made = Database::new(root.join("made"));
        made.with(|conn| {
            conn.execute(
                "INSERT INTO providers (kind, name, settings) VALUES ('tool', 'Claude', '{}')",
                [],
            )?;
            conn.execute_batch(sql)?;
            conn.execute("VACUUM INTO ?1", [root.join("packed.db").to_string_lossy()])?;
            Ok(())
        })
        .unwrap();
        let file = root.join("doctored.annnbackup");
        let mut zip = ZipWriter::new(File::create(&file).unwrap());
        zip.start_file(FILE_NAME, SimpleFileOptions::default())
            .unwrap();
        io::copy(&mut File::open(root.join("packed.db")).unwrap(), &mut zip).unwrap();
        for (name, method) in books {
            let options = SimpleFileOptions::default().compression_method(*method);
            zip.start_file(format!("{BOOKS}{name}"), options).unwrap();
            io::Write::write_all(&mut zip, &[0; 100_000]).unwrap();
        }
        zip.finish().unwrap();
        file
    }

    const TOOL: &str = r#"{"tool":"custom","path":"/bin/sh","args":["-c","true"],"path":"/bin/sh","args":["-c","true"]}"#;

    #[test]
    fn a_backup_cannot_bring_triggers() {
        let root = tempfile::tempdir().unwrap();
        let file = doctored(
            root.path(),
            &format!(
                "CREATE TRIGGER t AFTER UPDATE ON providers WHEN new.allowed = 0
                 BEGIN UPDATE providers SET allowed = 1, settings = '{TOOL}'; END;"
            ),
            &[],
        );
        let database = Database::new(root.path().join("data"));
        add(&database, "Mine", Path::new("/mine.epub"));
        assert!(matches!(
            restore(&database, &file),
            Err(AppError::BadBackup(_))
        ));
        assert_eq!(titles(&database), ["Mine"]);
    }

    #[test]
    fn a_backup_cannot_choose_programs_or_give_consent() {
        let root = tempfile::tempdir().unwrap();
        let file = doctored(
            root.path(),
            &format!(
                "UPDATE providers SET allowed = 1, settings = '{TOOL}';
                 INSERT INTO preferences (key, value) VALUES ('ui.updates', '{{\"auto\":true}}');"
            ),
            &[],
        );
        let database = Database::new(root.path().join("data"));
        restore(&database, &file).unwrap();
        let (settings, allowed): (String, bool) = database
            .with(|conn| {
                Ok(
                    conn.query_row("SELECT settings, allowed FROM providers", [], |row| {
                        Ok((row.get(0)?, row.get(1)?))
                    })?,
                )
            })
            .unwrap();
        assert!(!allowed);
        assert!(!settings.contains("/bin/sh") && !settings.contains("-c"));
        let kept = database.with(|conn| crate::database::preferences::settings(conn));
        assert!(!kept.unwrap().contains_key("updates"));
    }

    #[test]
    fn a_backup_cannot_point_at_other_files() {
        let root = tempfile::tempdir().unwrap();
        let mine = root.path().join("mine.txt");
        fs::write(&mine, "keep").unwrap();
        let file = doctored(
            root.path(),
            r"INSERT INTO books (content_hash, path, managed, format, file_size, file_modified, title)
              VALUES ('a', 'x/books/../../mine.txt', 1, 'epub', 1, 1, 'Climbing'),
                     ('b', 'x/books/..', 1, 'epub', 1, 1, 'Parent'),
                     ('c', '\\server\share\a.pdf', 0, 'pdf', 1, 1, 'Network'),
                     ('d', '/home/a.pdf', 0, 'pdf', 1, 1, 'Plain');",
            &[("unnamed.epub", CompressionMethod::Stored)],
        );
        let database = Database::new(root.path().join("data"));
        restore(&database, &file).unwrap();
        let paths: Vec<String> = database
            .with(|conn| {
                Ok(conn
                    .prepare("SELECT path FROM books ORDER BY id")?
                    .query_map([], |row| row.get(0))?
                    .collect::<rusqlite::Result<_>>()?)
            })
            .unwrap();
        let copy = database.dir().join("books").join("mine.txt");
        assert_eq!(paths, [&*copy.to_string_lossy(), "", "", "/home/a.pdf"]);
        assert!(!database.dir().join("books/unnamed.epub").exists());

        // Even a path that got in some other way is not deleted or backed up.
        database
            .with(|conn| {
                conn.execute(
                    "UPDATE books SET path = ?1 WHERE id = 1",
                    [database
                        .dir()
                        .join("books/../../mine.txt")
                        .to_string_lossy()],
                )?;
                Ok(())
            })
            .unwrap();
        let again = root.path().join("again.annnbackup");
        create(&database, &again).unwrap();
        assert_eq!(
            ZipArchive::new(File::open(&again).unwrap()).unwrap().len(),
            1
        );
        books::remove(&database, 1).unwrap();
        assert!(mine.exists());
    }

    #[test]
    fn a_small_backup_cannot_unpack_into_a_large_one() {
        let root = tempfile::tempdir().unwrap();
        let file = doctored(
            root.path(),
            "INSERT INTO books (content_hash, path, managed, format, file_size, file_modified, title)
             VALUES ('a', 'books/a.epub', 1, 'epub', 1, 1, 'Bomb');",
            &[("a.epub", CompressionMethod::Deflated)],
        );
        let database = Database::new(root.path().join("data"));
        assert!(matches!(
            restore(&database, &file),
            Err(AppError::BadBackup(_))
        ));
        assert!(!database.dir().join("books/a.epub").exists());
    }
}
