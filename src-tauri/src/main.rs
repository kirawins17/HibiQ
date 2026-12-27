// HibiQ desktop shell (Tauri). The page is the same web app; this process adds what a browser
// can't: the Windows media bridge, system audio loopback for the beat, a tray, the mini glass
// capsule, keep-awake, launch at startup, global shortcuts and one window per display.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bridge;
mod cast;
mod log;
mod migrate;
mod os;
mod packs;
mod prefs;
mod snap;
mod web;

use os::{audio, display, page};
use serde_json::{json, Value};
use snap::Rect;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::image::Image;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, Monitor, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_opener::OpenerExt;

// the size limit holds for compiled code only; pictures and pages can pass it, so page::keep_cache_small watches the total
const BROWSER_ARGS: &str = "--disk-cache-size=52428800 --autoplay-policy=no-user-gesture-required --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";
const SHIM: &str = include_str!("shim.js");

struct Styles {
    list: Vec<(String, String)>,
    current: String,
}

struct Shell {
    data_dir: PathBuf,
    webview_dir: Option<PathBuf>,
    prefs_file: PathBuf,
    prefs: Mutex<prefs::Prefs>,
    styles: Mutex<Styles>,
    events: Mutex<HashMap<String, Channel<Value>>>,
    bridge: bridge::Bridge,
    hotkey_ok: Mutex<HashMap<&'static str, bool>>,
    quitting: AtomicBool,
    /// the listener is uninstalling: the uninstaller starts as this process ends
    leaving: AtomicBool,
    /// the main window is being replaced, not closed
    reopening: AtomicBool,
    /// beat captures by id, with the label of the window that owns each
    audio: Mutex<HashMap<u32, (String, audio::Capture)>>,
    audio_id: AtomicU32,
    migration: Mutex<Option<String>>,
    logged: AtomicU32,
    tray: Mutex<Option<TrayIcon>>,
    move_gen: AtomicU64,
    display_sig: Mutex<String>,
    cast: Mutex<Cast>,
    /// windows whose page is resting while minimized
    resting: Mutex<std::collections::HashSet<String>>,
}

/// what Cast knows: the speakers last found, the file waiting to be sent, and the line to the one playing
#[derive(Default)]
struct Cast {
    found: Vec<cast::Device>,
    file: Option<Arc<Vec<u8>>>,
    line: Option<std::sync::mpsc::Sender<cast::Cmd>>,
    /// the PC was muted for a live cast: how it was before, put back when the cast ends
    unmute: Option<audio::PcMute>,
    /// counts casts, so an older one ending does not undo a newer one's mute
    gen: u64,
}

/// remembers how the PC was before a cast muted it, so a crash can't leave it muted for good
const MUTE_MARKER: &str = "pc-mute.json";

/// writes the marker; false (and a log line) when it could not be saved
fn write_mute_marker(dir: &std::path::Path, m: &audio::PcMute) -> bool {
    let text = match serde_json::to_string(m) {
        Ok(t) => t,
        Err(e) => {
            log::log("warn", &format!("mute marker not made: {e}"));
            return false;
        }
    };
    match std::fs::write(dir.join(MUTE_MARKER), text) {
        Ok(()) => true,
        Err(e) => {
            log::log("warn", &format!("mute marker not written, PC left unmuted: {e}"));
            false
        }
    }
}

/// mutes the PC; the marker is written BEFORE the mute, so a crash can never leave it muted with no
/// marker (a marker that was never needed just restores "unmuted" to "unmuted"). None when the marker
/// could not be written or the mute did not work.
fn mute_pc_marked(dir: &std::path::Path) -> Option<audio::PcMute> {
    mute_marked_with(dir, |b| audio::mute_pc(|m| b(m)))
}

/// `mute` is audio::mute_pc, or a stand-in in tests
fn mute_marked_with(dir: &std::path::Path, mute: impl FnOnce(&dyn Fn(&audio::PcMute) -> bool) -> Option<audio::PcMute>) -> Option<audio::PcMute> {
    let m = mute(&|before| write_mute_marker(dir, before));
    if m.is_none() {
        log::log("warn", "the PC was not muted for the cast");
    }
    m
}

/// puts the PC's mute back as it was and removes the marker
fn unmute_pc_marked(dir: &std::path::Path, m: audio::PcMute) {
    audio::unmute_pc(m);
    let _ = std::fs::remove_file(dir.join(MUTE_MARKER));
}

/// at launch: a marker means the last run ended while the PC was muted for a cast, so undo it
fn restore_pc_mute(dir: &std::path::Path) {
    let file = dir.join(MUTE_MARKER);
    let Ok(text) = std::fs::read_to_string(&file) else { return };
    if let Ok(m) = serde_json::from_str::<audio::PcMute>(&text) {
        audio::unmute_pc(m);
        log::log("info", "the PC was left muted by a cast: put back");
    }
    let _ = std::fs::remove_file(file);
}

/// a live cast is over: put the PC's mute back as it was
fn end_pc_mute(app: &AppHandle) {
    let s = shell(app);
    let m = s.cast.lock().unwrap().unmute.take();
    if let Some(m) = m {
        unmute_pc_marked(&s.data_dir, m);
    }
}

impl Shell {
    fn save(&self) {
        prefs::save(&self.prefs_file, &self.prefs.lock().unwrap());
    }
}

fn shell(app: &AppHandle) -> tauri::State<'_, Shell> {
    app.state::<Shell>()
}

/// a test hook counts only in a test run (HIBIQ_DATA_DIR set), never in the installed app
pub fn test_var(name: &str) -> Option<String> {
    std::env::var_os("HIBIQ_DATA_DIR")?;
    std::env::var(name).ok()
}

// ---------- windows ----------
fn is_ours(url: &tauri::Url) -> bool {
    matches!(url.host_str(), Some("tauri.localhost")) || (cfg!(debug_assertions) && url.host_str() == Some("127.0.0.1") && url.port() == Some(5173)) || url.scheme() == "tauri"
}

/// WebKit asks about frames too, not only the page: the official players' frames may load (they get no commands)
fn is_player_frame(url: &tauri::Url) -> bool {
    // only their player pages: WebKit does not say whether the page itself is moving, and that must not end on a website
    url.scheme() == "https"
        && match url.host_str() {
            Some("www.youtube.com" | "www.youtube-nocookie.com") => url.path().starts_with("/embed/"),
            Some("sdk.scdn.co") => url.path().starts_with("/embedded/"),
            _ => false,
        }
}

/// a link the credits hold, letter for letter (the browser adds a slash to a bare address)
fn in_credits(u: &str) -> bool {
    const CREDITS: &str = include_str!("../../src/ui/credits.ts");
    let bare = u.trim_end_matches('/');
    u.starts_with("https://") && !u.contains('\'') && (CREDITS.contains(&format!("'{bare}'")) || CREDITS.contains(&format!("'{bare}/'")))
}

/// only a few links may leave the app, and they open in the real browser (same list as Electron)
fn may_open_external(u: &str) -> bool {
    let starts = |p: &str| u.starts_with(p);
    let rest_ok = |p: &str| u.len() > p.len() && u.len() <= p.len() + 300 && !u[p.len()..].contains(char::is_whitespace);
    (cfg!(debug_assertions) && starts("http://127.0.0.1:") && u[17..].split_once('/').is_some_and(|(port, _)| !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit())))
        || (starts("spotify:search:") && rest_ok("spotify:search:"))
        || ["https://music.youtube.com/search?", "https://music.youtube.com/results?", "https://www.youtube.com/search?", "https://www.youtube.com/results?"].iter().any(|p| starts(p))
        || u == "https://driveandlisten.app/"
        || u == "ms-settings:bluetooth"
        || u == "x-apple.systempreferences:com.apple.BluetoothSettings" // Cast panel: pair a speaker, for what Cast may not play
        || u == "https://driveandlisten.app"
        || (starts("https://www.youtube.com/watch?v=") && u.len() == 43 && u[32..].bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-'))
        || (starts("https://commons.wikimedia.org/wiki/File:") && rest_ok("https://commons.wikimedia.org/wiki/File:"))
        || u == "https://console.cloud.google.com/apis/library/youtube.googleapis.com"
        || u.trim_end_matches('/') == "https://mymemory.translated.net" // Translation says where lines go
        || in_credits(u)
}

fn base_window<'a>(app: &'a AppHandle, label: &str, path: &str, title: &str) -> WebviewWindowBuilder<'a, tauri::Wry, AppHandle> {
    let s = shell(app);
    let migration = s.migration.lock().unwrap().clone().unwrap_or_else(|| "null".into());
    let script = SHIM.replace("__HIBIQ_LABEL__", &json!(label).to_string()).replace("__HIBIQ_MIGRATION__", &migration).replace("__HIBIQ_PACKS__", &packs::state().to_string()).replace("__HIBIQ_PLATFORM__", &json!(os::NAME).to_string()).replace("__HIBIQ_PLAYER__", &os::player::info().to_string());
    let opener = app.clone();
    let mut b = WebviewWindowBuilder::new(app, label, WebviewUrl::App(path.into()))
        .title(title)
        .visible(false)
        .background_color(tauri::window::Color(7, 6, 10, 255))
        .additional_browser_args(BROWSER_ARGS)
        .initialization_script(script)
        .disable_drag_drop_handler()
        // never navigate away from the app
        .on_navigation(|url| is_ours(url) || url.as_str() == "about:blank" || (cfg!(target_os = "macos") && is_player_frame(url)) || os::player::is_page(url))
        // never open other windows; a few links open in the real browser
        .on_new_window(move |url, _| {
            if may_open_external(url.as_str()) {
                let _ = opener.opener().open_url(url.as_str(), None::<&str>);
            }
            NewWindowResponse::Deny
        });
    if let Some(dir) = &s.webview_dir {
        b = b.data_directory(dir.clone());
        // a Mac's web view keeps its data where the system says: a test run's folder gets a store of its own by name
        #[cfg(target_os = "macos")]
        {
            use sha2::{Digest, Sha256};
            let mut id = [0u8; 16];
            id.copy_from_slice(&Sha256::digest(dir.to_string_lossy().as_bytes())[..16]);
            b = b.profile_identifier(id);
        }
    }
    b
}

