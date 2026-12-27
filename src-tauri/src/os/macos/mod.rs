pub mod audio;
pub mod display;
pub mod nowplaying;
pub mod page;
pub mod player;
pub mod sample;
pub mod watch;

pub const NAME: &str = "darwin";

/// A Mac app is dragged to the Trash: there is no uninstaller, so the App tab shows no Uninstall.
pub fn uninstaller() -> Option<std::path::PathBuf> {
    None
}
