//! The web view on a Mac needs less help: WebKit stops drawing a page nobody can see by itself, and brings a page
//! back after its process ends (wry reloads it).
use tauri::WebviewWindow;

pub fn attach(_w: &WebviewWindow) {}

pub fn show_page(_w: &WebviewWindow, _on: bool) {}

/// WebKit sweeps by itself and offers no way to ask for it.
pub fn tidy(_w: &WebviewWindow) {}

/// macOS keeps the size of WebKit's cache in hand by itself, so the page gets no button for it here (shim.js).
pub fn clear_cache(_w: &WebviewWindow) -> bool {
    false
}

pub fn cache_size(_app: &tauri::AppHandle) -> u64 {
    0
}

pub fn keep_cache_small(_app: tauri::AppHandle) {}