/// removes the entries owned by `label` and gives back what they held (dropping a capture stops it)
fn take_owned<T>(map: &mut HashMap<u32, (String, T)>, label: &str) -> Vec<T> {
    let ids: Vec<u32> = map.iter().filter(|(_, (l, _))| l == label).map(|(id, _)| *id).collect();
    ids.into_iter().filter_map(|id| map.remove(&id).map(|(_, t)| t)).collect()
}

/// A page (re)starts loading: the old page's beat captures are gone with it. Stops them, or each
/// reload would leave one more capture running (PERF-4). The live Cast capture is not in this map
/// and is not touched, so a crash reload in the middle of a cast keeps casting.
fn page_started(w: &WebviewWindow) {
    let gone = take_owned(&mut shell(w.app_handle()).audio.lock().unwrap(), w.label());
    if !gone.is_empty() {
        log::log("info", &format!("page reload: stopped {} beat capture(s) of {}", gone.len(), w.label()));
    }
}

/// The main window's frame. Windows: none, the page draws its own buttons. A Mac: the real traffic lights over the page,
/// where the page leaves room for them (src/ui/mac.css), with the system's own corners, shadow and full screen.
#[cfg(not(target_os = "macos"))]
fn framed<'a>(b: WebviewWindowBuilder<'a, tauri::Wry, AppHandle>) -> WebviewWindowBuilder<'a, tauri::Wry, AppHandle> {
    b.decorations(false)
}
#[cfg(target_os = "macos")]
fn framed<'a>(b: WebviewWindowBuilder<'a, tauri::Wry, AppHandle>) -> WebviewWindowBuilder<'a, tauri::Wry, AppHandle> {
    b.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true).traffic_light_position(tauri::LogicalPosition::new(16.0, 18.0)).accept_first_mouse(true)
        // hidden behind the mini player it still plays and keeps a party in time
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
}

fn create_main(app: &AppHandle) {
    if app.get_webview_window("main").is_some() {
        return;
    }
    log::at("create_main start");
    let built = framed(base_window(app, "main", "index.html", "HibiQ"))
        .inner_size(1280.0, 800.0)
        .min_inner_size(420.0, 300.0)
        .on_page_load(|w, p| match p.event() {
            PageLoadEvent::Started => {
                log::at("on_page_load started (main)");
                page_started(&w);
            }
            PageLoadEvent::Finished => {
                // fallback: the page normally asks to be shown itself (window_ready), after its first render
                let _ = w.show();
                // tells the page the beat feed is available; the page starts a capture only when it needs one
                let _ = w.eval("window.__hibiqStartSystemAudio && window.__hibiqStartSystemAudio()");
                push_display(&w);
                log::at("on_page_load finished (main)");
            }
        })
        .build();
    log::at("create_main built");
    match built {
        Ok(w) => page::attach(&w),
        Err(e) => log::log("error", &format!("main window: {e}")),
    }
}

pub(crate) fn show_main(app: &AppHandle) {
    match app.get_webview_window("main") {
        Some(w) => {
            let _ = w.unminimize();
            let _ = w.show();
            page::show_page(&w, true);
            let _ = w.set_focus();
        }
        None => create_main(app),
    }
}

/// call before destroying a main window that has to come back
pub(crate) fn reopen_main(app: &AppHandle) {
    shell(app).reopening.store(true, Ordering::SeqCst);
}

fn toggle_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false) && w.is_focused().unwrap_or(false) {
            let _ = w.hide();
            page::show_page(&w, false); // or it goes on drawing for nobody
            return;
        }
    }
    show_main(app);
}

fn logical(m: &Monitor) -> (Rect, Rect) {
    let sf = m.scale_factor();
    let (p, s, wa) = (m.position(), m.size(), m.work_area());
    (
        Rect { x: p.x as f64 / sf, y: p.y as f64 / sf, width: s.width as f64 / sf, height: s.height as f64 / sf },
        Rect { x: wa.position.x as f64 / sf, y: wa.position.y as f64 / sf, width: wa.size.width as f64 / sf, height: wa.size.height as f64 / sf },
    )
}

fn areas(app: &AppHandle) -> Vec<Rect> {
    app.available_monitors().unwrap_or_default().iter().map(|m| logical(m).1).collect()
}

fn window_rect(w: &WebviewWindow) -> Option<Rect> {
    let sf = w.scale_factor().ok()?;
    // the client area: an undecorated window's outer frame includes invisible resize borders
    let p = w.inner_position().ok()?;
    let s = w.inner_size().ok()?;
    Some(Rect { x: p.x as f64 / sf, y: p.y as f64 / sf, width: s.width as f64 / sf, height: s.height as f64 / sf })
}

fn set_rect(w: &WebviewWindow, r: &Rect) {
    let _ = w.set_size(tauri::LogicalSize::new(r.width, r.height));
    let _ = w.set_position(tauri::LogicalPosition::new(r.x, r.y));
}

fn create_mini(app: &AppHandle) {
    let s = shell(app);
    let (size_name, saved, pinned) = {
        let p = s.prefs.lock().unwrap();
        (p.mini.size.clone(), p.mini_bounds, p.mini_pinned != Some(false))
    };
    let size = snap::mini_size(&size_name).unwrap_or((420.0, 96.0));
    let all = areas(app);
    let primary = app.primary_monitor().ok().flatten().map(|m| logical(&m).1).or_else(|| all.first().copied()).unwrap_or(Rect { x: 0.0, y: 0.0, width: 1280.0, height: 720.0 });
    // the saved spot if it is still on a screen, else the primary display's bottom right
    let b = match saved {
        Some(sv) if all.iter().any(|a| sv.x < a.x + a.width && sv.x + size.0 > a.x && sv.y < a.y + a.height && sv.y + size.1 > a.y) => snap::resize_anchored(&sv, size, &all),
        _ => Rect { x: primary.x + primary.width - size.0 - 20.0, y: primary.y + primary.height - size.1 - 20.0, width: size.0, height: size.1 },
    };
    let built = base_window(app, "mini", "index.html#mini", "HibiQ mini")
        .inner_size(b.width, b.height)
        .position(b.x, b.y)
        .decorations(false)
        .transparent(true)
        .resizable(false)
        .always_on_top(pinned)
        .skip_taskbar(true)
        .shadow(false)
        .focused(false)
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .on_page_load(|w, p| match p.event() {
            PageLoadEvent::Started => page_started(&w),
            PageLoadEvent::Finished => {
                let _ = w.show();
                push_display(&w);
            }
        })
        .build();
    match built {
        Ok(w) => {
            page::attach(&w);
            watch_mini_hover(app.clone());
        }
        Err(e) => log::log("error", &format!("mini window: {e}")),
    }
}

fn toggle_mini(app: &AppHandle, force: Option<bool>) {
    let open = app.get_webview_window("mini");
    let want = force.unwrap_or(open.is_none());
    if want && open.is_none() {
        create_mini(app);
        if let Some(m) = app.get_webview_window("main") {
            let _ = m.minimize();
        }
    } else if !want {
        if let Some(m) = open {
            let _ = m.destroy();
        }
        // opening the mini minimized the main window; closing it brings the main window back
        show_main(app);
    }
    build_tray(app);
}

/// The capsule learns when the pointer is over its window (CSS :hover can't see through a drag region).
fn watch_mini_hover(app: AppHandle) {
    std::thread::spawn(move || {
        let mut was = false;
        loop {
            std::thread::sleep(Duration::from_millis(150));
            let Some(w) = app.get_webview_window("mini") else { return };
            let (Ok(p), Ok(pos), Ok(size)) = (app.cursor_position(), w.outer_position(), w.outer_size()) else { continue };
            let on = p.x >= pos.x as f64 && p.x < (pos.x + size.width as i32) as f64 && p.y >= pos.y as f64 && p.y < (pos.y + size.height as i32) as f64;
            if on != was {
                was = on;
                send_to(&app, "mini", "shell", json!({ "type": "hover", "on": on }));
            }
        }
    });
}

/// Dropped near a screen corner: tuck the mini player into that corner, once the drag has ended.
fn mini_moved(app: &AppHandle) {
    let s = shell(app);
    let gen = s.move_gen.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(250));
        let s = shell(&app);
        if s.move_gen.load(Ordering::SeqCst) != gen {
            return;
        }
        if display::left_button_down() {
            continue;
        }
        let Some(w) = app.get_webview_window("mini") else { return };
        let Some(cur) = window_rect(&w) else { return };
        let snapped = if s.prefs.lock().unwrap().mini.snap { snap::snap_to_corner(&cur, &areas(&app)) } else { None };
        if let Some(sn) = snapped.filter(|sn| sn.x != cur.x || sn.y != cur.y) {
            s.move_gen.fetch_add(1, Ordering::SeqCst); // our own move must not start another round
            set_rect(&w, &sn);
        }
        s.prefs.lock().unwrap().mini_bounds = Some(snapped.unwrap_or(cur));
        s.save();
        return;
    });
}

fn set_mini_size(app: &AppHandle, size: &str) {
    let (Some(w), Some(sz)) = (app.get_webview_window("mini"), snap::mini_size(size)) else { return };
    let Some(cur) = window_rect(&w) else { return };
    let b = snap::resize_anchored(&cur, sz, &areas(app));
    shell(app).move_gen.fetch_add(1, Ordering::SeqCst);
    set_rect(&w, &b);
    shell(app).prefs.lock().unwrap().mini_bounds = Some(b);
}

