const COMMANDS: &[&str] = &[
    "np_subscribe", "np_unsubscribe", "np_cmd", "win_mini", "win_mini_pin", "win_expand", "win_ctl", "web_cache", "uninstall", "ytm_search", "ytm_radio", "ytm_list", "deezer", "yt_link",
    "yt_refresh", "shell_styles", "log_line", "log_tail", "display_info", "shell_prefs", "shell_set_prefs", "file_save", "file_open",
    "shell_events", "audio_start", "audio_stop", "window_ready", "pack_get", "pack_drop", "pack_state", "migration_done", "test_tray",
    "cast_find", "cast_file", "cast_start", "cast_live", "cast_pc_mute", "cast_cmd", "folder_pick", "folder_list", "folder_read", "folder_forget", "battery",
];

fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS))).expect("tauri build");
}
