fn main() {
    // Listing commands here makes Tauri deny any that a capability does not allow.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "get_preferences",
            "update_preferences",
            "get_app_info",
        ]),
    ))
    .expect("failed to run tauri-build");
}