// ---------- displays ----------
fn display_id(m: &Monitor) -> u32 {
    // stable per output: FNV-1a of the GDI device name
    m.name().map_or(0, |n| n.bytes().fold(2_166_136_261u32, |h, b| (h ^ b as u32).wrapping_mul(16_777_619)) & 0x7fff_ffff)
}

fn info_for_window(w: &WebviewWindow) -> Value {
    let app = w.app_handle();
    let monitors = app.available_monitors().unwrap_or_default();
    let Some(m) = w.current_monitor().ok().flatten().or_else(|| monitors.first().cloned()) else { return Value::Null };
    let (bounds, work) = logical(&m);
    let name = m.name().cloned().unwrap_or_default();
    let internal = display::internal_displays().get(&name).copied().unwrap_or(false);
    let win = window_rect(w).map(|b| json!({ "x": b.x - bounds.x, "y": b.y - bounds.y, "width": b.width, "height": b.height }));
    json!({
        "id": display_id(&m),
        "platform": os::NAME,
        "internal": internal,
        "bounds": bounds,
        "workArea": work,
        "scaleFactor": m.scale_factor(),
        "rotation": display::rotation(&name),
        "window": win,
        "notch": null,
        "camera": if internal { "bezel" } else { "none" },
        "cornerRadius": 0,
        "displays": monitors.len(),
    })
}

fn push_display(w: &WebviewWindow) {
    send_to(w.app_handle(), w.label(), "display", info_for_window(w));
}

fn open_on_all_displays(app: &AppHandle) {
    let main_display = app.get_webview_window("main").and_then(|w| w.current_monitor().ok().flatten()).or_else(|| app.primary_monitor().ok().flatten()).map(|m| display_id(&m));
    for m in app.available_monitors().unwrap_or_default() {
        let id = display_id(&m);
        let label = format!("display-{id}");
        if Some(id) == main_display || app.get_webview_window(&label).is_some() {
            continue;
        }
        let (b, _) = logical(&m);
        let built = base_window(app, &label, &format!("index.html?display={id}"), &format!("HibiQ (display {id})"))
            .position(b.x, b.y)
            .inner_size(b.width, b.height)
            .decorations(false)
            .fullscreen(true)
            .on_page_load(|w, p| match p.event() {
                PageLoadEvent::Started => page_started(&w),
                PageLoadEvent::Finished => {
                    let _ = w.show();
                    push_display(&w);
                }
            })
            .build();
        match built {
            Ok(w) => page::attach(&w),
            Err(e) => log::log("error", &format!("display window: {e}")),
        }
    }
    build_tray(app);
}

/// display-added / removed / metrics-changed: there is no event for it, so compare a cheap signature
fn watch_displays(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(3));
        let mons = app.available_monitors().unwrap_or_default();
        let sig = mons.iter().map(|m| format!("{:?}{:?}{:?}{:?}{}", m.name(), m.position(), m.size(), m.work_area(), m.scale_factor())).collect::<Vec<_>>().join("|");
        let s = shell(&app);
        let changed = {
            let mut g = s.display_sig.lock().unwrap();
            let c = !g.is_empty() && *g != sig;
            *g = sig;
            c
        };
        if !changed {
            continue;
        }
        let ids: Vec<String> = mons.iter().map(|m| format!("display-{}", display_id(m))).collect();
        for (label, w) in app.webview_windows() {
            if label.starts_with("display-") && !ids.contains(&label) {
                let _ = w.destroy();
            } else {
                push_display(&w);
            }
        }
        build_tray(&app);
    });
}

// ---------- shell -> page messages ----------
fn send_to(app: &AppHandle, label: &str, kind: &str, data: Value) {
    let s = shell(app);
    let ch = s.events.lock().unwrap().get(label).cloned();
    if let Some(ch) = ch {
        let _ = ch.send(json!({ "kind": kind, "data": data }));
    }
}

/// tray and hotkey commands go to the main window and the display windows, not the mini player
fn send_shell(app: &AppHandle, msg: Value) {
    for label in app.webview_windows().keys() {
        if label == "main" || label.starts_with("display-") {
            send_to(app, label, "shell", msg.clone());
        }
    }
}

fn public_prefs(app: &AppHandle) -> Value {
    let s = shell(app);
    let p = s.prefs.lock().unwrap().clone();
    json!({ "hotkeys": p.hotkeys, "mini": p.mini, "miniPinned": p.mini_pinned != Some(false), "hotkeyList": hotkey_status(app, p.hotkeys) })
}

fn broadcast_prefs(app: &AppHandle) {
    let p = public_prefs(app);
    for label in app.webview_windows().keys() {
        send_to(app, label, "prefs", p.clone());
    }
}

fn broadcast_packs(app: &AppHandle) {
    let p = packs::state();
    for label in app.webview_windows().keys() {
        send_to(app, label, "packs", p.clone());
    }
}

// ---------- system-wide shortcuts ----------
// Ctrl+Alt combos rarely clash; the hardware media keys stay with the user's player.
struct Hotkey {
    id: &'static str,
    label: &'static str,
    accel: &'static str, // as shown in the UI (Electron's spelling)
    key: &'static str,   // as registered
}
const HOTKEYS: [Hotkey; 5] = [
    Hotkey { id: "show", label: "Show or hide HibiQ", accel: "CommandOrControl+Alt+G", key: "CommandOrControl+Alt+KeyG" },
    Hotkey { id: "mini", label: "Mini player", accel: "CommandOrControl+Alt+M", key: "CommandOrControl+Alt+KeyM" },
    Hotkey { id: "earlier", label: "Lyrics earlier 50 ms", accel: "CommandOrControl+Alt+[", key: "CommandOrControl+Alt+BracketLeft" },
    Hotkey { id: "later", label: "Lyrics later 50 ms", accel: "CommandOrControl+Alt+]", key: "CommandOrControl+Alt+BracketRight" },
    Hotkey { id: "recheck", label: "Re-check cover and lyrics", accel: "CommandOrControl+Alt+L", key: "CommandOrControl+Alt+KeyL" },
];

/// Tests swap the modifiers (HIBIQ_TEST_HOTKEY_MODS) so they never collide with, or press, the real ones.
/// "none" skips registration entirely, and only counts with HIBIQ_DATA_DIR set (a test run), so it can
/// never switch off the owner's real shortcuts.
fn hotkeys_off(mods: Option<&str>, test_run: bool) -> bool {
    test_run && mods == Some("none")
}

fn swapped_key(key: &str, mods: Option<&str>) -> String {
    match mods {
        Some(m) => key.replace("CommandOrControl+Alt", m),
        // Finder and the Dock already use Cmd+Option with L and M
        None if cfg!(target_os = "macos") => key.replace("CommandOrControl", "Control"),
        None => key.to_string(),
    }
}

fn hotkey_env() -> (Option<String>, bool) {
    (std::env::var("HIBIQ_TEST_HOTKEY_MODS").ok(), std::env::var_os("HIBIQ_DATA_DIR").is_some())
}

fn registered(h: &Hotkey) -> String {
    swapped_key(h.key, hotkey_env().0.as_deref())
}

fn run_hotkey(app: &AppHandle, id: &str) {
    match id {
        "show" => toggle_main(app),
        "mini" => toggle_mini(app, None),
        "earlier" => send_shell(app, json!({ "type": "offset", "delta": -50 })),
        "later" => send_shell(app, json!({ "type": "offset", "delta": 50 })),
        "recheck" => send_shell(app, json!({ "type": "recheck" })),
        _ => {}
    }
}

fn apply_hotkeys(app: &AppHandle) {
    let s = shell(app);
    let gs = app.global_shortcut();
    let was = std::mem::take(&mut *s.hotkey_ok.lock().unwrap());
    for h in &HOTKEYS {
        if was.get(h.id) == Some(&true) {
            let _ = gs.unregister(registered(h).as_str());
        }
    }
    if !s.prefs.lock().unwrap().hotkeys {
        return;
    }
    let (mods, test_run) = hotkey_env();
    if hotkeys_off(mods.as_deref(), test_run) {
        return; // a test run without shortcuts: nothing is registered, nothing can collide
    }
    let mut ok = HashMap::new();
    for h in &HOTKEYS {
        let id = h.id;
        let r = gs.on_shortcut(registered(h).as_str(), move |app, _, e| {
            if e.state() == ShortcutState::Pressed {
                run_hotkey(app, id);
            }
        });
        if r.is_err() {
            log::log("warn", &format!("shortcut {} is taken by another app", h.accel));
        }
        ok.insert(h.id, r.is_ok());
    }
    *s.hotkey_ok.lock().unwrap() = ok;
}

fn hotkey_status(app: &AppHandle, on: bool) -> Value {
    let ok = shell(app).hotkey_ok.lock().unwrap().clone();
    HOTKEYS.iter().map(|h| json!({ "id": h.id, "label": h.label, "accel": swapped_key(h.accel, None), "ok": on && ok.get(h.id) == Some(&true) })).collect()
}

