pub mod annotations;
pub mod backup;
pub mod books;
pub mod collections;
pub mod conversations;
mod migrations;
pub mod notes_file;
pub mod preferences;
pub mod providers;
pub mod sessions;
pub mod words;

use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
    time::Duration,
};

use rusqlite::Connection;

use crate::error::Result;

const FILE_NAME: &str = "annn.db";

/// The single owner of ANNN's SQLite connection.
pub struct Database {
    dir: PathBuf,
    conn: Mutex<Option<Connection>>,
}

impl Database {
    pub fn new(dir: PathBuf) -> Self {
        Self {
            dir,
            conn: Mutex::new(None),
        }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// Runs `work` with the connection, opening it first if needed. A failed open
    /// is not remembered, so retrying after fixing the cause simply works.
    pub fn with<T>(&self, work: impl FnOnce(&mut Connection) -> Result<T>) -> Result<T> {
        // SQLite rolls back an open transaction on drop, so a poisoned lock is safe to reuse.
        let mut guard = self.conn.lock().unwrap_or_else(PoisonError::into_inner);
        let conn = match &mut *guard {
            Some(conn) => conn,
            empty => empty.insert(open(&self.dir)?),
        };
        work(conn)
    }

    /// Closes the database while `work` changes its file. It opens again when next used.
    pub fn while_closed<T>(&self, work: impl FnOnce(&Path) -> Result<T>) -> Result<T> {
        let mut guard = self.conn.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(conn) = guard.take() {
            // Fold the write-ahead log in, so the file alone is the whole database.
            conn.pragma_update(None, "journal_mode", "DELETE")?;
        }
        work(&self.dir.join(FILE_NAME))
    }
}

fn open(dir: &Path) -> Result<Connection> {
    fs::create_dir_all(dir)?;
    let mut conn = Connection::open(dir.join(FILE_NAME))?;
    conn.busy_timeout(Duration::from_secs(5))?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "foreign_keys", true)?;
    migrations::run(&mut conn)?;
    Ok(conn)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recovers_once_the_cause_of_a_failed_open_is_fixed() {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path().join("data");
        fs::write(&dir, "a file where the folder should be").unwrap();

        let database = Database::new(dir.clone());
        assert!(database.with(|_| Ok(())).is_err());

        fs::remove_file(&dir).unwrap();
        assert!(database.with(|_| Ok(())).is_ok());
    }

    #[test]
    fn a_corrupt_database_is_reported_and_left_untouched() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join(FILE_NAME);
        let garbage = "not a database ".repeat(500);
        fs::write(&file, &garbage).unwrap();

        assert!(Database::new(dir.path().into()).with(|_| Ok(())).is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), garbage);
    }
}
