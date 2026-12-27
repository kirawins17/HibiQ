// Small persisted shell prefs (shell.json, same shape as the Electron build's).
use crate::snap::{mini_size, Rect};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::path::PathBuf;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Mini {
    pub size: String,
    pub opacity: f64,
    pub snap: bool,
}

impl Default for Mini {
    fn default() -> Self {
        Mini { size: "medium".into(), opacity: 0.9, snap: true }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Prefs {
    pub keep_awake: bool,
    pub mini_bounds: Option<Rect>,
    pub close_to_tray: bool,
    pub tray_note: bool,
    pub hotkeys: bool,
    #[serde(deserialize_with = "lenient_mini")]
    pub mini: Mini,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mini_pinned: Option<bool>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

impl Default for Prefs {
    fn default() -> Self {
        Prefs { keep_awake: false, mini_bounds: None, close_to_tray: true, tray_note: false, hotkeys: true, mini: Mini::default(), mini_pinned: None, extra: Map::new() }
    }
}

fn lenient_mini<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Mini, D::Error> {
    Ok(clean_mini(&Value::deserialize(d)?, &Mini::default()))
}

/// shell prefs the page may change; anything else in a patch is ignored
pub fn clean_mini(m: &Value, base: &Mini) -> Mini {
    let size = m.get("size").and_then(Value::as_str).filter(|s| mini_size(s).is_some()).map_or(base.size.clone(), str::to_string);
    let opacity = m.get("opacity").and_then(Value::as_f64).filter(|v| v.is_finite()).map_or(base.opacity, |v| v.clamp(0.3, 1.0));
    let snap = m.get("snap").and_then(Value::as_bool).unwrap_or(base.snap);
    Mini { size, opacity, snap }
}

pub fn load(path: &PathBuf) -> Prefs {
    std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

pub fn save(path: &PathBuf, p: &Prefs) {
    // a read-only profile just doesn't remember
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    // write beside it, then rename over it: a crash never leaves a half-written file
    let mut tmp = path.clone().into_os_string();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    if std::fs::write(&tmp, serde_json::to_string(p).unwrap_or_default()).is_ok() {
        if std::fs::rename(&tmp, path).is_err() {
            let _ = std::fs::remove_file(&tmp);
        }
    } else {
        let _ = std::fs::remove_file(&tmp);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_electron_prefs() {
        let p: Prefs = serde_json::from_str(r#"{"keepAwake":true,"miniBounds":{"x":1,"y":2,"width":420,"height":96},"mini":{"size":"huge","opacity":5},"miniPinned":false,"other":1}"#).unwrap();
        assert!(p.keep_awake && p.close_to_tray && p.hotkeys);
        assert_eq!(p.mini, Mini { size: "medium".into(), opacity: 1.0, snap: true });
        assert_eq!(p.mini_pinned, Some(false));
        assert!(serde_json::to_string(&p).unwrap().contains("\"other\":1"));
    }
    #[test]
    fn saves_through_a_temp_file() {
        let dir = std::env::temp_dir().join(format!("hibiq-prefs-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("shell.json");
        let mut p = Prefs::default();
        p.keep_awake = true;
        save(&path, &p);
        assert!(load(&path).keep_awake);
        // a leftover half-written temp file from a crash is replaced, and the real file stays whole
        std::fs::write(dir.join("shell.json.tmp"), "{\"keepAw").unwrap();
        p.keep_awake = false;
        save(&path, &p);
        assert!(!load(&path).keep_awake);
        assert!(!dir.join("shell.json.tmp").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