// ---------- tray ----------
#[cfg(target_os = "macos")]
fn tray_icon(_: &AppHandle) -> Option<Image<'static>> {
    // the plain shape: the Mac tints it for a light or a dark menu bar
    Image::from_bytes(include_bytes!("../../build/icons/menubar@2x.png")).ok()
}
#[cfg(not(target_os = "macos"))]
fn tray_icon(app: &AppHandle) -> Option<Image<'static>> {
    // tray.png plus tray@2x.png: the sharper one on high-DPI screens
    let hi = app.primary_monitor().ok().flatten().is_some_and(|m| m.scale_factor() > 1.25);
    let bytes: &[u8] = if hi { include_bytes!("../../electron/tray@2x.png") } else { include_bytes!("../../electron/tray.png") };
    Image::from_bytes(bytes).ok()
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let s = shell(app);
    let mini_open = app.get_webview_window("mini").is_some();
    let styles = { let g = s.styles.lock().unwrap(); Styles { list: g.list.clone(), current: g.current.clone() } };
    let style_menu = Submenu::with_id(app, "styles", "Style", true)?;
    if styles.list.is_empty() {
        style_menu.append(&MenuItem::with_id(app, "noop", "Open HibiQ to load styles", false, None::<&str>)?)?;
    }
    for (id, name) in &styles.list {
        style_menu.append(&CheckMenuItem::with_id(app, format!("style:{id}"), name, true, *id == styles.current, None::<&str>)?)?;
    }
    let timing = Submenu::with_items(
        app,
        "Lyrics timing",
        true,
        &[
            &MenuItem::with_id(app, "off:-50", "Earlier 50 ms", true, None::<&str>)?,
            &MenuItem::with_id(app, "off:50", "Later 50 ms", true, None::<&str>)?,
            &MenuItem::with_id(app, "off:0", "Reset for this song", true, None::<&str>)?,
        ],
    )?;
    let p = s.prefs.lock().unwrap().clone();
    let login = app.autolaunch().is_enabled().unwrap_or(false);
    let displays = app.available_monitors().map(|m| m.len()).unwrap_or(1);
    let version = format!("HibiQ {}{}", shown_version(app), if cfg!(target_os = "macos") { " (experimental)" } else { "" });
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "show", "Show HibiQ", true, None::<&str>)?,
            &CheckMenuItem::with_id(app, "mini", "Mini player", true, mini_open, None::<&str>)?,
            &style_menu,
            &timing,
            &MenuItem::with_id(app, "alldisplays", "Open on all displays", displays > 1, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &CheckMenuItem::with_id(app, "awake", "Keep screen awake", true, display::awake(), None::<&str>)?,
            &CheckMenuItem::with_id(app, "login", if cfg!(target_os = "macos") { "Open at login" } else { "Launch at startup" }, true, login, None::<&str>)?,
            &CheckMenuItem::with_id(app, "tray", if cfg!(target_os = "macos") { "Keep running when the window closes" } else { "Keep running in the tray" }, true, p.close_to_tray, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            // TODO(updates): "Check for updates" returns once the updater is signed and enabled (feature `updater`)
            &MenuItem::with_id(app, "savelog", "Save log\u{2026}", true, None::<&str>)?,
            &MenuItem::with_id(app, "version", version, false, None::<&str>)?,
            &MenuItem::with_id(app, "quit", "Quit HibiQ", true, None::<&str>)?,
        ],
    )?;
    Ok(menu)
}

/// The version as people read it. The Mac app counts its own (tauri.macos.conf.json) and leaves a last .0 out.
fn shown_version(app: &AppHandle) -> String {
    let v = app.package_info().version.to_string();
    if cfg!(target_os = "macos") { v.strip_suffix(".0").map(String::from).unwrap_or(v) } else { v }
}

/// The menu at the top of a Mac's screen. Edit has to be there: without it Cmd+C, Cmd+V and Cmd+A do nothing in a text
/// field. Our own entries carry the same ids as the tray's, so both do the same things.
#[cfg(target_os = "macos")]
fn app_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    use tauri::menu::AboutMetadata;
    let sep = || PredefinedMenuItem::separator(app);
    let about = AboutMetadata { name: Some("HibiQ".into()), version: Some(shown_version(app)), short_version: Some("experimental".into()), ..Default::default() };
    let item = |id: &str, name: &str, key: Option<&str>| MenuItem::with_id(app, id, name, true, key);
    Menu::with_items(
        app,
        &[
            &Submenu::with_items(app, "HibiQ", true, &[
                &PredefinedMenuItem::about(app, Some("About HibiQ"), Some(about))?,
                &sep()?,
                &item("open:menu", "Settings\u{2026}", Some("Cmd+,"))?,
                &sep()?,
                &PredefinedMenuItem::services(app, None)?,
                &sep()?,
                &PredefinedMenuItem::hide(app, None)?,
                &PredefinedMenuItem::hide_others(app, None)?,
                &PredefinedMenuItem::show_all(app, None)?,
                &sep()?,
                &item("quit", "Quit HibiQ", Some("Cmd+Q"))?,
            ])?,
            &Submenu::with_items(app, "Edit", true, &[
                &PredefinedMenuItem::undo(app, None)?,
                &PredefinedMenuItem::redo(app, None)?,
                &sep()?,
                &PredefinedMenuItem::cut(app, None)?,
                &PredefinedMenuItem::copy(app, None)?,
                &PredefinedMenuItem::paste(app, None)?,
                &PredefinedMenuItem::select_all(app, None)?,
            ])?,
            &Submenu::with_items(app, "View", true, &[&item("mini", "Mini Player", None)?, &item("alldisplays", "Open on All Displays", None)?, &sep()?, &PredefinedMenuItem::fullscreen(app, None)?])?,
            &Submenu::with_items(app, "Lyrics", true, &[
                &item("off:-50", "Earlier 50 ms", None)?,
                &item("off:50", "Later 50 ms", None)?,
                &item("off:0", "Reset for This Song", None)?,
                &sep()?,
                &item("recheck", "Check Cover and Lyrics Again", None)?,
            ])?,
            &Submenu::with_id_and_items(app, tauri::menu::WINDOW_SUBMENU_ID, "Window", true, &[&PredefinedMenuItem::minimize(app, None)?, &PredefinedMenuItem::maximize(app, None)?, &sep()?, &PredefinedMenuItem::close_window(app, None)?])?,
            &Submenu::with_id_and_items(app, tauri::menu::HELP_SUBMENU_ID, "Help", true, &[&item("open:keys", "Keyboard Shortcuts", None)?, &item("savelog", "Save Log\u{2026}", None)?])?,
        ],
    )
}

fn build_tray(app: &AppHandle) {
    let s = shell(app);
    let menu = match build_menu(app) {
        Ok(m) => m,
        Err(e) => return log::log("error", &format!("tray menu: {e}")),
    };
    // never hold a lock across a call that waits for the main thread: its event handlers take them too
    let existing = s.tray.lock().unwrap().clone();
    if let Some(t) = existing {
        let _ = t.set_menu(Some(menu));
        return;
    }
    let mut b = TrayIconBuilder::with_id("hibiq").tooltip("HibiQ").menu(&menu).show_menu_on_left_click(false);
    if let Some(i) = tray_icon(app) {
        #[cfg(target_os = "macos")]
        {
            b = b.icon_templated(i);
        }
        #[cfg(not(target_os = "macos"))]
        {
            b = b.icon(i);
        }
    }
    let built = b
        .on_tray_icon_event(|t, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                show_main(t.app_handle());
            }
        })
        .on_menu_event(|app, e| on_menu(app, e.id().as_ref()))
        .build(app);
    match built {
        Ok(t) => *s.tray.lock().unwrap() = Some(t),
        Err(e) => log::log("error", &format!("tray: {e}")),
    }
}

fn on_menu(app: &AppHandle, id: &str) {
    let s = shell(app);
    match id {
        "show" => show_main(app),
        "mini" => toggle_mini(app, None),
        "alldisplays" => open_on_all_displays(app),
        "awake" => {
            let on = !display::awake();
            display::keep_awake(on);
            s.prefs.lock().unwrap().keep_awake = on;
            s.save();
        }
        "login" => {
            let al = app.autolaunch();
            let r = if al.is_enabled().unwrap_or(false) { al.disable() } else { al.enable() };
            if let Err(e) = r {
                log::log("warn", &format!("launch at startup: {e}"));
            }
        }
        "tray" => {
            let mut p = s.prefs.lock().unwrap();
            p.close_to_tray = !p.close_to_tray;
            drop(p);
            s.save();
        }
        "savelog" => save_log(app.clone()),
        "recheck" => run_hotkey(app, "recheck"),
        "open:menu" | "open:keys" => {
            show_main(app);
            send_shell(app, json!({ "type": "open", "what": id.trim_start_matches("open:") }));
        }
        "quit" => {
            s.quitting.store(true, Ordering::SeqCst);
            app.exit(0);
        }
        _ => {
            if let Some(style) = id.strip_prefix("style:") {
                send_shell(app, json!({ "type": "style", "id": style }));
            } else if let Some(d) = id.strip_prefix("off:").and_then(|d| d.parse::<i64>().ok()) {
                send_shell(app, json!({ "type": "offset", "delta": d }));
            }
        }
    }
    build_tray(app);
}

fn save_log(app: AppHandle) {
    std::thread::spawn(move || {
        let docs = app.path().document_dir().ok();
        let mut d = app.dialog().file().set_title("Save log").set_file_name("hibiq-log.txt");
        if let Some(docs) = docs {
            d = d.set_directory(docs);
        }
        let Some(target) = d.blocking_save_file().and_then(|f| f.into_path().ok()) else { return };
        let r = match log::file().filter(|f| f.exists()) {
            Some(f) => std::fs::copy(f, &target).map(|_| ()),
            None => std::fs::write(&target, "Nothing has been logged.\n"),
        };
        if r.is_err() {
            app.dialog().message("Choose another folder and try again.").title("Could not save the log there").blocking_show();
        }
    });
}

// ---------- commands (the page's window.hibiq API) ----------
#[tauri::command]
async fn np_subscribe(window: WebviewWindow, channel: Channel<String>) {
    let s = shell(window.app_handle());
    s.bridge.subscribe(window.label().to_string(), Box::new(move |line| {
        let _ = channel.send(line.to_string());
    }));
}

#[tauri::command]
async fn np_unsubscribe(window: WebviewWindow) {
    shell(window.app_handle()).bridge.unsubscribe(window.label());
}

#[tauri::command]
async fn np_cmd(window: WebviewWindow, c: Value) -> bool {
    shell(window.app_handle()).bridge.command(&c)
}

