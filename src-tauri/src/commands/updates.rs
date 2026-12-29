//! New versions of ANNN, from its releases on GitHub. The interface asks for a check only
//! when the reader wants one. The updater verifies each download with the key in
//! `tauri.conf.json` before anything on the computer changes.

use std::{sync::Mutex, time::Duration};

use serde::Serialize;
use tauri::{AppHandle, State, ipc::Channel, utils::platform::bundle_type};
use tauri_plugin_updater::{Update, Updater, UpdaterExt};

use crate::error::{AppError, Result};

/// The version the last check found, so that what is installed is what the reader was shown.
#[derive(Default)]
pub struct Found(Mutex<Option<Update>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewVersion {
    version: String,
    notes: String,
}

/// Whether the updater has something whole to replace. For a bare program, such as a
/// developer's, it would replace the folder around it.
fn is_installed() -> bool {
    // Tauri calls every program on a Mac bundled.
    let in_app = || {
        std::env::current_exe().is_ok_and(|path| {
            path.parent()
                .is_some_and(|folder| folder.ends_with("Contents/MacOS"))
        })
    };
    bundle_type().is_some() && (!cfg!(target_os = "macos") || in_app())
}

fn updater(app: &AppHandle) -> Result<Updater> {
    let builder = app.updater_builder().configure_client(|client| {
        // Not a limit on the whole download, which can be slow and still arrive.
        client
            .connect_timeout(Duration::from_secs(15))
            .read_timeout(Duration::from_secs(30))
    });
    // Lets tests stand in for GitHub. Never in a release build.
    #[cfg(debug_assertions)]
    let builder = match (
        std::env::var("ANNN_E2E_UPDATE_URL"),
        std::env::var("ANNN_E2E_UPDATE_KEY"),
    ) {
        (Ok(url), Ok(key)) => builder
            .endpoints(vec![url.parse().expect("a web address")])?
            .pubkey(key),
        _ => builder,
    };
    Ok(builder.build()?)
}

#[tauri::command]
pub async fn find_update(app: AppHandle, found: State<'_, Found>) -> Result<Option<NewVersion>> {
    let update = updater(&app)?.check().await?;
    let shown = update.as_ref().map(|update| NewVersion {
        version: update.version.clone(),
        notes: update.body.clone().unwrap_or_default(),
    });
    *found.0.lock().unwrap() = update;
    Ok(shown)
}

/// Downloads and installs what `find_update` found, and starts the new version. Reports how
/// much has arrived, from 0 to 1.
#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    found: State<'_, Found>,
    on_progress: Channel<f64>,
) -> Result<()> {
    let update = found.0.lock().unwrap().clone();
    let update = update.ok_or(AppError::NotFound("update"))?;
    let mut arrived = 0;
    let bytes = update
        .download(
            |length, total| {
                arrived += length;
                if let Some(total) = total.filter(|total| *total > 0) {
                    // The window may be gone. The download goes on.
                    let _ = on_progress.send(arrived as f64 / total as f64);
                }
            },
            || {},
        )
        .await?;
    if !is_installed() {
        return Err(AppError::NotInstalled);
    }
    // On Windows this starts the installer and ends ANNN.
    tauri::async_runtime::spawn_blocking(move || update.install(bytes)).await??;
    app.restart()
}
