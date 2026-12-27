// One-time move from the Electron build: its localStorage (settings, YouTube key, queue, hamster,
// styles) lived in %APPDATA%\glow-lyrics\Local Storage\leveldb under the glow://app origin, and the
// shell prefs in %APPDATA%\glow-lyrics\shell.json. The leveldb folder is copied to a temp folder
// first and only the copy is opened; the Electron profile is never written to.
use serde_json::{Map, Value};
use std::fs;
use std::path::{Path, PathBuf};

const ORIGIN_PREFIX: &[u8] = b"_glow://app\x00";
pub const MARKER: &str = "migrated-from-electron.json";

pub fn electron_dir() -> Option<PathBuf> {
    if let Some(p) = crate::test_var("HIBIQ_MIGRATE_FROM") {
        return Some(PathBuf::from(p));
    }
    std::env::var_os("APPDATA").map(|a| PathBuf::from(a).join("glow-lyrics"))
}

/// The app's id until 3.19, so the name of its data folders in %APPDATA% and %LOCALAPPDATA%.
const OLD_ID: &str = "app.glowlyrics.desktop";

/// 3.19 took HibiQ's own name for its data folders. The old folder is moved, not copied (settings, the web profile with
/// its keys, downloaded styles), and only when there is no new one yet. If something still holds a file in it, it is copied.
pub fn adopt_folders(new_id: &str) -> Vec<String> {
    ["APPDATA", "LOCALAPPDATA"].iter().filter_map(std::env::var_os).filter_map(|base| adopt(&PathBuf::from(base), new_id)).collect()
}

fn adopt(base: &Path, new_id: &str) -> Option<String> {
    let (old, new) = (base.join(OLD_ID), base.join(new_id));
    if !old.is_dir() || new.exists() {
        return None;
    }
    for _ in 0..10 {
        if fs::rename(&old, &new).is_ok() {
            return Some(format!("data folder moved to {new_id}"));
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    // copied beside it first, so a copy cut short is never taken for the real folder
    let part = base.join(format!("{new_id}.part"));
    let _ = fs::remove_dir_all(&part);
    match copy_all(&old, &part).and_then(|_| fs::rename(&part, &new)) {
        Ok(()) => Some(format!("data folder copied to {new_id}, the old one was in use")),
        Err(e) => {
            let _ = fs::remove_dir_all(&part);
            Some(format!("data folder could not be moved: {e}"))
        }
    }
}

fn copy_all(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let at = to.join(e.file_name());
        if e.file_type()?.is_dir() {
            copy_all(&e.path(), &at)?;
        } else if let Err(x) = fs::copy(e.path(), &at) {
            // Chromium's own lock files cannot be read while it runs, and hold nothing
            if !matches!(e.file_name().to_str(), Some("LOCK" | "lockfile")) {
                return Err(x);
            }
        }
    }
    Ok(())
}

/// Chromium's localStorage strings: a leading 0 means UTF-16LE, 1 means Latin-1.
fn decode(b: &[u8]) -> Option<String> {
    match b.split_first()? {
        (0, rest) if rest.len() % 2 == 0 => {
            let u: Vec<u16> = rest.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
            String::from_utf16(&u).ok()
        }
        (1, rest) => Some(rest.iter().map(|&c| c as char).collect()),
        _ => None,
    }
}

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let name = e.file_name();
        if name == "LOCK" || !e.file_type()?.is_file() {
            continue;
        }
        fs::copy(e.path(), to.join(&name))?;
    }
    Ok(())
}