// Every command is async: sync ones run on the main thread, where building a webview or a plugin
// call that waits for the main thread (global shortcuts) would deadlock.
#[tauri::command]
async fn win_mini(app: AppHandle, on: Option<bool>) {
    toggle_mini(&app, on);
}

/// the mini player stays above other windows unless the owner unpins it
#[tauri::command]
async fn win_mini_pin(app: AppHandle, on: bool) {
    let s = shell(&app);
    s.prefs.lock().unwrap().mini_pinned = Some(on);
    s.save();
    if let Some(m) = app.get_webview_window("mini") {
        let _ = m.set_always_on_top(on);
    }
}

#[tauri::command]
async fn win_expand(app: AppHandle) {
    toggle_mini(&app, Some(false));
    show_main(&app);
}

#[tauri::command]
async fn win_ctl(window: WebviewWindow, action: String) -> bool {
    match action.as_str() {
        "minimize" => window.minimize().is_ok(),
        "toggleMaximize" if window.label() == "main" => {
            let max = window.is_maximized().unwrap_or(false);
            if max { window.unmaximize() } else { window.maximize() }.is_ok()
        }
        "close" if window.label() == "main" => window.close().is_ok(),
        "drag" => window.start_dragging().is_ok(),
        "isMaximized" => window.is_maximized().unwrap_or(false),
        "tidy" if window.label() == "main" => {
            std::thread::spawn(move || page::tidy(&window));
            true
        }
        _ => false,
    }
}

/// how many bytes of remade-when-needed files the browser engine keeps, after throwing them out if asked
#[tauri::command]
async fn web_cache(window: WebviewWindow, clear: bool) -> Result<u64, String> {
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if clear && !page::clear_cache(&window) {
            return Err("The cache could not be cleared".to_string());
        }
        Ok(page::cache_size(&app))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn ytm_search(q: String, params: Option<String>) -> Value {
    web::ytm_search(&q, params.as_deref()).await
}

#[tauri::command]
async fn ytm_radio(id: String) -> Value {
    web::ytm_radio(&id).await
}

/// the App tab's Uninstall. From "clean" on there is no way back, so however HibiQ ends the rest goes too
#[tauri::command]
async fn uninstall(app: AppHandle, w: WebviewWindow, step: String) -> bool {
    if w.label() != "main" || os::uninstaller().is_none() {
        return false;
    }
    let s = shell(&app);
    match step.as_str() {
        "can" => true,
        "clean" => {
            s.leaving.store(true, Ordering::SeqCst);
            s.quitting.store(true, Ordering::SeqCst);
            for d in ["packs", "logs"] {
                let _ = std::fs::remove_dir_all(s.data_dir.join(d)); // what is in use goes with the folder at the end
            }
            true
        }
        "go" if s.leaving.load(Ordering::SeqCst) => {
            app.exit(0);
            true
        }
        _ => false,
    }
}

/// the program, its shortcuts and both data folders: silent, from outside its folder so that can go as well
fn run_uninstaller() {
    if let Some(p) = os::uninstaller() {
        let r = std::process::Command::new(p).args(["/S", "/DELETEAPPDATA"]).current_dir(std::env::temp_dir()).spawn();
        if let Err(e) = r {
            log::log("error", &format!("uninstall: {e}"));
        }
    }
}

/// one page of a playlist or album the listener pasted a link to
#[tauri::command]
async fn ytm_list(id: String, more: Option<String>) -> Value {
    web::ytm_list(&id, more.as_deref()).await
}

/// Deezer's public catalogue (no CORS headers, so the page cannot ask itself): JSON, never a script
#[tauri::command]
async fn deezer(path: String) -> Value {
    web::deezer(&path).await
}

#[tauri::command]
async fn yt_link(app: AppHandle, o: Value) -> Value {
    web::link_youtube(&o, |url| {
        let _ = app.opener().open_url(url, None::<&str>);
    })
    .await
}

#[tauri::command]
async fn yt_refresh(o: Value) -> Value {
    web::refresh_youtube(&o).await
}

#[tauri::command]
async fn shell_styles(app: AppHandle, list: Vec<Value>, current: String) {
    let parsed = list
        .iter()
        .take(40)
        .map(|x| (x.get("id").map(|v| v.as_str().map_or(v.to_string(), str::to_string)).unwrap_or_default(), x.get("name").map(|v| v.as_str().map_or(v.to_string(), str::to_string)).unwrap_or_default()))
        .collect();
    *shell(&app).styles.lock().unwrap() = Styles { list: parsed, current };
    build_tray(&app);
}

#[tauri::command]
async fn log_line(app: AppHandle, m: String) {
    if shell(&app).logged.fetch_add(1, Ordering::Relaxed) < 200 {
        log::log("page", &m);
    }
}

/// the end of the log, for the listener to see and send with a report
#[tauri::command]
async fn log_tail(lines: usize) -> String {
    let text = log::file().and_then(|f| std::fs::read(f).ok()).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
    let all: Vec<&str> = text.lines().collect();
    // line by line: scrub cuts what is long, and the newest lines are the ones that matter
    all[all.len().saturating_sub(lines.min(200))..].iter().map(|l| log::scrub(l)).collect::<Vec<_>>().join("\n")
}

#[tauri::command]
async fn display_info(window: WebviewWindow) -> Value {
    info_for_window(&window)
}

#[tauri::command]
async fn shell_prefs(app: AppHandle) -> Value {
    public_prefs(&app)
}

#[tauri::command]
async fn shell_set_prefs(app: AppHandle, patch: Value) -> Value {
    if !patch.is_object() {
        return Value::Null;
    }
    let s = shell(&app);
    if let Some(h) = patch.get("hotkeys").and_then(Value::as_bool) {
        let changed = {
            let mut p = s.prefs.lock().unwrap();
            let c = p.hotkeys != h;
            p.hotkeys = h;
            c
        };
        if changed {
            apply_hotkeys(&app);
        }
    }
    if let Some(m) = patch.get("mini").filter(|m| m.is_object()) {
        let (next, old) = {
            let p = s.prefs.lock().unwrap();
            (prefs::clean_mini(m, &p.mini), p.mini.size.clone())
        };
        if next.size != old {
            set_mini_size(&app, &next.size);
        }
        s.prefs.lock().unwrap().mini = next;
    }
    s.save();
    broadcast_prefs(&app);
    public_prefs(&app)
}

fn file_kind(kind: &str) -> Option<(&'static str, &'static str)> {
    match kind {
        "json" => Some(("HibiQ settings", "json")),
        "lrc" => Some(("Lyrics", "lrc")),
        _ => None,
    }
}

fn safe_name(n: &str, ext: &str) -> String {
    let lower = n.to_lowercase();
    let base = if lower.ends_with(&format!(".{ext}")) { &n[..n.len() - ext.len() - 1] } else { n };
    let mut out = String::new();
    let mut gap = false;
    for c in base.chars() {
        if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || (c as u32) < 0x20 {
            gap = true;
        } else {
            if gap {
                out.push(' ');
                gap = false;
            }
            out.push(c);
        }
    }
    if gap {
        out.push(' ');
    }
    let t: String = out.trim().chars().take(120).collect();
    format!("{}.{ext}", if t.is_empty() { "hibiq" } else { &t })
}

/// Export settings and Save lyrics: the page hands over text, the user picks where it goes
#[tauri::command]
async fn file_save(window: WebviewWindow, o: Value) -> Value {
    let kind = o.get("kind").and_then(Value::as_str).unwrap_or("");
    let (Some((fname, ext)), Some(text)) = (file_kind(kind), o.get("text").and_then(Value::as_str)) else { return json!({ "ok": false, "error": "bad request" }) };
    if text.len() > 5_000_000 {
        return json!({ "ok": false, "error": "bad request" });
    }
    let name = safe_name(o.get("name").and_then(Value::as_str).unwrap_or(""), ext);
    let file = match test_var("HIBIQ_TEST_SAVE_DIR").ok_or(()) {
        Ok(d) => PathBuf::from(d).join(&name),
        Err(_) => {
            let mut d = window.dialog().file().set_parent(&window).set_title(if kind == "lrc" { "Save lyrics" } else { "Export settings" }).set_file_name(&name).add_filter(fname, &[ext]);
            if let Ok(docs) = window.path().document_dir() {
                d = d.set_directory(docs);
            }
            match d.blocking_save_file().and_then(|f| f.into_path().ok()) {
                Some(p) => p,
                None => return json!({ "ok": false, "canceled": true }),
            }
        }
    };
    match std::fs::write(&file, text) {
        Ok(()) => json!({ "ok": true, "name": file.file_name().map(|n| n.to_string_lossy().into_owned()) }),
        Err(_) => json!({ "ok": false, "error": "Could not save there. Choose another folder." }),
    }
}

#[tauri::command]
async fn file_open(window: WebviewWindow, o: Value) -> Value {
    if o.get("kind").and_then(Value::as_str) != Some("json") {
        return json!({ "ok": false, "error": "bad request" });
    }
    let file = match test_var("HIBIQ_TEST_OPEN_FILE").ok_or(()) {
        Ok(f) => PathBuf::from(f),
        Err(_) => match window.dialog().file().set_parent(&window).set_title("Import settings").add_filter("HibiQ settings", &["json"]).blocking_pick_file().and_then(|f| f.into_path().ok()) {
            Some(p) => p,
            None => return json!({ "ok": false, "canceled": true }),
        },
    };
    match std::fs::metadata(&file) {
        Ok(m) if m.len() > 2_000_000 => json!({ "ok": false, "error": "That file is too big to be HibiQ settings." }),
        Ok(_) => match std::fs::read_to_string(&file) {
            Ok(text) => json!({ "ok": true, "text": text }),
            Err(_) => json!({ "ok": false, "error": "Could not read that file." }),
        },
        Err(_) => json!({ "ok": false, "error": "Could not read that file." }),
    }
}

#[tauri::command]
async fn shell_events(window: WebviewWindow, channel: Channel<Value>) {
    shell(window.app_handle()).events.lock().unwrap().insert(window.label().to_string(), channel);
}

/// The page has drawn its first frame: show the window now, not at the load event (PERF-1). The window
/// background is the app's own dark colour, so nothing flashes white. `on_page_load` stays as a fallback.
#[tauri::command]
async fn window_ready(window: WebviewWindow) {
    let _ = window.show();
    log::at(&format!("window ready ({})", window.label()));
}

/// Starts a beat capture for the calling window. The page may start and stop the feed as often as it
/// likes: every start gets its own id, and a capture that already ended (its page closed the channel)
/// is cleared out here so none piles up. `others` asks for every app's sound except HibiQ's own, in
/// stereo, for Bass + space.
#[tauri::command]
async fn audio_start(window: WebviewWindow, channel: Channel<InvokeResponseBody>, others: Option<bool>) -> u32 {
    let s = shell(window.app_handle());
    let id = s.audio_id.fetch_add(1, Ordering::SeqCst) + 1;
    let send = move |pcm| channel.send(InvokeResponseBody::Raw(pcm)).is_ok();
    let cap = if others == Some(true) { audio::start_others(send) } else { audio::start(send) };
    let mut m = s.audio.lock().unwrap();
    m.retain(|_, (_, c)| !c.finished());
    m.insert(id, (window.label().to_string(), cap));
    id
}

#[tauri::command]
async fn cast_find(app: AppHandle) -> Value {
    let v = tauri::async_runtime::spawn_blocking(cast::find).await.unwrap_or_default();
    let out = v.iter().map(|d| json!({ "id": d.id, "name": d.name, "model": d.model })).collect();
    shell(&app).cast.lock().unwrap().found = v;
    Value::Array(out)
}

/// the song's bytes, sent raw; cast_start picks them up
#[tauri::command]
async fn cast_file(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(b) if !b.is_empty() && b.len() <= 400_000_000 => {
            shell(&app).cast.lock().unwrap().file = Some(Arc::new(b.clone()));
            Ok(())
        }
        _ => Err("bad request".into()),
    }
}

