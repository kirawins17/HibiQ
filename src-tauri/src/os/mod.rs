//! What differs between the systems HibiQ runs on. Each folder exports the same names; everything outside this module
//! uses `os::...` and never asks which system it is on.
//!
//! - `nowplaying::run(only, commands, emit)`: what the system's players play, as JSON lines, and commands to them
//! - `audio`: listening to the computer (beat, cast, other apps) and muting it during a cast
//! - `display`: keep awake, built-in screen, rotation, mouse button, battery
//! - `page`: what the web view needs beyond Tauri: crash recovery and rest while minimised
//! - `player`: the small page YouTube's player lives in where the app's own page has no web address (a Mac)
//! - `uninstaller`: the program that takes HibiQ off this computer, where there is one
//! - `NAME`: how the page knows the system (Node's names, as Electron gave them)
#[cfg(windows)]
#[path = "windows/mod.rs"]
mod imp;
#[cfg(target_os = "macos")]
#[path = "macos/mod.rs"]
mod imp;
#[cfg(not(any(windows, target_os = "macos")))]
compile_error!("HibiQ runs on Windows and macOS");

pub use imp::*;

// the Mac's now-playing rules are plain data work: tested on every system
#[cfg(all(test, windows))]
#[path = "macos/sample.rs"]
mod mac_sample;
#[cfg(all(test, windows))]
#[path = "macos/player.rs"]
#[allow(dead_code)]
mod mac_player;