/// Key/values to restore, read from a copy of the Electron profile. None when there is nothing to do.
pub fn read_local_storage(src: &Path, scratch: &Path) -> Result<Option<Map<String, Value>>, String> {
    let ldb = src.join("Local Storage").join("leveldb");
    if !ldb.is_dir() {
        return Ok(None);
    }
    let _ = fs::remove_dir_all(scratch);
    copy_dir(&ldb, scratch).map_err(|e| format!("copy: {e}"))?;
    let opts = rusty_leveldb::Options { create_if_missing: false, ..Default::default() };
    let result = (|| {
        let mut db = rusty_leveldb::DB::open(scratch, opts).map_err(|e| format!("open: {e}"))?;
        let mut it = db.new_iter().map_err(|e| format!("iter: {e}"))?;
        let mut out = Map::new();
        use rusty_leveldb::LdbIterator;
        while let Some((k, v)) = it.next() {
            let Some(rest) = k.strip_prefix(ORIGIN_PREFIX) else { continue };
            if let (Some(k), Some(v)) = (decode(rest), decode(&v)) {
                out.insert(k, Value::String(v));
            }
        }
        Ok(if out.is_empty() { None } else { Some(out) })
    })();
    let _ = fs::remove_dir_all(scratch);
    result
}

/// shell.json comes over as-is the first time (our own prefs file wins if it already exists).
pub fn copy_shell_prefs(src: &Path, prefs_file: &Path) {
    let from = src.join("shell.json");
    if from.is_file() && !prefs_file.exists() {
        let _ = fs::create_dir_all(prefs_file.parent().unwrap());
        let _ = fs::copy(from, prefs_file);
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn decodes_both_encodings() {
        assert_eq!(super::decode(b"\x01abc").as_deref(), Some("abc"));
        assert_eq!(super::decode(b"\x00h\x00i\x00").as_deref(), Some("hi"));
        assert_eq!(super::decode(b"\x02x"), None);
    }
}

#[cfg(test)]
mod live {
    // HIBIQ_TEST_LDB=<an Electron profile folder> cargo test migrate::live -- --ignored --nocapture
    #[test]
    #[ignore]
    fn reads_profile() {
        let src = std::path::PathBuf::from(std::env::var("HIBIQ_TEST_LDB").unwrap());
        let r = super::read_local_storage(&src, &std::env::temp_dir().join("hibiq-ldb-test"));
        println!("{:?}", r.map(|m| m.map(|m| m.len())));
    }

    /// For install checks: every saved setting of an installed HibiQ, as name, length and a short
    /// fingerprint of the value (never the value itself), read from a copy of its WebView2 profile.
    ///   HIBIQ_DUMP_LDB="%LOCALAPPDATA%\app.glowlyrics.desktop\EBWebView\Default" cargo test --release migrate::live::dump -- --ignored --nocapture
    #[test]
    #[ignore]
    fn dump() {
        use sha2::{Digest, Sha256};
        let src = std::path::PathBuf::from(std::env::var("HIBIQ_DUMP_LDB").unwrap()).join("Local Storage").join("leveldb");
        let scratch = std::env::temp_dir().join("hibiq-ldb-dump");
        let _ = std::fs::remove_dir_all(&scratch);
        super::copy_dir(&src, &scratch).unwrap();
        let _ = std::fs::remove_file(scratch.join("LOCK"));
        let mut db = rusty_leveldb::DB::open(&scratch, rusty_leveldb::Options { create_if_missing: false, ..Default::default() }).unwrap();
        let mut it = db.new_iter().unwrap();
        use rusty_leveldb::LdbIterator;
        let mut rows = Vec::new();
        while let Some((k, v)) = it.next() {
            let Some(rest) = k.strip_prefix(b"_http://tauri.localhost\x00".as_slice()) else { continue };
            let (Some(k), Some(v)) = (super::decode(rest), super::decode(&v)) else { continue };
            let h = Sha256::digest(v.as_bytes());
            rows.push(format!("{k}\t{}\t{:02x}{:02x}{:02x}{:02x}", v.len(), h[0], h[1], h[2], h[3]));
        }
        rows.sort();
        for r in &rows {
            println!("LDB {r}");
        }
        println!("LDB-COUNT {}", rows.len());
        drop(it);
        drop(db);
        let _ = std::fs::remove_dir_all(&scratch);
    }
}