#[tauri::command]
async fn cast_start(app: AppHandle, id: String, o: Value, channel: Channel<Value>) -> Result<(), String> {
    let text = |k: &str| o[k].as_str().unwrap_or_default().chars().take(200).collect::<String>();
    let mime = text("mime");
    if !mime.starts_with("audio/") || !mime.bytes().all(|b| b.is_ascii_alphanumeric() || b"/-+.".contains(&b)) {
        return Err("bad request".into());
    }
    let s = shell(&app);
    let mut c = s.cast.lock().unwrap();
    // only a speaker this PC found itself, never an address from the page
    let d = c.found.iter().find(|d| d.id == id).cloned().ok_or("That speaker is gone. Look again.")?;
    let file = c.file.take().ok_or("bad request")?;
    let song = cast::Song { file, live: None, mime, title: text("title"), artist: text("artist"), at: o["at"].as_f64().unwrap_or(0.0).max(0.0), play: o["play"].as_bool().unwrap_or(true) };
    let (tx, rx) = std::sync::mpsc::channel();
    c.line = Some(tx); // an older cast hears its line close, and stops
    c.gen += 1;
    // a file cast plays from the speaker alone: the PC's own sound is not needed muted
    if let Some(m) = c.unmute.take() {
        unmute_pc_marked(&s.data_dir, m);
    }
    std::thread::spawn(move || {
        cast::run(&d, song, rx, &|v| {
            let _ = channel.send(v);
        })
    });
    Ok(())
}

/// Cast what HibiQ plays now: its own sound, live, to the speaker (approved by the owner for 3.9). Only
/// HibiQ's WebView2 processes are heard (process loopback), so other apps stay off the speaker; if Windows is too
/// old for that, the whole PC's sound. `mute` mutes this PC's speakers meanwhile: loopback hears the
/// sound before the PC's volume and mute are applied (measured), so the speaker keeps playing.
#[tauri::command]
async fn cast_live(app: AppHandle, id: String, o: Value, channel: Channel<Value>) -> Result<(), String> {
    let text = |k: &str| o[k].as_str().unwrap_or_default().chars().take(200).collect::<String>();
    let s = shell(&app);
    let mut c = s.cast.lock().unwrap();
    let d = c.found.iter().find(|d| d.id == id).cloned().ok_or("That speaker is gone. Look again.")?;
    let hub = Arc::new(cast::Hub::new(audio::CAST_RATE));
    let song = cast::Song { file: Arc::new(Vec::new()), live: Some(hub.clone()), mime: "audio/wav".into(), title: text("title"), artist: text("artist"), at: 0.0, play: true };
    let (tx, rx) = std::sync::mpsc::channel();
    c.line = Some(tx);
    c.gen += 1;
    let mine = c.gen;
    let mut mute_failed = false;
    if o["mute"].as_bool() == Some(true) && c.unmute.is_none() {
        c.unmute = mute_pc_marked(&s.data_dir);
        mute_failed = c.unmute.is_none();
    }
    drop(c);
    if mute_failed {
        log::log("warn", "cast live: could not mute the PC");
        // the panel's switch must not say "on" when it isn't
        let _ = channel.send(json!({ "muteFailed": true }));
    }
    let feed = hub.clone();
    // HibiQ's sound plays under WebView2's browser process (a grandchild of HibiQ itself would be missed)
    let web = audio::webview_pid();
    log::log("info", if web.is_some() { "cast live: listening to WebView2" } else { "cast live: WebView2 not found, listening to HibiQ" });
    let target = web.unwrap_or(std::process::id());
    let heard = hub.clone();
    let capture = audio::start_stereo(audio::Source::Process(target), move |m| heard.set_capture(m), move |b| {
        feed.push(b);
        true
    });
    let app2 = app.clone();
    std::thread::spawn(move || {
        cast::run(&d, song, rx, &|v| {
            let _ = channel.send(v);
        });
        drop(capture); // the speaker is done: stop listening at once
        // the speaker stopped or was lost: put the PC's mute back, unless a newer cast took over
        if shell(&app2).cast.lock().unwrap().gen == mine {
            end_pc_mute(&app2);
        }
    });
    Ok(())
}

/// the PC's own speakers on or off during a live cast (the Cast panel's choice)
#[tauri::command]
async fn cast_pc_mute(app: AppHandle, on: bool) -> bool {
    let s = shell(&app);
    if on {
        // the lock is held only to look and to store; the slow audio call runs without it
        let (go, gen) = {
            let c = s.cast.lock().unwrap();
            (c.unmute.is_none() && c.line.is_some(), c.gen)
        };
        if !go {
            return true;
        }
        let dir = s.data_dir.clone();
        let muted = tauri::async_runtime::spawn_blocking(move || mute_pc_marked(&dir)).await.ok().flatten();
        let Some(m) = muted else { return false }; // the PC could not be muted
        let mut c = s.cast.lock().unwrap();
        if c.unmute.is_none() && c.line.is_some() && c.gen == gen {
            c.unmute = Some(m);
        } else {
            // the cast ended, or another request got there first, while the mute ran: put it back
            drop(c);
            unmute_pc_marked(&s.data_dir, m);
        }
        true
    } else {
        let m = s.cast.lock().unwrap().unmute.take();
        if let Some(m) = m {
            let dir = s.data_dir.clone();
            let _ = tauri::async_runtime::spawn_blocking(move || unmute_pc_marked(&dir, m)).await;
        }
        true
    }
}

#[tauri::command]
async fn cast_cmd(app: AppHandle, cmd: String, value: Option<f64>) {
    let s = shell(&app);
    let mut c = s.cast.lock().unwrap();
    let v = value.filter(|v| v.is_finite()).unwrap_or(0.0);
    let m = match cmd.as_str() {
        "play" => cast::Cmd::Play,
        "pause" => cast::Cmd::Pause,
        "seek" => cast::Cmd::Seek(v),
        "volume" => cast::Cmd::Volume(v),
        "stop" => cast::Cmd::Stop,
        _ => return,
    };
    if let Some(l) = &c.line {
        let _ = l.send(m);
    }
    if cmd == "stop" {
        c.line = None;
        if let Some(m) = c.unmute.take() {
            unmute_pc_marked(&s.data_dir, m);
        }
    }
}

#[tauri::command]
async fn audio_stop(app: AppHandle, id: u32) {
    // an id that is already gone (stopped twice, or cleared by a reload) is fine: nothing to do. The
    // capture is dropped after the lock is released.
    let gone = shell(&app).audio.lock().unwrap().remove(&id);
    drop(gone);
}

/// Tests only (HIBIQ_TEST_HOOKS=1): click a tray menu item, then read back what the tray shows.
#[tauri::command]
async fn test_tray(app: AppHandle, id: String) -> Value {
    if test_var("HIBIQ_TEST_HOOKS").as_deref() != Some("1") {
        return Value::Null;
    }
    if id == "key:show" {
        toggle_main(&app); // what the show and hide shortcut runs
    } else if !id.is_empty() {
        on_menu(&app, &id);
    }
    let s = shell(&app);
    let p = s.prefs.lock().unwrap().clone();
    json!({ "awake": display::awake(), "login": app.autolaunch().is_enabled().unwrap_or(false), "closeToTray": p.close_to_tray, "mini": app.get_webview_window("mini").is_some(), "styles": s.styles.lock().unwrap().list.len(), "pcMuted": audio::pc_muted() })
}

