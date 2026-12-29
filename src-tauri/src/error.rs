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
    #[error("no {0} with that id")]
    NotFound(&'static str),
    #[error("not an EPUB or PDF file")]
    UnsupportedFile,
    #[error("{0}")]
    DamagedFile(String),
    #[error("the book is encrypted")]
    ProtectedFile,
    #[error("the chosen file has different contents")]
    DifferentFile,
    #[error("{0}")]
    BadImage(#[from] image::ImageError),
    #[error("only web and mail links can be opened")]
    BlockedLink,
    #[error("{0}")]
    BadBackup(String),
    #[error("{0}")]
    BadNotesFile(String),
    #[error("that name is already used")]
    NameTaken,
    #[error("the reader has not agreed to send text to {0}")]
    NotAllowed(String),
    #[error("the credential store is not available: {0}")]
    KeyStore(#[from] keyring::Error),
    #[error("{0}")]
    Update(#[from] tauri_plugin_updater::Error),
    #[error("this copy of ANNN was not installed by an installer")]
    NotInstalled,
    /// Something an AI provider or tool reported. `kind` is one the interface explains.
    #[error("{message}")]
    Ai { kind: &'static str, message: String },
}

impl AppError {
    pub fn ai(kind: &'static str, message: impl ToString) -> Self {
        Self::Ai {
            kind,
            message: message.to_string(),
        }
    }

    fn kind(&self) -> &'static str {
        match self {
            Self::Io(error) if error.kind() == std::io::ErrorKind::NotFound => "fileMissing",
            Self::Io(_) => "io",
            Self::Database(_) | Self::Json(_) => "database",
            Self::DatabaseTooNew { .. } => "databaseTooNew",
            Self::Window(_) => "window",
            Self::NotFound(_) => "notFound",
            Self::UnsupportedFile => "unsupportedFile",
            Self::DamagedFile(_) => "damagedFile",
            Self::ProtectedFile => "protectedFile",
            Self::DifferentFile => "differentFile",
            Self::BadImage(_) => "badImage",
            Self::BlockedLink => "blockedLink",
            Self::BadBackup(_) => "badBackup",
            Self::BadNotesFile(_) => "badNotesFile",
            Self::NameTaken => "nameTaken",
            Self::NotAllowed(_) => "aiNotAllowed",
            Self::KeyStore(_) => "keyStore",
            Self::Update(error) => update_kind(error),
            Self::NotInstalled => "updateNotPossible",
            Self::Ai { kind, .. } => kind,
        }
    }
}

fn update_kind(error: &tauri_plugin_updater::Error) -> &'static str {
    use tauri_plugin_updater::Error;
    match error {
        Error::Reqwest(_) | Error::Network(_) | Error::ReleaseNotFound => "updateOffline",
        Error::Minisign(_)
        | Error::Base64(_)
        | Error::SignatureUtf8(_)
        | Error::SignedVersionMismatch { .. }
        | Error::MissingSignedVersion => "updateRefused",
        Error::TargetNotFound(_) | Error::TargetsNotFound(_) => "updateNotPossible",
        _ => "updateFailed",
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
