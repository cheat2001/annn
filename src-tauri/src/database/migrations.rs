use rusqlite::Connection;

use crate::error::{AppError, Result};

/// Applied in order. The database's `user_version` is the number already applied.
/// Never edit or reorder a released migration; append a new one.
const MIGRATIONS: &[&str] = &[
    include_str!("../../migrations/001_preferences.sql"),
    include_str!("../../migrations/002_library.sql"),
    include_str!("../../migrations/003_reading_sessions.sql"),
    include_str!("../../migrations/004_annotations.sql"),
    include_str!("../../migrations/005_words.sql"),
    include_str!("../../migrations/006_assistant.sql"),
];

pub fn run(conn: &mut Connection) -> Result<()> {
    apply(conn, MIGRATIONS)
}

fn version(conn: &Connection) -> Result<usize> {
    let version: u32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    Ok(version as usize)
}

fn apply(conn: &mut Connection, migrations: &[&str]) -> Result<()> {
    let applied = version(conn)?;
    let pending = migrations.get(applied..).ok_or(AppError::DatabaseTooNew {
        found: applied,
        supported: migrations.len(),
    })?;

    for (offset, sql) in pending.iter().enumerate() {
        // The schema change and its version number commit together or not at all.
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", (applied + offset + 1) as i64)?;
        tx.commit()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_a_new_database_and_is_idempotent() {
        let mut conn = Connection::open_in_memory().unwrap();
        run(&mut conn).unwrap();
        run(&mut conn).unwrap();
        assert_eq!(version(&conn).unwrap(), MIGRATIONS.len());
    }

    #[test]
    fn a_failed_migration_leaves_the_previous_version_intact() {
        let mut conn = Connection::open_in_memory().unwrap();
        let migrations = ["CREATE TABLE a (x);", "CREATE TABLE b (x); NOT SQL;"];
        assert!(apply(&mut conn, &migrations).is_err());
        assert_eq!(version(&conn).unwrap(), 1);
        assert!(conn.prepare("SELECT * FROM a").is_ok());
        assert!(conn.prepare("SELECT * FROM b").is_err());
    }

    #[test]
    fn refuses_a_database_from_a_newer_version() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "user_version", 999).unwrap();
        assert!(matches!(
            run(&mut conn),
            Err(AppError::DatabaseTooNew { found: 999, .. })
        ));
    }
}