/// download a style package; the page hears how many bytes are in
#[tauri::command]
async fn pack_get(app: AppHandle, id: String, channel: Channel<Value>) -> Result<(), String> {
    let mut told = std::time::Instant::now();
    let r = packs::get(&id, |n| {
        if told.elapsed() > Duration::from_millis(80) {
            told = std::time::Instant::now();
            let _ = channel.send(json!(n));
        }
    })
    .await;
    if let Err(e) = &r {
        log::log("warn", &format!("style package {id}: {e}"));
    }
    broadcast_packs(&app);
    r
}

/// the packages as they are now: a page that was reloaded (Restart HibiQ after a download, or the crash
/// reload) would otherwise go by the list baked into the window when it opened
#[tauri::command]
fn pack_state() -> Value {
    packs::state()
}

#[tauri::command]
async fn pack_drop(app: AppHandle, id: String) {
    packs::drop(&id).await;
    broadcast_packs(&app);
}

#[tauri::command]
async fn migration_done(app: AppHandle) {
    let s = shell(&app);
    if s.migration.lock().unwrap().take().is_some() {
        let _ = std::fs::write(s.data_dir.join(migrate::MARKER), "{\"done\":true}");
        log::log("info", "settings moved over from the Electron build");
    }
}

// ---------- what Chromium's page does itself and WebKit's cannot ----------
/// the folders the listener picked in this run or an earlier one: only files inside them are ever read
fn picked_file(app: &AppHandle) -> PathBuf {
    shell(app).data_dir.join("folders.json")
}
fn picked(app: &AppHandle) -> HashMap<String, PathBuf> {
    std::fs::read(picked_file(app)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

/// ask for a folder and remember it under `id`; the folder's name, or None when the listener cancelled
#[tauri::command]
async fn folder_pick(app: AppHandle, id: String) -> Option<String> {
    let id: String = id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').take(40).collect();
    let a = app.clone();
    let dir = tauri::async_runtime::spawn_blocking(move || a.dialog().file().blocking_pick_folder()).await.ok()??.into_path().ok()?;
    let name = dir.file_name()?.to_string_lossy().into_owned();
    let mut all = picked(&app);
    all.insert(id, dir);
    std::fs::write(picked_file(&app), serde_json::to_vec(&all).ok()?).ok()?;
    Some(name)
}

/// the files in a remembered folder: path inside it, size and time; at most 5000, five levels deep
#[tauri::command]
async fn folder_list(app: AppHandle, id: String) -> Option<Value> {
    let root = picked(&app).remove(&id)?;
    let mut out = vec![];
    let mut todo = vec![(root.clone(), 0)];
    while let Some((dir, depth)) = todo.pop() {
        for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            let (Ok(m), p) = (e.metadata(), e.path()) else { continue };
            if e.file_name().to_string_lossy().starts_with('.') || out.len() >= 5000 {
                continue;
            }
            if m.is_dir() {
                if depth < 5 {
                    todo.push((p, depth + 1));
                }
            } else if let Ok(rel) = p.strip_prefix(&root) {
                let t = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
                out.push(json!({ "path": rel.to_string_lossy(), "size": m.len(), "at": t }));
            }
        }
    }
    Some(json!({ "name": root.file_name().map(|n| n.to_string_lossy().into_owned()), "files": out }))
}

/// one file of a remembered folder. A path that leads out of the folder (.., a link) is refused
#[tauri::command]
async fn folder_read(app: AppHandle, id: String, path: String) -> Result<tauri::ipc::Response, String> {
    let root = picked(&app).remove(&id).and_then(|r| r.canonicalize().ok()).ok_or("no folder")?;
    let file = root.join(path).canonicalize().map_err(|_| "no file")?;
    if !file.starts_with(&root) || file.metadata().map_or(true, |m| !m.is_file() || m.len() > 500 << 20) {
        return Err("not in the folder".into());
    }
    std::fs::read(file).map(tauri::ipc::Response::new).map_err(|e| e.to_string())
}

#[tauri::command]
async fn folder_forget(app: AppHandle, id: String) {
    let mut all = picked(&app);
    if all.remove(&id).is_some() {
        let _ = std::fs::write(picked_file(&app), serde_json::to_vec(&all).unwrap_or_default());
    }
}

/// { charging, level } where the page cannot ask by itself; None without a battery
#[tauri::command]
async fn battery() -> Option<Value> {
    display::battery().map(|(charging, level)| json!({ "charging": charging, "level": level }))
}

// ---------- start ----------
/// stands in for a moment while the exe's own files are wrapped (packs::Files)
struct NoFiles;
impl<R: tauri::Runtime> tauri::Assets<R> for NoFiles {
    fn get(&self, _: &tauri::utils::assets::AssetKey) -> Option<std::borrow::Cow<'_, [u8]>> {
        None
    }
    fn iter(&self) -> Box<tauri::utils::assets::AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }
    fn csp_hashes(&self, _: &tauri::utils::assets::AssetKey) -> Box<dyn Iterator<Item = tauri::utils::assets::CspHash<'_>> + '_> {
        Box::new(std::iter::empty())
    }
}

/// once: HibiQ did not close, it went to the tray. A Mac shows it in the Dock, so nothing needs saying
#[cfg(windows)]
fn tray_note(app: &AppHandle) {
    use tauri_plugin_notification::NotificationExt;
    let s = shell(app);
    if std::mem::replace(&mut s.prefs.lock().unwrap().tray_note, true) {
        return;
    }
    s.save();
    let _ = app.notification().builder().title("HibiQ is in the tray").body("Click its icon to open it again. Right-click it to quit.").show();
}
#[cfg(not(windows))]
fn tray_note(_: &AppHandle) {}

