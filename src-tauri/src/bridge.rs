// Media bridge: one worker thread (os::nowplaying, in-process since 3.16; it was a PowerShell
// child) whose JSON lines fan out to subscribers. Commands are validated against a fixed allowlist
// before they reach it.
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

type Listener = Box<dyn Fn(&str) + Send + Sync>;

#[derive(Default)]
struct Inner {
    /// commands to the running worker; dropping it ends the worker
    tx: Option<Sender<Value>>,
    last: Option<String>,
    listeners: HashMap<String, Listener>,
    gen: u64, // bumps on every start/stop so stale timers and readers do nothing
}

#[derive(Clone)]
pub struct Bridge {
    inner: Arc<Mutex<Inner>>,
    app: String,
    idle_stop: Duration,
}

/// Command validation: only these verbs and argument shapes ever reach PowerShell.
pub fn sanitize(c: &Value) -> Option<Value> {
    let cmd = c.get("cmd")?.as_str()?;
    match cmd {
        "play" | "pause" | "toggle" | "next" | "prev" | "hush" | "repick" => Some(json!({ "cmd": cmd })),
        "seek" => {
            let ms = c.get("ms")?.as_f64()?;
            (ms.is_finite() && (0.0..24.0 * 3_600_000.0).contains(&ms)).then(|| json!({ "cmd": "seek", "ms": ms.round() as i64 }))
        }
        "volume" => {
            let v = c.get("value")?.as_f64()?;
            v.is_finite().then(|| json!({ "cmd": "volume", "value": v.clamp(0.0, 1.0) }))
        }
        "mute" | "shuffle" => Some(json!({ "cmd": cmd, "on": c.get("on")?.as_bool()? })),
        "repeat" => {
            let m = c.get("mode")?.as_str()?;
            ["none", "track", "list"].contains(&m).then(|| json!({ "cmd": "repeat", "mode": m }))
        }
        _ => None,
    }
}

impl Bridge {
    pub fn new(app: String) -> Self {
        Bridge { inner: Arc::default(), app, idle_stop: Duration::from_secs(5) }
    }

    fn emit(inner: &Arc<Mutex<Inner>>, gen: u64, line: &str) {
        if !line.starts_with('{') {
            return;
        }
        let mut g = inner.lock().unwrap();
        if g.gen != gen {
            return;
        }
        if !line.starts_with("{\"ack\"") {
            g.last = Some(line.to_string());
        }
        for f in g.listeners.values() {
            f(line);
        }
    }

    fn start(&self, g: &mut Inner) {
        if g.tx.is_some() {
            return;
        }
        g.gen += 1;
        let gen = g.gen;
        let (tx, rx) = channel();
        g.tx = Some(tx);
        let (inner, only) = (self.inner.clone(), self.app.clone());
        let spawned = std::thread::Builder::new().name("nowplaying".into()).spawn(move || {
            crate::os::nowplaying::run(only, rx, |line| Self::emit(&inner, gen, line));
        });
        if let Err(e) = spawned {
            crate::log::log("error", &format!("bridge start: {e}"));
            g.tx = None;
        }
    }

    /// the last line heard, for the test on a Mac (os/macos/watch.rs)
    #[cfg(target_os = "macos")]
    pub fn last(&self) -> Option<String> {
        self.inner.lock().unwrap().last.clone()
    }

    fn stop_locked(g: &mut Inner) {
        g.gen += 1;
        g.tx = None; // the worker sees its channel close and ends
        g.last = None;
    }

    pub fn stop(&self) {
        Self::stop_locked(&mut self.inner.lock().unwrap());
    }

    /// Subscribe under `key` (one per window; a reloaded page replaces its old subscription).
    pub fn subscribe(&self, key: String, f: Listener) {
        let mut g = self.inner.lock().unwrap();
        if let Some(last) = &g.last {
            f(last);
        }
        g.listeners.insert(key, f);
        self.start(&mut g);
    }

    pub fn unsubscribe(&self, key: &str) {
        let mut g = self.inner.lock().unwrap();
        if g.listeners.remove(key).is_none() || !g.listeners.is_empty() {
            return;
        }
        let gen = g.gen;
        let (inner, wait) = (self.inner.clone(), self.idle_stop);
        std::thread::spawn(move || {
            std::thread::sleep(wait);
            let mut g = inner.lock().unwrap();
            if g.gen == gen && g.listeners.is_empty() {
                Self::stop_locked(&mut g);
            }
        });
    }

    /// Validate and forward a command. False when rejected.
    pub fn command(&self, raw: &Value) -> bool {
        let Some(c) = sanitize(raw) else { return false };
        let g = self.inner.lock().unwrap();
        g.tx.as_ref().is_some_and(|t| t.send(c).is_ok())
    }
}

#[cfg(test)]
mod tests {
    use super::sanitize;
    use serde_json::json;
    #[test]
    fn allowlist() {
        assert_eq!(sanitize(&json!({"cmd":"play","x":1})), Some(json!({"cmd":"play"})));
        assert_eq!(sanitize(&json!({"cmd":"seek","ms":1200.4})), Some(json!({"cmd":"seek","ms":1200})));
        assert_eq!(sanitize(&json!({"cmd":"seek","ms":-1})), None);
        assert_eq!(sanitize(&json!({"cmd":"volume","value":3})), Some(json!({"cmd":"volume","value":1.0})));
        assert_eq!(sanitize(&json!({"cmd":"repeat","mode":"all"})), None);
        assert_eq!(sanitize(&json!({"cmd":"hush","app":"x"})), Some(json!({"cmd":"hush"})));
        assert_eq!(sanitize(&json!({"cmd":"repick","id":"x"})), Some(json!({"cmd":"repick"})));
        assert_eq!(sanitize(&json!({"cmd":"rm"})), None);
    }
}
