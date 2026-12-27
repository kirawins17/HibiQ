//! For the test on a Mac runner only (tools/mac-smoke.sh). A Mac's web view has no port a test could ask, as WebView2 has
//! on Windows. So in a test run (HIBIQ_DATA_DIR) with HIBIQ_TEST_WATCH naming a file about the test's song, HibiQ writes
//! down twice a second what the player said and what the page made of it, in watch.jsonl in the test's own folder. The
//! file is data only: the script that reads the page is watch.js, built in. HibiQ's log stays free of song titles.
use serde_json::{json, Map, Value};
use std::io::Write;
use std::sync::mpsc::channel;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const LOOK: &str = include_str!("watch.js");

/// what the test's song and settings are, or nothing outside a test run
fn song() -> Option<Value> {
    serde_json::from_slice(&std::fs::read(crate::test_var("HIBIQ_TEST_WATCH")?).ok()?).ok()
}

/// the settings of someone who has used HibiQ before and follows this Mac: no opening film, no welcome
pub fn settings() -> Option<String> {
    let song = song()?;
    let mut m = Map::new();
    m.insert("hibiq.welcomed".into(), json!("1"));
    m.insert("hibiq.settings".into(), json!(json!({ "state": { "startupIntro": false }, "version": 7 }).to_string()));
    if song["demo"] != true && song["video"].is_null() {
        m.insert("hibiq.lastSource".into(), json!("desktop"));
    }
    Some(Value::Object(m).to_string())
}

pub fn start(app: AppHandle) {
    let Some(song) = song() else { return };
    let ask = format!("({LOOK})({song})");
    std::thread::spawn(move || {
        let s = crate::shell(&app);
        let Ok(mut out) = std::fs::File::create(s.data_dir.join("watch.jsonl")) else { return };
        loop {
            std::thread::sleep(Duration::from_millis(500));
            let Some(w) = app.get_webview_window("main") else { continue };
            let (tx, rx) = channel();
            let asked = w.eval_with_callback(ask.as_str(), move |r| {
                let _ = tx.send((now(), r));
            });
            let (t, page) = match asked.ok().and_then(|_| rx.recv_timeout(Duration::from_secs(5)).ok()) {
                Some((t, r)) => (t, serde_json::from_str::<String>(&r).ok().and_then(|r| serde_json::from_str(&r).ok()).unwrap_or(Value::Null)),
                None => (now(), json!("no answer")),
            };
            let mut heard: Value = s.bridge.last().and_then(|l| serde_json::from_str(&l).ok()).unwrap_or(Value::Null);
            if let Some(h) = heard.as_object_mut() {
                h.remove("art"); // a picture, much larger than all the rest
            }
            let _ = writeln!(out, "{}", json!({ "t": t, "heard": heard, "page": page }));
        }
    });
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}
