use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize, de::DeserializeOwned};

use crate::error::Result;

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preferences {
    pub theme: Theme,
    /// Whether the reader has been through the welcome screen.
    pub welcomed: bool,
    /// Keep ANNN's own copy of each imported book.
    pub copy_on_import: bool,
}

/// Only the fields that are present are written.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PreferencesPatch {
    pub theme: Option<Theme>,
    pub welcomed: Option<bool>,
    pub copy_on_import: Option<bool>,
}

pub fn load(conn: &Connection) -> Result<Preferences> {
    Ok(Preferences {
        theme: get(conn, "theme")?,
        welcomed: get(conn, "welcomed")?,
        copy_on_import: get(conn, "copyOnImport")?,
    })
}

pub fn update(conn: &mut Connection, patch: &PreferencesPatch) -> Result<Preferences> {
    let tx = conn.transaction()?;
    if let Some(theme) = &patch.theme {
        set(&tx, "theme", theme)?;
    }
    if let Some(welcomed) = &patch.welcomed {
        set(&tx, "welcomed", welcomed)?;
    }
    if let Some(copy) = &patch.copy_on_import {
        set(&tx, "copyOnImport", copy)?;
    }
    tx.commit()?;
    load(conn)
}

/// Settings that only the interface understands, such as text size. Rust stores
/// them without looking inside.
pub fn settings(conn: &Connection) -> Result<serde_json::Map<String, serde_json::Value>> {
    let mut statement =
        conn.prepare("SELECT substr(key, 4), value FROM preferences WHERE key GLOB 'ui.*'")?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    let mut settings = serde_json::Map::new();
    for row in rows {
        let (key, json) = row?;
        if let Ok(value) = serde_json::from_str(&json) {
            settings.insert(key, value);
        }
    }
    Ok(settings)
}

pub fn save_setting(conn: &Connection, key: &str, value: &serde_json::Value) -> Result<()> {
    set(conn, &format!("ui.{key}"), value)
}

/// A missing or unreadable value falls back to its default: one bad preference
/// should never keep someone from their books.
fn get<T: DeserializeOwned + Default>(conn: &Connection, key: &str) -> Result<T> {
    let value: Option<String> = conn
        .query_row(
            "SELECT value FROM preferences WHERE key = ?1",
            [key],
            |row| row.get(0),
        )
        .optional()?;
    Ok(value
        .and_then(|json| serde_json::from_str(&json).ok())
        .unwrap_or_default())
}

fn set<T: Serialize>(conn: &Connection, key: &str, value: &T) -> Result<()> {
    conn.execute(
        "INSERT INTO preferences (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET
             value = excluded.value,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')",
        params![key, serde_json::to_string(value)?],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::Database;

    #[test]
    fn preferences_survive_a_restart() {
        let dir = tempfile::tempdir().unwrap();
        let first_run = Database::new(dir.path().into());
        assert_eq!(first_run.with(|c| load(c)).unwrap(), Preferences::default());
        let patch = PreferencesPatch {
            theme: Some(Theme::Dark),
            welcomed: Some(true),
            ..Default::default()
        };
        first_run.with(|c| update(c, &patch)).unwrap();
        drop(first_run);

        let second_run = Database::new(dir.path().into());
        assert_eq!(
            second_run.with(|c| load(c)).unwrap(),
            Preferences {
                theme: Theme::Dark,
                welcomed: true,
                ..Default::default()
            }
        );
    }

    #[test]
    fn a_patch_leaves_other_preferences_alone() {
        let dir = tempfile::tempdir().unwrap();
        let database = Database::new(dir.path().into());
        let welcomed: PreferencesPatch = serde_json::from_str(r#"{"welcomed":true}"#).unwrap();
        let dark: PreferencesPatch = serde_json::from_str(r#"{"theme":"dark"}"#).unwrap();
        database.with(|c| update(c, &welcomed)).unwrap();
        let prefs = database.with(|c| update(c, &dark)).unwrap();
        assert!(prefs.welcomed);
        assert_eq!(prefs.theme, Theme::Dark);
    }

    #[test]
    fn an_unknown_stored_value_falls_back_to_the_default() {
        let dir = tempfile::tempdir().unwrap();
        let database = Database::new(dir.path().into());
        let prefs = database
            .with(|c| {
                set(c, "theme", &"sepia")?;
                load(c)
            })
            .unwrap();
        assert_eq!(prefs.theme, Theme::System);
    }

    #[test]
    fn interface_settings_round_trip_and_stay_apart_from_preferences() {
        let dir = tempfile::tempdir().unwrap();
        let database = Database::new(dir.path().into());
        let saved = database
            .with(|c| {
                save_setting(c, "theme", &serde_json::json!({ "size": 18 }))?;
                settings(c)
            })
            .unwrap();
        assert_eq!(saved["theme"]["size"], 18);
        assert_eq!(database.with(|c| load(c)).unwrap(), Preferences::default());
    }

    #[test]
    fn unknown_fields_are_rejected() {
        assert!(serde_json::from_str::<PreferencesPatch>(r#"{"apiKey":"x"}"#).is_err());
    }
}
