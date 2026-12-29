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
}

/// Only the fields that are present are written.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PreferencesPatch {
    pub theme: Option<Theme>,
    pub welcomed: Option<bool>,
}

pub fn load(conn: &Connection) -> Result<Preferences> {
    Ok(Preferences {
        theme: get(conn, "theme")?,
        welcomed: get(conn, "welcomed")?,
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
    tx.commit()?;
    load(conn)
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
        };
        first_run.with(|c| update(c, &patch)).unwrap();
        drop(first_run);

        let second_run = Database::new(dir.path().into());
        assert_eq!(
            second_run.with(|c| load(c)).unwrap(),
            Preferences {
                theme: Theme::Dark,
                welcomed: true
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
    fn unknown_fields_are_rejected() {
        assert!(serde_json::from_str::<PreferencesPatch>(r#"{"apiKey":"x"}"#).is_err());
    }
}
