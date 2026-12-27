//! What the Mac's players play. `nowplaying.js` runs in Apple's `osascript`, which the system still answers since macOS
//! 15.4; Spotify and Music are also asked themselves. Commands go the same way, one short
//! script each, on a thread of their own so that a slow player never holds the next sample up.
use super::sample;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const SCRIPT: &str = include_str!("nowplaying.js");
/// no line for this long: the script hangs (a player that does not answer) and is started again
const SILENT: Duration = Duration::from_secs(8);
/// the Mac may be asking the owner whether HibiQ may talk to the player: starting again would ask twice
const ASKING: Duration = Duration::from_secs(120);
const SPOTIFY: &str = "com.spotify.client";
const MUSIC: &str = "com.apple.Music";

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn jxa(script: &str) -> Command {
    let mut c = Command::new("/usr/bin/osascript");
    c.args(["-l", "JavaScript", "-e", script]).stdin(Stdio::null()).stderr(Stdio::null());
    c
}

struct Script(Child);
impl Drop for Script {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn start(lines: Sender<Value>) -> std::io::Result<Script> {
    let mut c = jxa(SCRIPT).stdout(Stdio::piped()).spawn()?;
    let out = c.stdout.take();
    std::thread::spawn(move || {
        for l in out.into_iter().flat_map(|o| BufReader::new(o).lines()).map_while(Result::ok) {
            if let Ok(v) = serde_json::from_str(&l) {
                if lines.send(v).is_err() {
                    return;
                }
            }
        }
    });
    Ok(Script(c))
}

/// one command as a script. Spotify and Music take it themselves; anything else through MediaRemote, which goes to
/// whoever plays. Every value is a number or one of our own words: nothing from outside is ever put into a script.
fn script_for(app: &str, c: &Value) -> Option<String> {
    let cmd = c["cmd"].as_str()?;
    if app == SPOTIFY || app == MUSIC {
        let sp = app == SPOTIFY;
        let body = match cmd {
            "play" => "a.play()".to_string(),
            "pause" => "a.pause()".into(),
            "toggle" => "a.playpause()".into(),
            "next" => "a.nextTrack()".into(),
            "prev" => "a.previousTrack()".into(),
            "seek" => format!("a.playerPosition = {}", c["ms"].as_f64()? / 1000.0),
            "volume" => format!("a.soundVolume = {}", (c["value"].as_f64()?.clamp(0.0, 1.0) * 100.0).round()),
            "shuffle" => format!("a.{} = {}", if sp { "shuffling" } else { "shuffleEnabled" }, c["on"].as_bool()?),
            "repeat" if sp => format!("a.repeating = {}", c["mode"].as_str()? != "none"),
            "repeat" => format!("a.songRepeat = '{}'", match c["mode"].as_str()? { "track" => "one", "list" => "all", _ => "off" }),
            _ => return None,
        };
        return Some(format!("const a = Application('{app}'); if (a.running()) {{ {body} }}"));
    }
    let send = |n: u32| format!("$.MRMediaRemoteSendCommand({n}, $())");
    let body = match cmd {
        "play" => send(0),
        "pause" => send(1),
        "toggle" => send(2),
        "next" => send(4),
        "prev" => send(5),
        "seek" => format!("$.MRMediaRemoteSetElapsedTime({})", c["ms"].as_f64()? / 1000.0),
        _ => return None,
    };
    Some(format!("ObjC.import('Foundation'); $.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/MediaRemote.framework/').load; ObjC.bindFunction('MRMediaRemoteSendCommand', ['bool', ['int', 'id']]); ObjC.bindFunction('MRMediaRemoteSetElapsedTime', ['void', ['double']]); {body}"))
}

/// did it work; None when the player never answered (it may still do as it was told, so nothing is sent twice)
fn run_script(s: &str) -> Option<bool> {
    let Ok(mut kid) = jxa(s).stdout(Stdio::null()).spawn() else { return Some(false) };
    // a player that hangs must not hold up every command after this one
    for _ in 0..250 {
        match kid.try_wait() {
            Ok(Some(s)) => return Some(s.success()),
            Ok(None) => std::thread::sleep(Duration::from_millis(20)),
            Err(_) => break,
        }
    }
    let _ = kid.kill();
    let _ = kid.wait();
    None
}

/// HibiQ is about to play a song itself: Spotify and Music fade out and pause, and get their volume back so they are not
/// silent when the listener presses play there again. Another player is paused.
fn hush(players: &[(String, Option<f64>)]) -> bool {
    let mut ok = true;
    for (app, vol) in players {
        ok &= match vol {
            Some(v) if app == SPOTIFY || app == MUSIC => {
                let v = (v.clamp(0.0, 1.0) * 100.0).round();
                run_script(&format!("const a = Application('{app}'); if (a.running()) {{ try {{ for (let i = 9; i >= 0; i--) {{ a.soundVolume = {v} * i / 10; delay(0.05) }} a.pause() }} finally {{ a.soundVolume = {v} }} }}")) == Some(true)
            }
            _ => script_for(app, &json!({ "cmd": "pause" })).is_some_and(|s| run_script(&s) == Some(true)),
        };
    }
    ok
}

enum Job {
    One(String, Value),
    Hush(Vec<(String, Option<f64>)>),
}

pub fn run(only: String, cmds: Receiver<Value>, emit: impl Fn(&str)) {
    let (tx, lines) = channel::<Value>();
    let mut script = start(tx.clone());
    if let Err(e) = &script {
        crate::log::log("error", &format!("now playing: {e}"));
        emit(&json!({ "ok": false, "error": "osascript" }).to_string());
    }
    let (jobs, work) = channel::<Job>();
    std::thread::spawn(move || {
        for j in work {
            let ok = match &j {
                // refused by the owner: the system's own way still reaches it
                Job::One(app, c) => match script_for(app, c).map(|s| run_script(&s)) {
                    Some(Some(false)) => script_for("", c).is_some_and(|s| run_script(&s) == Some(true)),
                    done => done == Some(Some(true)),
                },
                Job::Hush(p) => hush(p),
            };
            if !ok {
                crate::log::log("warn", "a command did not reach the player");
            }
        }
    });
    let (mut last_app, mut sample, mut heard, mut patience) = (String::new(), Value::Null, Instant::now(), SILENT);
    let mut loud = 1.0; // the volume to go back to after a mute
    loop {
        // commands first: they wait 60 ms at the longest
        match cmds.recv_timeout(Duration::from_millis(60)) {
            Ok(c) => {
                let name = c["cmd"].as_str().unwrap_or_default().to_string();
                let job = if name == "hush" {
                    let on = sample["players"].as_array().into_iter().flatten().filter(|p| p["playing"].as_bool() == Some(true) && sample::wanted(p["app"].as_str().unwrap_or_default(), &only));
                    Job::Hush(on.map(|p| (p["app"].as_str().unwrap_or_default().to_string(), p["volume"].as_f64())).collect())
                } else if name == "mute" {
                    // neither player has a mute of its own
                    Job::One(last_app.clone(), json!({ "cmd": "volume", "value": if c["on"] == true { 0.0 } else { loud } }))
                } else {
                    Job::One(last_app.clone(), c)
                };
                let _ = jobs.send(job);
                emit(&json!({ "ack": name }).to_string());
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return, // nobody listens any more
        }
        while let Ok(v) = lines.try_recv() {
            heard = Instant::now();
            if let Some(n) = v["note"].as_str() {
                crate::log::log("info", &format!("now playing: {n}"));
                if n.starts_with("asking") {
                    patience = ASKING;
                }
                continue;
            }
            patience = SILENT;
            let l = sample::line(&v, &only, &last_app, now_ms());
            if let Some(a) = l["appId"].as_str() {
                last_app = a.to_string();
            }
            if let Some(v) = l["volume"].as_f64().filter(|v| *v > 0.0) {
                loud = v;
            }
            emit(&l.to_string());
            sample = v;
        }
        if heard.elapsed() > patience {
            heard = Instant::now();
            crate::log::log("warn", "now playing: no answer, starting again");
            script = start(tx.clone());
        }
        let _ = &script;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scripts_hold_only_our_own_words() {
        assert_eq!(script_for(SPOTIFY, &json!({ "cmd": "seek", "ms": 1500 })).unwrap(), "const a = Application('com.spotify.client'); if (a.running()) { a.playerPosition = 1.5 }");
        assert!(script_for("com.google.Chrome", &json!({ "cmd": "next" })).unwrap().contains("SendCommand(4,"));
        assert!(script_for("x'); evil('", &json!({ "cmd": "pause" })).is_some_and(|s| !s.contains("evil")));
        assert_eq!(script_for("com.google.Chrome", &json!({ "cmd": "volume", "value": 0.5 })), None);
    }
    /// on a Mac runner: osascript starts, answers in our shape and ends when dropped
    #[test]
    fn the_script_answers() {
        let (tx, rx) = channel();
        let s = start(tx).expect("osascript");
        let v = rx.recv_timeout(Duration::from_secs(20)).expect("a line within 20 s");
        assert!(v["players"].is_array() || v["note"].is_string(), "{v}");
        drop(s);
    }
}
