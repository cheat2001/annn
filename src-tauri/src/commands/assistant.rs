use std::path::Path;

use serde::Deserialize;
use tauri::{AppHandle, State, ipc::Channel};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

use crate::{
    ai::{
        self, Ending, Request, Running,
        keys::Keys,
        provider::{Kind, Provider, ProviderInfo, Settings},
    },
    cli::{self, Found},
    commands::{library::test_choice, picked},
    database::{
        Database,
        conversations::{self, Conversation},
        providers,
    },
    error::{AppError, Result},
};

type Db<'a> = State<'a, Database>;

#[derive(Debug, Deserialize)]
pub struct ProviderInput {
    kind: Kind,
    name: String,
    settings: Settings,
}

#[tauri::command(async)]
pub fn list_providers(database: Db<'_>) -> Result<Vec<ProviderInfo>> {
    let all = database.with(|conn| providers::list(conn))?;
    Ok(all.into_iter().map(Provider::info).collect())
}

#[tauri::command(async)]
pub fn choose_program(app: AppHandle, picked: State<'_, picked::Programs>) -> Option<String> {
    let path = match test_choice() {
        Some(paths) => paths.into_iter().next()?,
        None => app.dialog().file().blocking_pick_file()?.into_path().ok()?,
    };
    picked.0.add(std::slice::from_ref(&path));
    path.into_os_string().into_string().ok()
}

/// Asks in a window of the system's own, which nothing running in ANNN's can answer.
/// The words are here because the interface must not be able to change them.
fn agrees_to_run(app: &AppHandle, settings: &Settings) -> bool {
    if cfg!(feature = "e2e") {
        return true;
    }
    let command: Vec<_> = std::iter::once(&settings.path)
        .chain(&settings.args)
        .map(|part| format!("{part:?}"))
        .collect();
    app.dialog()
        .message(format!(
            "When you ask a question, ANNN will run:\n\n{}",
            command.join(" ")
        ))
        .title("Let ANNN run this program?")
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Allow".into(),
            "Cancel".into(),
        ))
        .blocking_show()
}

/// The tools ANNN knows that are installed here.
#[tauri::command]
pub async fn find_tools() -> Vec<Found> {
    let [a, b, c, d] = cli::KNOWN.map(|tool| cli::find(tool, ""));
    let (a, b, c, d) = tokio::join!(a, b, c, d);
    [a, b, c, d].into_iter().flatten().collect()
}

/// Finds a saved tool's program again. It is not asked anything.
#[tauri::command]
pub async fn check_tool(database: Db<'_>, id: i64) -> Result<Found> {
    let Settings { tool, path, .. } = database.with(|conn| providers::get(conn, id))?.settings;
    let tool = tool.ok_or(AppError::NotFound("tool"))?;
    cli::find(tool, &path).await
}

/// Adds a provider, or changes the one with this id. A key travels only in this
/// direction; an empty one removes the stored key.
#[tauri::command(async)]
pub fn save_provider(
    app: AppHandle,
    database: Db<'_>,
    keys: State<'_, Keys>,
    picked: State<'_, picked::Programs>,
    id: Option<i64>,
    provider: ProviderInput,
    key: Option<String>,
) -> Result<ProviderInfo> {
    let ProviderInput {
        kind,
        name,
        settings,
    } = provider;
    let old = id
        .map(|id| database.with(|conn| providers::get(conn, id)))
        .transpose()?;
    let path = &settings.path;
    let known = old.as_ref().map(|old| &old.settings);
    if !path.is_empty() {
        if known.is_none_or(|old| old.path != *path) && !picked.0.has(Path::new(path)) {
            return Err(AppError::ai("toolMissing", path));
        }
        let same = known.is_some_and(|old| {
            (old.tool, &old.path, &old.args) == (settings.tool, path, &settings.args)
        });
        if !same && !agrees_to_run(&app, &settings) {
            return Err(AppError::ai("toolNotAllowed", path));
        }
    }
    let saved = database.with(|conn| match id {
        Some(id) => providers::update(conn, id, &name, &settings),
        None => providers::add(conn, kind, &name, &settings),
    })?;
    // Reported only now, so that a mistyped address is kept for correcting.
    saved.base_url()?;

    let moved = old
        .as_ref()
        .is_some_and(|old| !old.key_origin.is_empty() && !saved.has_key());
    if let Some(old) = old.filter(|_| key.is_some() || moved) {
        keys.remove(&old)?;
        database.with(|conn| providers::set_key_origin(conn, saved.id, ""))?;
    }
    if let Some(key) = key.as_deref().map(str::trim).filter(|key| !key.is_empty()) {
        let origin = keys.save(&saved, key)?;
        database.with(|conn| providers::set_key_origin(conn, saved.id, &origin))?;
    }
    Ok(database.with(|conn| providers::get(conn, saved.id))?.info())
}

#[tauri::command(async)]
pub fn remove_provider(database: Db<'_>, keys: State<'_, Keys>, id: i64) -> Result<()> {
    let provider = database.with(|conn| providers::get(conn, id))?;
    keys.remove(&provider)?;
    database.with(|conn| providers::remove(conn, id))
}

/// Records whether the reader agrees to send text from their books to a provider.
#[tauri::command(async)]
pub fn allow_provider(database: Db<'_>, id: i64, allowed: bool) -> Result<()> {
    database.with(|conn| providers::allow(conn, id, allowed))
}

#[tauri::command]
pub async fn list_models(database: Db<'_>, keys: State<'_, Keys>, id: i64) -> Result<Vec<String>> {
    let provider = database.with(|conn| providers::get(conn, id))?;
    let key = keys.read(&provider)?;
    ai::models(&provider, key.as_deref()).await
}

/// Asks about a book. The answer arrives in pieces through `on_text`, and `None` after the
/// last one: the result of a command can overtake what was sent through a channel.
#[tauri::command]
pub async fn ask_assistant(
    database: Db<'_>,
    keys: State<'_, Keys>,
    running: State<'_, Running>,
    provider: i64,
    question: u32,
    request: Request,
    on_text: Channel<Option<String>>,
) -> Result<Ending> {
    let provider = database.with(|conn| providers::get(conn, provider))?;
    provider.check_allowed()?;
    let key = keys.read(&provider)?;
    let send = |text: &str| {
        // The window may be gone; then nobody is waiting for the text.
        let _ = on_text.send(Some(text.to_owned()));
    };
    let work = ai::ask(&provider, key.as_deref(), &request, &send);
    let result = running.run(question, work).await;
    let _ = on_text.send(None);
    if let Err(AppError::NotAllowed(host)) = &result {
        database.with(|conn| providers::set_remote_host(conn, provider.id, host))?;
    }
    result
}

#[tauri::command]
pub fn stop_answer(running: State<'_, Running>, question: u32) {
    running.stop(question);
}

#[tauri::command(async)]
pub fn list_conversations(database: Db<'_>, book_id: i64) -> Result<Vec<Conversation>> {
    database.with(|conn| conversations::list(conn, book_id))
}

#[tauri::command(async)]
pub fn save_conversation(
    database: Db<'_>,
    id: Option<i64>,
    book_id: i64,
    title: String,
    turns: serde_json::Value,
) -> Result<i64> {
    database.with(|conn| conversations::save(conn, id, book_id, &title, &turns))
}

#[tauri::command(async)]
pub fn remove_conversation(database: Db<'_>, id: i64) -> Result<()> {
    database.with(|conn| conversations::remove(conn, id))
}

#[tauri::command(async)]
pub fn clear_conversations(database: Db<'_>) -> Result<()> {
    database.with(|conn| conversations::clear(conn))
}