fn main() {
    log::mark_start();
    // tests and portable runs pass a throwaway data folder (like Electron's --user-data-dir)
    let custom = std::env::var_os("HIBIQ_DATA_DIR").map(PathBuf::from);

    let mut context = tauri::generate_context!();
    // before anything opens them; a test run has its own folder and never touches these
    let adopted = if custom.is_none() { migrate::adopt_folders(&context.config().identifier) } else { Vec::new() };
    let pack_list = context.assets().get(&"packs.json".into()).map(|b| b.into_owned());
    let own = context.set_assets(Box::new(NoFiles));
    context.set_assets(Box::new(packs::Files(own)));

    let mut builder = tauri::Builder::default();
    if custom.is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)));
    }
    #[cfg(feature = "updater")]
    {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    #[cfg(windows)]
    {
        builder = builder.plugin(tauri_plugin_notification::init());
    }
    let app = builder
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--tray"])))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            np_subscribe, np_unsubscribe, np_cmd, win_mini, win_mini_pin, win_expand, win_ctl, web_cache, ytm_search, ytm_radio, ytm_list, uninstall, deezer, yt_link, yt_refresh,
            shell_styles, log_line, log_tail, display_info, shell_prefs, shell_set_prefs, file_save, file_open, shell_events, audio_start,
            audio_stop, window_ready, pack_get, pack_drop, pack_state, migration_done, test_tray, cast_find, cast_file, cast_start, cast_live, cast_pc_mute, cast_cmd,
            folder_pick, folder_list, folder_read, folder_forget, battery
        ])
        .setup(move |app| {
            let handle = app.handle().clone();
            let data_dir = custom.clone().unwrap_or_else(|| app.path().app_data_dir().expect("app data dir"));
            let _ = std::fs::create_dir_all(&data_dir);
            log::init(&data_dir);
            adopted.iter().for_each(|m| log::log("info", m));
            restore_pc_mute(&data_dir);
            // a test may bring the packages from a folder; they are checked the same way
            let from = custom.as_ref().and_then(|_| std::env::var("HIBIQ_PACKS").ok());
            packs::open(pack_list.clone(), data_dir.join("packs"), from);
            let prefs_file = data_dir.join("shell.json");

            // first start after the Electron build: bring its settings over (from a copy)
            let mut migration = None;
            if !data_dir.join(migrate::MARKER).exists() {
                if let Some(src) = migrate::electron_dir() {
                    migrate::copy_shell_prefs(&src, &prefs_file);
                    let scratch = std::env::temp_dir().join(format!("hibiq-migrate-{}", std::process::id()));
                    match migrate::read_local_storage(&src, &scratch) {
                        Ok(Some(map)) => migration = Some(serde_json::to_string(&map).unwrap_or_else(|_| "null".into())),
                        Ok(None) => {
                            let _ = std::fs::write(data_dir.join(migrate::MARKER), "{\"done\":true,\"nothing\":true}");
                        }
                        Err(e) => log::log("warn", &format!("settings move: {e}")),
                    }
                }
            }

            #[cfg(target_os = "macos")]
            {
                migration = migration.or_else(os::watch::settings);
            }

            let p = prefs::load(&prefs_file);
            let keep_awake = p.keep_awake;
            app.manage(Shell {
                webview_dir: custom.as_ref().map(|d| d.join("webview")),
                data_dir,
                prefs_file,
                prefs: Mutex::new(p),
                styles: Mutex::new(Styles { list: vec![], current: String::new() }),
                events: Mutex::default(),
                bridge: bridge::Bridge::new(std::env::var("HIBIQ_BRIDGE_APP").unwrap_or_default()),
                hotkey_ok: Mutex::default(),
                quitting: AtomicBool::new(false),
                leaving: AtomicBool::new(false),
                reopening: AtomicBool::new(false),
                audio: Mutex::default(),
                audio_id: AtomicU32::new(0),
                migration: Mutex::new(migration),
                logged: AtomicU32::new(0),
                resting: Mutex::default(),
                tray: Mutex::new(None),
                move_gen: AtomicU64::new(0),
                display_sig: Mutex::new(String::new()),
                cast: Mutex::default(),
            });
            log::log("info", &format!("start {} tauri {}", app.package_info().version, os::NAME));
            log::at("setup start");
            // --tray: start hidden, no window until the tray asks for one
            if !std::env::args().any(|a| a == "--tray") {
                create_main(&handle);
            }
            log::at("after create_main");
            #[cfg(target_os = "macos")]
            os::watch::start(handle.clone());
            #[cfg(target_os = "macos")]
            match app_menu(&handle).and_then(|m| handle.set_menu(m)) {
                Ok(_) => {}
                Err(e) => log::log("error", &format!("app menu: {e}")),
            }
            build_tray(&handle);
            log::at("after tray");
            apply_hotkeys(&handle);
            log::at("after hotkeys");
            if keep_awake {
                display::keep_awake(true);
            }
            if std::env::var_os("HIBIQ_STARTUP_TRACE").is_some() {
                // start-up probe only (tests/rounds/r311-3-startup.mjs): logs each time the main thread answers more
                // than 30 ms late, sampled every 16 ms for the first 2.5 s. Round 3 saw none
                let h = app.handle().clone();
                std::thread::spawn(move || {
                    let t0 = std::time::Instant::now();
                    while t0.elapsed() < Duration::from_millis(2500) {
                        let sent = std::time::Instant::now();
                        let (tx, rx) = std::sync::mpsc::channel();
                        if h.run_on_main_thread(move || { let _ = tx.send(()); }).is_err() { return }
                        let _ = rx.recv();
                        let late = sent.elapsed().as_millis();
                        if late > 30 {
                            log::at(&format!("main thread late {late}ms (asked at t+{}ms)", log::since_start() - late));
                        }
                        std::thread::sleep(Duration::from_millis(16));
                    }
                });
            }
            page::keep_cache_small(handle.clone());
            watch_displays(handle);
            Ok(())
        })
        .build(context)
        .expect("error while building HibiQ");

    app.run(|app, ev| match ev {
        RunEvent::WindowEvent { label, event, .. } => match event {
            WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                if label == "mini" && matches!(event, WindowEvent::Moved(_)) {
                    mini_moved(app);
                }
                // minimized: the page rests (no frames drawn) until the window comes back
                if matches!(event, WindowEvent::Resized(_)) {
                    if let Some(w) = app.get_webview_window(&label) {
                        let min = w.is_minimized().unwrap_or(false);
                        let s = shell(app);
                        let mut rest = s.resting.lock().unwrap();
                        if rest.contains(&label) != min {
                            if min { rest.insert(label.clone()); } else { rest.remove(&label); }
                            // the page puts up its resting cover before it stops drawing, and plays
                            // the cover away once it is drawn again (src/ui/RestCover.tsx)
                            if min {
                                // the page gets a moment to paint its cover first: whatever it last drew is the
                                // first frame seen on restore, and that must be the black window, not the app
                                send_to(app, &label, "shell", json!({ "type": "rest" }));
                                let (a, l) = (app.clone(), label.clone());
                                std::thread::spawn(move || {
                                    std::thread::sleep(std::time::Duration::from_millis(180));
                                    if shell(&a).resting.lock().unwrap().contains(&l) {
                                        if let Some(w) = a.get_webview_window(&l) { page::show_page(&w, false); }
                                    }
                                });
                            } else {
                                page::show_page(&w, true);
                                send_to(app, &label, "shell", json!({ "type": "wake" }));
                            }
                        }
                    }
                }
                // each window learns which display it is on, a moment after it settles
                let (app, label) = (app.clone(), label.clone());
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(150));
                    if let Some(w) = app.get_webview_window(&label) {
                        push_display(&w);
                    }
                });
            }
            WindowEvent::Destroyed => {
                let s = shell(app);
                s.events.lock().unwrap().remove(&label);
                s.bridge.unsubscribe(&label);
                if label == "main" {
                    for (l, w) in app.webview_windows() {
                        if l == "mini" || l.starts_with("display-") {
                            let _ = w.destroy();
                        }
                    }
                    s.audio.lock().unwrap().clear();
                    if s.reopening.load(Ordering::SeqCst) {
                        // a moment later, when the old window has left the list
                        let app = app.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(Duration::from_millis(300));
                            let a = app.clone();
                            let _ = app.run_on_main_thread(move || {
                                show_main(&a);
                                shell(&a).reopening.store(false, Ordering::SeqCst);
                            });
                        });
                        return;
                    }
                    let (to_tray, quitting) = (s.prefs.lock().unwrap().close_to_tray, s.quitting.load(Ordering::SeqCst));
                    // the page is gone (and its memory with it); HibiQ waits in the tray
                    if !to_tray || quitting {
                        s.quitting.store(true, Ordering::SeqCst);
                        app.exit(0);
                    } else {
                        tray_note(app);
                    }
                }
                if label == "mini" || label.starts_with("display-") {
                    build_tray(app);
                }
            }
            _ => {}
        },
        RunEvent::ExitRequested { code, api, .. } => {
            let s = shell(app);
            let stays = s.reopening.load(Ordering::SeqCst) || s.prefs.lock().unwrap().close_to_tray;
            if code.is_none() && stays && !s.quitting.load(Ordering::SeqCst) {
                api.prevent_exit();
            }
        }
        // a click on the Dock icon with no window open
        #[cfg(target_os = "macos")]
        // a click in the Dock always means the main window, also while the mini player is open
        RunEvent::Reopen { .. } => show_main(app),
        RunEvent::Exit => {
            let s = shell(app);
            if s.leaving.load(Ordering::SeqCst) {
                run_uninstaller();
            }
            s.bridge.stop();
            // closing HibiQ stops the speaker too: give the goodbye a moment to leave
            if let Some(l) = s.cast.lock().unwrap().line.take() {
                let _ = l.send(cast::Cmd::Stop);
                std::thread::sleep(Duration::from_millis(350));
            }
            // never leave the PC muted after a live cast
            end_pc_mute(app);
            display::keep_awake(false);
            let _ = app.global_shortcut().unregister_all();
        }
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn external_links() {
        assert_eq!(may_open_external("http://127.0.0.1:5173/"), cfg!(debug_assertions)); // the dev server only
        assert!(may_open_external("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
        assert!(!may_open_external("https://www.youtube.com/watch?v=dQw4w9WgXcQ&x=1"));
        assert!(may_open_external("spotify:search:a%20b"));
        assert!(!may_open_external("https://evil.example/"));
        assert!(may_open_external("https://openmoji.org/")); // the credits' own links, and only those
        assert!(may_open_external("https://www.instagram.com/reel/Dgv7RoERUvP/"));
        assert!(!may_open_external("https://www.instagram.com/"));
        assert!(!may_open_external("https://www.instagram.com/reel/other/"));
        assert!(!may_open_external("http://127.0.0.1:/x"));
    }
    #[test]
    fn hotkeys_none_only_in_a_test_run() {
        assert!(hotkeys_off(Some("none"), true));
        assert!(!hotkeys_off(Some("none"), false)); // no HIBIQ_DATA_DIR: the real shortcuts stay
        assert!(!hotkeys_off(Some("CommandOrControl+Alt+Shift"), true));
        assert!(!hotkeys_off(None, true));
    }
    #[test]
    fn player_frames_only() {
        let ok = |u: &str| is_player_frame(&u.parse().unwrap());
        assert!(ok("https://www.youtube.com/embed/fHI8X4OXluQ?origin=x"));
        for bad in ["https://www.youtube.com/watch?v=x", "http://www.youtube.com/embed/x", "https://evil.example/embed/x", "https://www.youtube.com.evil.example/embed/x"] {
            assert!(!ok(bad), "{bad}");
        }
    }
    #[test]
    fn hotkey_modifiers_swap() {
        assert_eq!(swapped_key("CommandOrControl+Alt+KeyG", None), if cfg!(target_os = "macos") { "Control+Alt+KeyG" } else { "CommandOrControl+Alt+KeyG" });
        assert_eq!(swapped_key("CommandOrControl+Alt+KeyG", Some("CommandOrControl+Alt+Shift")), "CommandOrControl+Alt+Shift+KeyG");
    }
    #[test]
    fn a_reload_stops_only_that_windows_captures() {
        let mut m: HashMap<u32, (String, &str)> = HashMap::new();
        m.insert(1, ("main".into(), "a"));
        m.insert(2, ("main".into(), "b"));
        m.insert(3, ("mini".into(), "c"));
        let mut gone = take_owned(&mut m, "main");
        gone.sort();
        assert_eq!(gone, ["a", "b"]);
        assert_eq!(m.len(), 1);
        assert!(take_owned(&mut m, "main").is_empty()); // again: nothing, no error
        assert!(m.contains_key(&3));
    }
    fn scratch(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("hibiq-mute-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    #[test]
    fn marker_is_written_before_the_mute() {
        let dir = scratch("ok");
        let seen = std::cell::Cell::new(false);
        let got = mute_marked_with(&dir, |before| {
            let m = audio::PcMute { device: "dev".into(), was: true };
            assert!(before(&m));
            seen.set(dir.join(MUTE_MARKER).exists()); // the mute would happen here
            Some(m)
        });
        assert!(got.is_some());
        assert!(seen.get());
        let back: audio::PcMute = serde_json::from_str(&std::fs::read_to_string(dir.join(MUTE_MARKER)).unwrap()).unwrap();
        assert!(back.was && back.device == "dev");
        let _ = std::fs::remove_dir_all(dir);
    }
    #[test]
    fn no_mute_when_the_marker_cannot_be_written() {
        let dir = scratch("bad").join("missing-folder"); // writing here fails
        let muted = std::cell::Cell::new(false);
        let got = mute_marked_with(&dir, |before| {
            let m = audio::PcMute { device: "dev".into(), was: false };
            if !before(&m) {
                return None; // as audio::mute_pc does: no mute
            }
            muted.set(true);
            Some(m)
        });
        assert!(got.is_none());
        assert!(!muted.get());
    }
    #[test]
    fn names() {
        assert_eq!(safe_name("My: song.LRC", "lrc"), "My  song.lrc"); // same as Electron
        assert_eq!(safe_name("", "json"), "hibiq.json");
    }
}
