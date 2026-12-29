fn main() {
    // Listing commands here makes Tauri deny any that a capability does not allow.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "get_preferences",
            "update_preferences",
            "get_app_info",
            "get_settings",
            "save_setting",
            "choose_books",
            "import_books",
            "list_books",
            "open_book",
            "save_position",
            "update_book",
            "remove_book",
            "locate_book",
            "choose_cover",
            "save_pdf_details",
            "list_collections",
            "create_collection",
            "rename_collection",
            "remove_collection",
            "set_collection_member",
            "start_session",
            "extend_session",
            "open_link",
        ]),
    ))
    .expect("failed to run tauri-build");
}
