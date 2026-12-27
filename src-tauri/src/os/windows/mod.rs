pub mod audio;
pub mod display;
pub mod nowplaying;
pub mod page;
/// the page has a web address here, so YouTube's player sits right in it
pub mod player {
    pub fn info() -> serde_json::Value {
        serde_json::Value::Null
    }
    pub fn is_page(_url: &tauri::Url) -> bool {
        false
    }
}

pub const NAME: &str = "win32";

/// Windows' own uninstaller, which the installer put beside the program. A test run names a stand-in instead
pub fn uninstaller() -> Option<std::path::PathBuf> {
    let p = match std::env::var_os("HIBIQ_DATA_DIR") {
        Some(_) => std::path::PathBuf::from(crate::test_var("HIBIQ_TEST_UNINSTALLER")?),
        None => std::env::current_exe().ok()?.parent()?.join("uninstall.exe"),
    };
    p.is_file().then_some(p)
}
