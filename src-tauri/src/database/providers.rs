use rusqlite::{Connection, OptionalExtension, Row, params};

use crate::{
    ai::provider::{Kind, Provider, Settings},
    error::{AppError, Result},
};

fn from_row(row: &Row) -> rusqlite::Result<Option<Provider>> {
    // A provider from a newer ANNN is left alone rather than misread.
    let kind = serde_json::from_value::<Kind>(row.get::<_, String>("kind")?.into());
    let settings: String = row.get("settings")?;
    Ok(kind.ok().map(|kind| Provider {
        id: row.get("id").unwrap_or_default(),
        kind,
        name: row.get("name").unwrap_or_default(),
        settings: serde_json::from_str(&settings).unwrap_or_default(),
        key_origin: row.get("key_origin").unwrap_or_default(),
        allowed: row.get("allowed").unwrap_or_default(),
    }))
}

pub fn list(conn: &Connection) -> Result<Vec<Provider>> {
    let rows = conn
        .prepare("SELECT * FROM providers ORDER BY id")?
        .query_map([], from_row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows.into_iter().flatten().collect())
}

pub fn get(conn: &Connection, id: i64) -> Result<Provider> {
    conn.query_row("SELECT * FROM providers WHERE id = ?1", [id], from_row)
        .optional()?
        .flatten()
        .ok_or(AppError::NotFound("provider"))
}

pub fn add(conn: &Connection, kind: Kind, name: &str, settings: &Settings) -> Result<Provider> {
    let kind = serde_json::to_value(kind)?;
    conn.execute(
        "INSERT INTO providers (kind, name, settings) VALUES (?1, trim(?2), ?3)",
        params![kind.as_str(), name, serde_json::to_string(settings)?],
    )?;
    get(conn, conn.last_insert_rowid())
}

/// Changing where text goes takes back the reader's agreement to send it.
pub fn update(conn: &Connection, id: i64, name: &str, settings: &Settings) -> Result<Provider> {
    let mut provider = get(conn, id)?;
    let before = provider.destination();
    let old = std::mem::replace(&mut provider.settings, settings.clone());
    if (&old.model, &old.base_url) != (&settings.model, &settings.base_url) {
        // Only known for the model it was learned about.
        provider.settings.remote_host.clear();
    }
    let allowed = provider.allowed && provider.destination() == before;
    conn.execute(
        "UPDATE providers SET name = trim(?2), settings = ?3, allowed = ?4 WHERE id = ?1",
        params![
            id,
            name,
            serde_json::to_string(&provider.settings)?,
            allowed
        ],
    )?;
    get(conn, id)
}

/// Remembers that a model on this computer turned out to run on another one.
pub fn set_remote_host(conn: &Connection, id: i64, host: &str) -> Result<()> {
    let mut provider = get(conn, id)?;
    provider.settings.remote_host = host.to_owned();
    conn.execute(
        "UPDATE providers SET settings = ?2, allowed = 0 WHERE id = ?1",
        params![id, serde_json::to_string(&provider.settings)?],
    )?;
    Ok(())
}

pub fn set_key_origin(conn: &Connection, id: i64, origin: &str) -> Result<()> {
    conn.execute(
        "UPDATE providers SET key_origin = ?2 WHERE id = ?1",
        params![id, origin],
    )?;
    Ok(())
}

pub fn allow(conn: &Connection, id: i64, allowed: bool) -> Result<()> {
    conn.execute(
        "UPDATE providers SET allowed = ?2 WHERE id = ?1",
        params![id, allowed],
    )?;
    Ok(())
}

/// Takes back what only this computer's reader can decide: where text may go, and which
/// programs run. Settings are written anew, so nothing unread can hide in them.
pub fn distrust(conn: &Connection) -> Result<()> {
    let all = conn
        .prepare("SELECT id, settings FROM providers")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<rusqlite::Result<Vec<(i64, String)>>>()?;
    for (id, settings) in all {
        let settings = Settings {
            path: String::new(),
            args: Vec::new(),
            ..serde_json::from_str(&settings).unwrap_or_default()
        };
        conn.execute(
            "UPDATE providers SET settings = ?2, allowed = 0 WHERE id = ?1",
            params![id, serde_json::to_string(&settings)?],
        )?;
    }
    Ok(())
}

pub fn remove(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM providers WHERE id = ?1", [id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::annotations::tests::library;

    #[test]
    fn consent_ends_when_the_destination_changes() {
        let conn = library();
        let mut settings = Settings {
            base_url: "https://one.example/v1".into(),
            model: "a".into(),
            ..Default::default()
        };
        let provider = add(&conn, Kind::Compatible, "Mine", &settings).unwrap();
        assert!(!provider.allowed);
        allow(&conn, provider.id, true).unwrap();

        settings.model = "b".into();
        assert!(
            update(&conn, provider.id, "Mine", &settings)
                .unwrap()
                .allowed
        );
        settings.base_url = "https://two.example/v1".into();
        assert!(
            !update(&conn, provider.id, "Mine", &settings)
                .unwrap()
                .allowed
        );
    }
}
