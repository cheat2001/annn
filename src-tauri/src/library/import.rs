use std::{
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use serde::Serialize;
use sha2::{Digest, Sha256};

use super::epub;
use crate::{
    database::{
        Database,
        books::{self, Format, NewBook},
        preferences,
    },
    error::{AppError, Result},
};

const MAX_FOLDER_DEPTH: usize = 8;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fingerprint {
    pub hash: String,
    pub size: i64,
    pub modified: i64,
}

pub fn modified(metadata: &fs::Metadata) -> i64 {
    metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |age| age.as_millis() as i64)
}

pub fn fingerprint(path: &Path) -> Result<Fingerprint> {
    let mut file = File::open(path)?;
    let metadata = file.metadata()?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; 1024 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(Fingerprint {
        hash: hasher
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect(),
        size: metadata.len() as i64,
        modified: modified(&metadata),
    })
}

/// Decides by content, because file extensions are often wrong.
fn detect(path: &Path) -> Result<Format> {
    let mut head = Vec::new();
    File::open(path)?.take(1024).read_to_end(&mut head)?;
    if head.windows(5).any(|bytes| bytes == b"%PDF-") {
        Ok(Format::Pdf)
    } else if head.starts_with(b"PK\x03\x04") {
        Ok(Format::Epub)
    } else {
        Err(AppError::UnsupportedFile)
    }
}

/// Whether a file still is something ANNN would add.
pub fn is_book(path: &Path) -> bool {
    path.is_file() && detect(path).is_ok()
}

/// Expands dropped folders into the books inside them. Files given directly are
/// kept whatever they are, so the reader hears why one was refused.
pub fn expand(paths: Vec<PathBuf>) -> Vec<PathBuf> {
    fn visit(folder: &Path, depth: usize, found: &mut Vec<PathBuf>) {
        let Ok(entries) = fs::read_dir(folder) else {
            return;
        };
        let mut entries: Vec<_> = entries.flatten().collect();
        entries.sort_by_key(fs::DirEntry::file_name);
        for entry in entries {
            let path = entry.path();
            let is_book = path.extension().is_some_and(|extension| {
                extension.eq_ignore_ascii_case("epub") || extension.eq_ignore_ascii_case("pdf")
            });
            match entry.file_type() {
                // Symbolic links are not followed, so a loop cannot trap us.
                Ok(kind) if kind.is_dir() && depth < MAX_FOLDER_DEPTH => {
                    visit(&path, depth + 1, found);
                }
                Ok(kind) if kind.is_file() && is_book => found.push(path),
                _ => {}
            }
        }
    }

    let mut found = Vec::new();
    for path in paths {
        if path.is_dir() {
            visit(&path, 0, &mut found);
        } else {
            found.push(path);
        }
    }
    found
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Added,
    /// The same contents were in the library already.
    AlreadyThere,
}

pub fn import(database: &Database, path: &Path) -> Result<(i64, Outcome)> {
    let format = detect(path)?;
    let print = fingerprint(path)?;

    if let Some(id) = database.with(|conn| books::reconnect(conn, &print, path))? {
        return Ok((id, Outcome::AlreadyThere));
    }

    let details = match format {
        Format::Epub => epub::read(path)?,
        Format::Pdf => epub::Details::default(),
    };
    let copy = database
        .with(|conn| preferences::load(conn))?
        .copy_on_import;
    let stored = if copy {
        copy_into(&database.dir().join("books"), path, &print, format)?
    } else {
        path.to_owned()
    };
    let title = details.title.unwrap_or_else(|| {
        path.file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .replace('_', " ")
    });
    let id = database.with(|conn| {
        books::insert(
            conn,
            &NewBook {
                print,
                path: stored.to_string_lossy().into_owned(),
                managed: copy,
                format,
                title,
                author: details.author,
                publisher: details.publisher,
                published: details.published,
                description: details.description,
                language: details.language,
                cover: details.cover,
            },
        )
    })?;
    Ok((id, Outcome::Added))
}

fn copy_into(folder: &Path, path: &Path, print: &Fingerprint, format: Format) -> Result<PathBuf> {
    fs::create_dir_all(folder)?;
    let target = folder.join(format!("{}.{}", print.hash, format.extension()));
    // Copy beside the target first, so a full disk never leaves half a book behind.
    let partial = target.with_extension("partial");
    let copied = fs::copy(path, &partial).and_then(|_| fs::rename(&partial, &target));
    if let Err(error) = copied {
        let _ = fs::remove_file(&partial);
        return Err(error.into());
    }
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        database::preferences::PreferencesPatch, library::epub::tests::write_epub as write,
    };

    struct Setup {
        dir: tempfile::TempDir,
        database: Database,
    }

    fn setup() -> Setup {
        let dir = tempfile::tempdir().unwrap();
        let database = Database::new(dir.path().join("data"));
        Setup { dir, database }
    }

    #[test]
    fn importing_twice_keeps_one_book_and_follows_a_moved_file() {
        let Setup { dir, database } = setup();
        let first = dir.path().join("first.epub");
        write(&first, "Moved", &[]);
        let (id, outcome) = import(&database, &first).unwrap();
        assert_eq!(outcome, Outcome::Added);

        let second = dir.path().join("second.epub");
        fs::rename(&first, &second).unwrap();
        assert!(database.with(|c| books::get(c, id)).unwrap().missing);

        assert_eq!(
            import(&database, &second).unwrap(),
            (id, Outcome::AlreadyThere)
        );
        let book = database.with(|c| books::get(c, id)).unwrap();
        assert!(!book.missing);
        assert_eq!(book.title, "Moved");
        assert_eq!(database.with(|c| books::list(c)).unwrap().len(), 1);
    }

    #[test]
    fn refuses_other_files_and_damaged_books() {
        let Setup { dir, database } = setup();
        let note = dir.path().join("note.epub");
        fs::write(&note, "just text").unwrap();
        assert!(matches!(
            import(&database, &note),
            Err(AppError::UnsupportedFile)
        ));
        let broken = dir.path().join("broken.epub");
        fs::write(&broken, b"PK\x03\x04 and then nothing useful").unwrap();
        assert!(matches!(
            import(&database, &broken),
            Err(AppError::DamagedFile(_))
        ));
        assert!(database.with(|c| books::list(c)).unwrap().is_empty());
    }

    #[test]
    fn removing_a_book_deletes_only_a_copy_annn_made() {
        let Setup { dir, database } = setup();
        let own = dir.path().join("own.epub");
        write(&own, "Own", &[]);
        let (id, _) = import(&database, &own).unwrap();
        books::remove(&database, id).unwrap();
        assert!(own.exists());

        let patch = PreferencesPatch {
            copy_on_import: Some(true),
            ..Default::default()
        };
        database.with(|c| preferences::update(c, &patch)).unwrap();
        let (id, _) = import(&database, &own).unwrap();
        let copy = PathBuf::from(database.with(|c| books::get(c, id)).unwrap().path);
        assert!(copy.starts_with(dir.path().join("data")) && copy.exists());
        books::remove(&database, id).unwrap();
        assert!(!copy.exists());
        assert!(own.exists());
    }

    #[test]
    fn folders_are_searched_for_books() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("inner")).unwrap();
        for name in ["b.pdf", "a.EPUB", "notes.txt", "inner/c.epub"] {
            fs::write(dir.path().join(name), "").unwrap();
        }
        let found = expand(vec![dir.path().into()]);
        let names: Vec<_> = found
            .iter()
            .map(|p| p.file_name().unwrap().to_str().unwrap())
            .collect();
        assert_eq!(names, ["a.EPUB", "b.pdf", "c.epub"]);
    }
}
