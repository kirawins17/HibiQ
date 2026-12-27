// WebView2 hooks Tauri doesn't expose: a page whose renderer crashed or hung comes back by itself
// (three times a minute, then we say so), and artwork lookups identify the app to MusicBrainz.
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Manager, WebviewWindow};
use webview2_com::Microsoft::Web::WebView2::Win32::*;
use webview2_com::{take_pwstr, ClearBrowsingDataCompletedHandler, ProcessFailedEventHandler, WebResourceRequestedEventHandler};
use windows::core::{Interface, HSTRING, PWSTR};

const ART_HOSTS: [&str; 2] = ["https://musicbrainz.org/", "https://coverartarchive.org/"];

pub fn attach(w: &WebviewWindow) {
    let win = w.clone();
    let ua = HSTRING::from(format!("HibiQ/{} (desktop lyrics app)", w.app_handle().package_info().version));
    let _ = w.with_webview(move |wv| unsafe {
        let Ok(core) = wv.controller().CoreWebView2() else { return };
        // MusicBrainz asks clients to identify themselves: a generic app id, no personal details
        for h in ART_HOSTS {
            let _ = core.AddWebResourceRequestedFilter(&HSTRING::from(format!("{h}*")), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
        }
        let mut token = Default::default();
        let _ = core.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let req = args.Request()?;
                let mut uri = PWSTR::null();
                req.Uri(&mut uri)?;
                let uri = take_pwstr(uri); // frees the string: exactly once
                if ART_HOSTS.iter().any(|h| uri.starts_with(h)) {
                    req.Headers()?.SetHeader(&HSTRING::from("User-Agent"), &ua)?;
                }
                Ok(())
            })),
            &mut token,
        );
        let times: Arc<Mutex<Vec<Instant>>> = Arc::default();
        let _ = core.add_ProcessFailed(
            &ProcessFailedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                args.ProcessFailedKind(&mut kind)?;
                let label = win.label().to_string();
                crate::log::log("error", &format!("page gone: kind {} ({label})", kind.0));
                if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED {
                    // the whole browser went away: the Destroyed handler opens a new window once this one is gone
                    if label == "main" {
                        crate::reopen_main(win.app_handle());
                    }
                    let _ = win.destroy();
                    return Ok(());
                }
                if kind != COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED && kind != COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE {
                    return Ok(()); // a frame's (embedded player's) own process: the page carries on
                }
                let now = Instant::now();
                let mut t = times.lock().unwrap();
                t.retain(|x| now.duration_since(*x) < Duration::from_secs(60));
                t.push(now);
                let w = win.clone();
                if t.len() <= 3 {
                    std::thread::spawn(move || {
                        std::thread::sleep(Duration::from_millis(400));
                        let _ = w.reload();
                    });
                } else {
                    std::thread::spawn(move || {
                        use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
                        let again = w
                            .dialog()
                            .message("Try another style, or restart HibiQ. You can save a log from the tray icon to share with support.")
                            .title("HibiQ keeps stopping")
                            .buttons(MessageDialogButtons::OkCancelCustom("Try again".into(), "Quit".into()))
                            .blocking_show();
                        if again {
                            let _ = w.reload();
                        } else {
                            w.app_handle().exit(0);
                        }
                    });
                }
                Ok(())
            })),
            &mut token,
        );
    });
}

/// Empty the engine's cache of pictures, pages and compiled code. Settings, saved lyrics and sign-ins are other
/// kinds of data and stay. Blocks until it is done, so never on the main thread.
pub fn clear_cache(w: &WebviewWindow) -> bool {
    let (tx, rx) = std::sync::mpsc::channel();
    let _ = w.with_webview(move |wv| unsafe {
        let profile = wv.controller().CoreWebView2().and_then(|c| c.cast::<ICoreWebView2_13>()).and_then(|c| c.Profile()).and_then(|p| p.cast::<ICoreWebView2Profile2>());
        let Ok(p) = profile else { return };
        let done = ClearBrowsingDataCompletedHandler::create(Box::new(move |r| {
            let _ = tx.send(r.is_ok());
            Ok(())
        }));
        let _ = p.ClearBrowsingData(COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE, &done);
    });
    rx.recv_timeout(Duration::from_secs(30)).unwrap_or(false)
}

