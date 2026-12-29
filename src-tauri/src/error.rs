use serde::{Serialize, Serializer, ser::SerializeStruct};

/// Every error that can reach the interface. `kind` is a stable identifier the
/// interface translates; `message` is technical detail for bug reports.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Database(#[from] rusqlite::Error),
    #[error("{0}")]
    Json(#[from] serde_json::Error),
    #[error("database is version {found}, but this ANNN only understands up to {supported}")]
    DatabaseTooNew { found: usize, supported: usize },
    #[error("{0}")]
    Window(#[from] tauri::Error),
}

impl AppError {
    fn kind(&self) -> &'static str {
        match self {
            Self::Io(_) => "io",
            Self::Database(_) | Self::Json(_) => "database",
            Self::DatabaseTooNew { .. } => "databaseTooNew",
            Self::Window(_) => "window",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        let mut state = serializer.serialize_struct("AppError", 2)?;
        state.serialize_field("kind", self.kind())?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

pub type Result<T> = std::result::Result<T, AppError>;
