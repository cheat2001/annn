mod ai;
mod cli;
mod commands;
mod database;
mod dictionary;
mod error;
mod library;
mod protocol;

use std::path::PathBuf;

use tauri::{App, DragDropEvent, Manager, Theme as WindowTheme, WindowEvent};

use commands::picked;
use dictionary::Dictionary;

use database::{Database, preferences::Theme};

/// Where ANNN keeps its database. Debug builds can redirect it with
/// `ANNN_DATA_DIR`, so tests never touch a reader's real library.
fn data_dir(app: &App) -> tauri::Result<PathBuf> {
    #[cfg(debug_assertions)]
    if let Some(dir) = std::env::var_os("ANNN_DATA_DIR") {
        return Ok(PathBuf::from(dir));
    }
    app.path().app_data_dir()
}

fn window_theme(theme: Theme) -> Option<WindowTheme> {
    match theme {
        Theme::System => None,
        Theme::Light => Some(WindowTheme::Light),
        Theme::Dark => Some(WindowTheme::Dark),
    }
}

/// WebKit stops drawing a window that is covered or behind a locked screen. Tests go on.
#[cfg(all(feature = "e2e", target_os = "macos"))]
fn draw_while_covered(app: &App) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    window.with_webview(|webview| {
        let view = webview.inner().cast::<objc2::runtime::AnyObject>();
        // SAFETY: Tauri passes its own live WKWebView, on the main thread, and WebKit's
        // own tests use this method.
        unsafe {
            let _: () = objc2::msg_send![view, _setWindowOcclusionDetectionEnabled: false];
        }
    })
}

pub fn run() {
    let builder = tauri::Builder::default();

    #[cfg(feature = "e2e")]
    let builder = builder.plugin(tauri_plugin_wdio_webdriver::init());

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .register_asynchronous_uri_scheme_protocol(protocol::SCHEME, protocol::handle)
        .setup(|app| {
            #[cfg(all(feature = "e2e", target_os = "macos"))]
            draw_while_covered(app)?;

            // A database that fails to open must not stop the window from
            // appearing: the interface explains the problem and offers a retry.
            let database = Database::new(data_dir(app)?);
            if let Ok(prefs) = database.with(|conn| database::preferences::load(conn))
                && let Some(window) = app.get_webview_window("main")
            {
                // Set before first paint, so a dark reader never sees a white flash.
                window.set_theme(window_theme(prefs.theme))?;
            }
            app.manage(ai::keys::Keys::new(database.dir()));
            app.manage(ai::Running::default());
            app.manage(picked::Books::default());
            app.manage(picked::Programs::default());
            app.manage(commands::updates::Found::default());
            app.manage(database);
            let dictionary = app.path().resource_dir()?.join("dictionary.db");
            app.manage(Dictionary::new(dictionary));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                window.state::<picked::Books>().0.add(paths);
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::annotations::list_annotations,
            commands::annotations::add_annotation,
            commands::annotations::update_annotation,
            commands::annotations::settle_annotation,
            commands::annotations::remove_annotation,
            commands::app::get_preferences,
            commands::app::update_preferences,
            commands::app::get_app_info,
            commands::app::get_settings,
            commands::app::save_setting,
            commands::assistant::list_providers,
            commands::assistant::choose_program,
            commands::assistant::find_tools,
            commands::assistant::check_tool,
            commands::assistant::save_provider,
            commands::assistant::remove_provider,
            commands::assistant::allow_provider,
            commands::assistant::list_models,
            commands::assistant::ask_assistant,
            commands::assistant::stop_answer,
            commands::assistant::list_conversations,
            commands::assistant::save_conversation,
            commands::assistant::remove_conversation,
            commands::assistant::clear_conversations,
            commands::data::export_notes,
            commands::data::import_notes,
            commands::data::create_backup,
            commands::data::restore_backup,
            commands::data::check_data,
            commands::library::choose_books,
            commands::library::import_books,
            commands::library::list_books,
            commands::library::open_book,
            commands::library::save_position,
            commands::library::update_book,
            commands::library::remove_book,
            commands::library::locate_book,
            commands::library::choose_cover,
            commands::library::save_pdf_details,
            commands::library::list_collections,
            commands::library::create_collection,
            commands::library::rename_collection,
            commands::library::remove_collection,
            commands::library::set_collection_member,
            commands::reading::start_session,
            commands::reading::extend_session,
            commands::reading::list_sessions,
            commands::reading::clear_sessions,
            commands::reading::open_link,
            commands::updates::find_update,
            commands::updates::install_update,
            commands::words::look_up,
            commands::words::list_words,
            commands::words::find_word,
            commands::words::add_word,
            commands::words::update_word,
            commands::words::remove_word,
        ])
        .run(tauri::generate_context!())
        .expect("ANNN could not start its window");
}