pub fn cache_size(app: &tauri::AppHandle) -> u64 {
    fn size(p: &std::path::Path) -> u64 {
        let Ok(list) = std::fs::read_dir(p) else { return 0 };
        list.flatten().map(|e| e.metadata().map_or(0, |m| if m.is_dir() { size(&e.path()) } else { m.len() })).sum()
    }
    let Some(data) = crate::shell(app).webview_dir.clone().or_else(|| app.path().app_local_data_dir().ok()) else { return 0 };
    ["Cache", "Code Cache"].iter().map(|d| size(&data.join("EBWebView/Default").join(d))).sum()
}

const CACHE_MAX: u64 = 100 << 20;

/// A minute after the start, then every half hour: past the limit, the cache is emptied.
pub fn keep_cache_small(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(60));
        loop {
            let size = cache_size(&app);
            if size > CACHE_MAX {
                let ok = app.get_webview_window("main").is_some_and(|w| clear_cache(&w));
                crate::log::log("info", &format!("cache was {} MB, cleared: {ok}", size >> 20));
            }
            std::thread::sleep(Duration::from_secs(1800));
        }
    });
}

/// Throw out what is no longer used now (a style or a game that was just left), instead of when the engine gets
/// round to it: the low target makes it sweep, and a moment later it may use what it likes again. Then Windows takes
/// back every page of memory nothing touches; what is in use comes back by itself. The graphics process holds some
/// 200 MB from its start that it never looks at again (0.2.7: Aurora 488 MB before, 188 after, still 60 fps).
pub fn tidy(w: &WebviewWindow) {
    let level = |w: &WebviewWindow, l: COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL| {
        let _ = w.with_webview(move |wv| unsafe {
            if let Ok(core) = wv.controller().CoreWebView2().and_then(|x| x.cast::<ICoreWebView2_19>()) {
                let _ = core.SetMemoryUsageTargetLevel(l);
            }
        });
    };
    level(w, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW);
    std::thread::sleep(Duration::from_millis(900));
    // minimised meanwhile: then it stays low until it is opened again
    if !w.is_minimized().unwrap_or(false) {
        level(w, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL);
    }
    for pid in page_processes(w) {
        give_back(pid);
    }
}

/// the processes behind this window's page: its browser, graphics and pages, and no other app's
fn page_processes(w: &WebviewWindow) -> Vec<u32> {
    let (tx, rx) = std::sync::mpsc::channel();
    let _ = w.with_webview(move |wv| unsafe {
        let list = || -> windows::core::Result<Vec<u32>> {
            let env = wv.controller().CoreWebView2()?.cast::<ICoreWebView2_2>()?.Environment()?.cast::<ICoreWebView2Environment8>()?;
            let all = env.GetProcessInfos()?;
            let mut n = 0;
            all.Count(&mut n)?;
            let mut ids = Vec::new();
            for i in 0..n {
                let mut id = 0;
                all.GetValueAtIndex(i)?.ProcessId(&mut id)?;
                ids.push(id as u32);
            }
            Ok(ids)
        };
        let _ = tx.send(list().unwrap_or_default());
    });
    rx.recv_timeout(Duration::from_secs(5)).unwrap_or_default()
}

fn give_back(pid: u32) {
    use windows::Win32::{
        Foundation::CloseHandle,
        System::Threading::{OpenProcess, SetProcessWorkingSetSize, PROCESS_SET_QUOTA},
    };
    unsafe {
        if let Ok(h) = OpenProcess(PROCESS_SET_QUOTA, false, pid) {
            let _ = SetProcessWorkingSetSize(h, usize::MAX, usize::MAX); // both at the top: hand over all that is idle
            let _ = CloseHandle(h);
        }
    }
}

/// Tell WebView2 whether its page is on screen. A minimized window still counts as visible to it, so
/// without this every animation keeps drawing behind the taskbar. Hidden, the page stops its frames;
/// sound (the YouTube player) carries on.
/// Minimized, WebView2 is also asked to give back what memory it can (caches, GPU tiles); the page
/// keeps running, so the music does too.
pub fn show_page(w: &WebviewWindow, on: bool) {
    let _ = w.with_webview(move |wv| unsafe {
        let c = wv.controller();
        let _ = c.SetIsVisible(on);
        if let Ok(core) = c.CoreWebView2().and_then(|x| x.cast::<ICoreWebView2_19>()) {
            let level = if on { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW };
            let _ = core.SetMemoryUsageTargetLevel(level);
        }
    });
}
