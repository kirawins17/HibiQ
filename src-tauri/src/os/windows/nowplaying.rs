// What other apps are playing, read inside HibiQ itself (3.16; it was a PowerShell child, about 75 MB).
// Windows media controls (SMTC): whichever player is playing (Spotify, a browser, Apple Music, Media
// Player...). One JSON line on every change plus a 2 s heartbeat, in the same shape tools/smtc-bridge.ps1
// wrote, and the same fixed verbs (already checked by bridge::sanitize). No network access.
use base64::Engine;
use serde_json::{json, Map, Value};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use windows::core::{Interface, HSTRING, PWSTR};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionMediaProperties as Props, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Media::MediaPlaybackAutoRepeatMode;
use windows::Storage::Streams::DataReader;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Media::Audio::{eMultimedia, eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};

const INTERVAL: Duration = Duration::from_millis(200);
const HEARTBEAT: Duration = Duration::from_secs(2);

/// Friendly names and the process-name token used to find the player's audio session.
const APPS: [(&str, &str, &str); 15] = [
    ("spotify", "Spotify", "spotify"), ("zunemusic", "Media Player", "Microsoft.Media.Player"),
    ("applemusic", "Apple Music", "AppleMusic"), ("msedge", "Edge", "msedge"), ("chrome", "Chrome", "chrome"),
    ("firefox", "Firefox", "firefox"), ("brave", "Brave", "brave"), ("opera", "Opera", "opera"), ("vlc", "VLC", "vlc"),
    ("foobar", "foobar2000", "foobar2000"), ("tidal", "TIDAL", "tidal"), ("deezer", "Deezer", "deezer"),
    ("amazon", "Amazon Music", "amazon"), ("qobuz", "Qobuz", "qobuz"), ("youtube music", "YouTube Music", "youtube music"),
];

pub struct AppInfo {
    pub name: String,
    pub proc: String,
}

pub fn app_info(id: &str) -> AppInfo {
    let low = id.to_lowercase();
    if let Some((_, name, proc)) = APPS.iter().find(|(m, ..)| low.contains(m)) {
        return AppInfo { name: name.to_string(), proc: proc.to_string() };
    }
    let bare = if low.ends_with(".exe") { &id[..id.len() - 4] } else { id };
    let tok = bare.split(['_', '!', '\\']).next().unwrap_or(bare).to_string();
    AppInfo { name: tok.clone(), proc: tok }
}

/// HibiQ's own sound (the YouTube player, Drive's video) also shows up in Windows as a player: never
/// follow it, or Drive's engine sound would read as the song.
pub fn is_own(id: &str) -> bool {
    let l = id.to_lowercase();
    l.contains("hibiq") || l.starts_with("msedgewebview2")
}

fn wanted(id: &str, only: &str) -> bool {
    !is_own(id) && (only.is_empty() || id.to_lowercase().contains(&only.to_lowercase()))
}

fn playing(s: &Session) -> bool {
    s.GetPlaybackInfo().and_then(|p| p.PlaybackStatus()).map(|x| x == Status::Playing).unwrap_or(false)
}

/// between songs a player says Changing for a moment; that does not end a pin
fn holds(s: &Session) -> bool {
    s.GetPlaybackInfo().and_then(|p| p.PlaybackStatus()).map(|x| x == Status::Playing || x == Status::Changing).unwrap_or(false)
}

/// "repick": the playing app after the followed one, in Windows' order; None with fewer than two
fn next_playing(on: &[String], cur: Option<&str>) -> Option<String> {
    let mut ids: Vec<&str> = Vec::new();
    for id in on {
        if !ids.contains(&id.as_str()) {
            ids.push(id);
        }
    }
    if ids.len() < 2 {
        return None;
    }
    let i = cur.and_then(|c| ids.iter().position(|x| *x == c)).map_or(0, |i| i + 1);
    Some(ids[i % ids.len()].to_string())
}

fn id_of(s: &Session) -> String {
    s.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default()
}

/// A web page with no cover still gets a picture from the browser: its own 256 px PNG logo. Never
/// show that as the album (the page then looks the song up, as before 3.16 when browsers gave none).
fn is_browser(id: &str) -> bool {
    let l = id.to_lowercase();
    ["chrome", "msedge", "brave", "opera", "firefox", "vivaldi"].iter().any(|b| l.contains(b))
}

fn is_app_icon(png: &[u8]) -> bool {
    png.len() > 24 && png.starts_with(b"\x89PNG") && png[16..20] == 256u32.to_be_bytes() && png[20..24] == 256u32.to_be_bytes()
}

// ---------- per-app volume (Core Audio sessions on the default output) ----------

fn proc_name(pid: u32) -> Option<String> {
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 520];
        let mut n = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut n).is_ok();
        let _ = CloseHandle(h);
        if !ok {
            return None;
        }
        let path = String::from_utf16_lossy(&buf[..n as usize]);
        let file = path.rsplit('\\').next()?.to_string();
        Some(file.strip_suffix(".exe").or_else(|| file.strip_suffix(".EXE")).unwrap_or(&file).to_string())
    }
}

fn volumes(token: &str) -> Vec<ISimpleAudioVolume> {
    let mut out = Vec::new();
    if token.is_empty() {
        return out;
    }
    let tok = token.to_lowercase();
    unsafe {
        let Ok(en) = CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) else { return out };
        let Ok(dev) = en.GetDefaultAudioEndpoint(eRender, eMultimedia) else { return out };
        let Ok(mgr) = dev.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { return out };
        let Ok(list) = mgr.GetSessionEnumerator() else { return out };
        for i in 0..list.GetCount().unwrap_or(0) {
            let Ok(s) = list.GetSession(i) else { continue };
            let Ok(s2) = s.cast::<IAudioSessionControl2>() else { continue };
            let pid = s2.GetProcessId().unwrap_or(0);
            if pid == 0 {
                continue;
            }
            let Some(name) = proc_name(pid) else { continue };
            let name = name.to_lowercase();
            // HibiQ itself plays through msedgewebview2: turning Edge down must not turn HibiQ down
            if name.starts_with("msedgewebview2") || !name.contains(&tok) {
                continue;
            }
            if let Ok(v) = s.cast::<ISimpleAudioVolume>() {
                out.push(v);
            }
        }
    }
    out
}

/// (volume 0..1, muted) of the player's first audio session, None before it has one
fn get_volume(token: &str) -> Option<(f32, bool)> {
    let v = volumes(token).into_iter().next()?;
    unsafe { Some((v.GetMasterVolume().ok()?, v.GetMute().ok()?.as_bool())) }
}

fn set_volume(token: &str, vol: f32) -> usize {
    let all = volumes(token);
    for v in &all {
        unsafe {
            let _ = v.SetMasterVolume(vol.clamp(0.0, 1.0), std::ptr::null());
        }
    }
    all.len()
}

fn set_mute(token: &str, on: bool) -> usize {
    let all = volumes(token);
    for v in &all {
        unsafe {
            let _ = v.SetMute(on, std::ptr::null());
        }
    }
    all.len()
}

// ---------- the worker ----------

struct Worker {
    mgr: Manager,
    only: String,
    last_id: Option<String>,
    /// chosen with "repick"; dropped when that app stops playing or goes away
    pin: Option<String>,
    /// how many different apps play now, for the line's playingApps
    playing_apps: usize,
    last_track: String,
    art: Option<String>,
    art_at: Instant,
    vol: Option<(f32, bool)>,
    vol_at: Option<Instant>,
}

impl Worker {
    fn pick(&mut self) -> windows::core::Result<Option<Session>> {
        let all: Vec<Session> = self.mgr.GetSessions()?.into_iter().filter(|s| wanted(&id_of(s), &self.only)).collect();
        self.playing_apps = all.iter().filter(|s| playing(s)).map(id_of).collect::<std::collections::HashSet<_>>().len();
        if all.is_empty() {
            return Ok(None);
        }
        if let Some(p) = &self.pin {
            match all.iter().find(|s| &id_of(s) == p) {
                Some(s) if holds(s) => return Ok(Some(s.clone())),
                _ => self.pin = None,
            }
        }
        let cur = self.mgr.GetCurrentSession().ok().map(|s| id_of(&s));
        let on: Vec<&Session> = all.iter().filter(|s| playing(s)).collect();
        if !on.is_empty() {
            let pref = on.iter().find(|s| cur.as_deref() == Some(id_of(s).as_str()));
            return Ok(Some((*pref.unwrap_or(&on[0])).clone()));
        }
        // nothing playing: stay with the one we followed, so pausing doesn't jump to another app
        if let Some(last) = &self.last_id {
            if let Some(s) = all.iter().find(|s| &id_of(s) == last) {
                return Ok(Some(s.clone()));
            }
        }
        if let Some(c) = &cur {
            if let Some(s) = all.iter().find(|s| &id_of(s) == c) {
                return Ok(Some(s.clone()));
            }
        }
        Ok(all.into_iter().next())
    }

    fn art_of(props: &Props, browser: bool) -> Option<String> {
        let stream = props.Thumbnail().ok()?.OpenReadAsync().ok()?.join().ok()?;
        let size = stream.Size().ok()? as u32;
        if size == 0 || size > 8 << 20 {
            return None;
        }
        let kind = stream.ContentType().map(|h| h.to_string()).unwrap_or_default();
        let r = DataReader::CreateDataReader(&stream).ok()?;
        let n = r.LoadAsync(size).ok()?.join().ok()?;
        let mut buf = vec![0u8; n as usize];
        r.ReadBytes(&mut buf).ok()?;
        if browser && is_app_icon(&buf) {
            return None;
        }
        let kind = if kind.is_empty() { "image/jpeg".into() } else { kind };
        Some(format!("data:{kind};base64,{}", base64::engine::general_purpose::STANDARD.encode(buf)))
    }

    /// The state line (without `now`), and the session it describes.
    fn read(&mut self) -> windows::core::Result<(Map<String, Value>, Option<(Session, AppInfo)>)> {
        let Some(s) = self.pick()? else {
            return Ok((json!({ "ok": true, "app": false }).as_object().cloned().unwrap_or_default(), None));
        };
        let id = id_of(&s);
        self.last_id = Some(id.clone());
        let info = app_info(&id);
        let props = s.TryGetMediaPropertiesAsync()?.join()?;
        let tl = s.GetTimelineProperties()?;
        let pb = s.GetPlaybackInfo()?;
        let ctl = pb.Controls()?;
        let text = |h: windows::core::Result<HSTRING>| h.map(|x| x.to_string()).unwrap_or_default();
        let (title, artist, album) = (text(props.Title()), text(props.Artist()), text(props.AlbumTitle()));
        let key = format!("{id}|{title}|{artist}|{album}");
        if key != self.last_track {
            self.last_track = key;
            self.art = Self::art_of(&props, is_browser(&id));
            self.art_at = Instant::now();
        } else if self.art.is_none() && self.art_at.elapsed() > Duration::from_secs(2) {
            // some players (Edge, YouTube Music) publish the cover after the title
            self.art = Self::art_of(&props, is_browser(&id));
            self.art_at = Instant::now();
        }
        if self.vol_at.is_none_or(|t| t.elapsed() > Duration::from_millis(400)) {
            self.vol = get_volume(&info.proc);
            self.vol_at = Some(Instant::now());
        }
        let status = pb.PlaybackStatus()?;
        let status_name = match status.0 { 0 => "Closed", 1 => "Opened", 2 => "Changing", 3 => "Stopped", 4 => "Playing", 5 => "Paused", _ => "Unknown" };
        let rate = pb.PlaybackRate().and_then(|r| r.Value()).ok().filter(|r| *r != 0.0).unwrap_or(1.0);
        let shuffle = pb.IsShuffleActive().and_then(|r| r.Value()).ok();
        let repeat = pb.AutoRepeatMode().and_then(|r| r.Value()).ok().map(|m| match m {
            MediaPlaybackAutoRepeatMode::Track => "track",
            MediaPlaybackAutoRepeatMode::List => "list",
            _ => "none",
        });
        let ms = |ticks: i64| (ticks as f64 / 10_000.0).round() as i64;
        let start = tl.StartTime().map(|t| t.Duration).unwrap_or(0);
        let end = tl.EndTime().map(|t| t.Duration).unwrap_or(0);
        // DateTime counts 100 ns from 1601
        let updated = tl.LastUpdatedTime().map(|t| ms(t.UniversalTime - 116_444_736_000_000_000)).unwrap_or(0);
        let b = |r: windows::core::Result<bool>| r.unwrap_or(false);
        let out = json!({
            "ok": true, "app": true, "appId": id, "appName": info.name,
            "title": title, "artist": artist, "album": album, "albumArtist": text(props.AlbumArtist()),
            "playing": status == Status::Playing, "status": status_name, "rate": rate, "playingApps": self.playing_apps,
            "shuffle": shuffle, "repeat": repeat,
            "positionMs": ms(tl.Position().map(|t| t.Duration).unwrap_or(0)), "durationMs": ms(end - start), "updatedAt": updated,
            "controls": { "play": b(ctl.IsPlayEnabled()), "pause": b(ctl.IsPauseEnabled()), "next": b(ctl.IsNextEnabled()), "prev": b(ctl.IsPreviousEnabled()),
                "seek": b(ctl.IsPlaybackPositionEnabled()), "shuffle": b(ctl.IsShuffleEnabled()), "repeat": b(ctl.IsRepeatEnabled()) },
            "volume": self.vol.map(|v| (v.0 as f64 * 1000.0).round() / 1000.0), "muted": self.vol.map(|v| v.1),
            "art": self.art,
        });
        Ok((out.as_object().cloned().unwrap_or_default(), Some((s, info))))
    }

    /// HibiQ is about to play a song itself: fade out and pause every other player, then put each one's
    /// volume back so it is not silent when the owner presses play there again.
    fn hush(&self) -> &'static str {
        let Ok(list) = self.mgr.GetSessions() else { return "ok" };
        let others: Vec<Session> = list.into_iter().filter(|s| wanted(&id_of(s), &self.only) && playing(s)).collect();
        let fades: Vec<(Session, String, Option<f32>)> = others
            .into_iter()
            .map(|s| {
                let p = app_info(&id_of(&s)).proc;
                let v = get_volume(&p).map(|x| x.0);
                (s, p, v)
            })
            .collect();
        if fades.is_empty() {
            return "ok";
        }
        for step in (0..=11).rev() {
            for (_, p, v) in &fades {
                if let Some(v) = v {
                    set_volume(p, v * (step as f32 / 12.0).powf(1.4));
                }
            }
            std::thread::sleep(Duration::from_millis(70));
        }
        for (s, ..) in &fades {
            let _ = s.TryPauseAsync().and_then(|op| op.join());
        }
        std::thread::sleep(Duration::from_millis(350));
        for (_, p, v) in &fades {
            if let Some(v) = v {
                set_volume(p, *v);
            }
        }
        "ok"
    }

    /// Follow the next app that is playing. Nothing in any app changes.
    fn repick(&mut self) -> &'static str {
        let Ok(list) = self.mgr.GetSessions() else { return "refused" };
        let on: Vec<String> = list.into_iter().filter(|s| wanted(&id_of(s), &self.only) && playing(s)).map(|s| id_of(&s)).collect();
        match next_playing(&on, self.last_id.as_deref()) {
            Some(id) => {
                self.pin = Some(id);
                "ok"
            }
            None => "refused",
        }
    }

    fn command(&mut self, c: &Value, cur: Option<&(Session, AppInfo)>) -> &'static str {
        let cmd = c.get("cmd").and_then(Value::as_str).unwrap_or("");
        if cmd == "hush" {
            return self.hush();
        }
        if cmd == "repick" {
            return self.repick();
        }
        let Some((s, info)) = cur else { return "no-session" };
        let ask = |r: windows::core::Result<windows_future::IAsyncOperation<bool>>| r.and_then(|op| op.join()).unwrap_or(false);
        let ok = match cmd {
            "play" => ask(s.TryPlayAsync()),
            "pause" => ask(s.TryPauseAsync()),
            "toggle" => ask(s.TryTogglePlayPauseAsync()),
            "next" => ask(s.TrySkipNextAsync()),
            "prev" => ask(s.TrySkipPreviousAsync()),
            "seek" => ask(s.TryChangePlaybackPositionAsync(c.get("ms").and_then(Value::as_i64).unwrap_or(0).max(0) * 10_000)),
            "shuffle" => ask(s.TryChangeShuffleActiveAsync(c.get("on").and_then(Value::as_bool).unwrap_or(false))),
            "repeat" => ask(s.TryChangeAutoRepeatModeAsync(match c.get("mode").and_then(Value::as_str) {
                Some("track") => MediaPlaybackAutoRepeatMode::Track,
                Some("list") => MediaPlaybackAutoRepeatMode::List,
                _ => MediaPlaybackAutoRepeatMode::None,
            })),
            "volume" => set_volume(&info.proc, c.get("value").and_then(Value::as_f64).unwrap_or(0.0) as f32) > 0,
            "mute" => set_mute(&info.proc, c.get("on").and_then(Value::as_bool).unwrap_or(false)) > 0,
            _ => return "unknown-command",
        };
        if ok { "ok" } else { "refused" }
    }
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Runs until `cmds` is closed (the bridge stopped). `emit` gets every line.
pub fn run(only: String, cmds: Receiver<Value>, emit: impl Fn(&str)) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    // the manager can be missing for a moment at sign-in: say so and try again
    let mgr = loop {
        match Manager::RequestAsync().and_then(|op| op.join()) {
            Ok(m) => break m,
            Err(e) => {
                emit(&json!({ "ok": false, "error": e.message() }).to_string());
                match cmds.recv_timeout(HEARTBEAT) {
                    Err(RecvTimeoutError::Disconnected) => return,
                    _ => continue,
                }
            }
        }
    };
    let mut w = Worker { mgr, only, last_id: None, pin: None, playing_apps: 0, last_track: String::new(), art: None, art_at: Instant::now(), vol: None, vol_at: None };
    let mut last_key = String::new();
    let mut last_beat: Option<Instant> = None;
    let mut fresh = false;
    loop {
        let (mut out, cur) = match w.read() {
            Ok(x) => x,
            Err(e) => (json!({ "ok": false, "error": e.message() }).as_object().cloned().unwrap_or_default(), None),
        };
        let key: String = out.iter().filter(|(k, _)| *k != "art" && *k != "controls").map(|(k, v)| format!("{k}={v}")).collect::<Vec<_>>().join(";");
        if fresh || key != last_key || last_beat.is_none_or(|t| t.elapsed() > HEARTBEAT) {
            out.insert("now".into(), json!(now_ms()));
            emit(&Value::Object(out).to_string());
            last_key = key;
            last_beat = Some(Instant::now());
            fresh = false;
        }
        // wait for the next look, answering a command at once when one comes
        match cmds.recv_timeout(INTERVAL) {
            Ok(c) => {
                let res = w.command(&c, cur.as_ref());
                emit(&json!({ "ack": res }).to_string());
                w.vol_at = None; // read the volume again right after a change
                fresh = true; // and send a fresh state line
                while let Ok(c) = cmds.try_recv() {
                    let res = w.command(&c, cur.as_ref());
                    emit(&json!({ "ack": res }).to_string());
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{app_info, is_app_icon, is_browser, is_own, next_playing, wanted};
    #[test]
    fn names() {
        assert_eq!(app_info("Spotify.exe").name, "Spotify");
        assert_eq!(app_info("MSEdge").proc, "msedge");
        assert_eq!(app_info("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic").name, "Media Player");
        assert_eq!(app_info("SomePlayer.exe").name, "SomePlayer");
        assert_eq!(app_info("Foo_abc!App").proc, "Foo");
    }
    #[test]
    fn browser_logo_is_not_a_cover() {
        let png = |w: u32, h: u32| [b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".as_slice(), &w.to_be_bytes(), &h.to_be_bytes(), &[8, 6, 0, 0, 0]].concat();
        assert!(is_app_icon(&png(256, 256)));
        assert!(!is_app_icon(&png(300, 300)));
        assert!(!is_app_icon(b"\xff\xd8\xff\xe0 a jpeg cover of some length"));
        assert!(is_browser("chrome.exe") && is_browser("MSEdge") && !is_browser("Spotify.exe"));
    }
    #[test]
    fn never_itself() {
        assert!(is_own("app.hibiq.desktop"));
        assert!(is_own("msedgewebview2.exe"));
        assert!(is_own("HibiQ"));
        assert!(!wanted("hibiq.exe", ""));
        assert!(wanted("Spotify.exe", ""));
        assert!(!wanted("Spotify.exe", "no-such-player"));
        assert!(wanted("Spotify.exe", "spot"));
    }
    #[test]
    fn repick_goes_round() {
        let on = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let three = on(&["Spotify.exe", "chrome", "chrome", "vlc"]);
        assert_eq!(next_playing(&three, Some("Spotify.exe")).as_deref(), Some("chrome"));
        assert_eq!(next_playing(&three, Some("chrome")).as_deref(), Some("vlc"));
        assert_eq!(next_playing(&three, Some("vlc")).as_deref(), Some("Spotify.exe"));
        assert_eq!(next_playing(&three, Some("gone")).as_deref(), Some("Spotify.exe"));
        assert_eq!(next_playing(&on(&["Spotify.exe", "Spotify.exe"]), Some("Spotify.exe")), None);
        assert_eq!(next_playing(&on(&["Spotify.exe"]), None), None);
    }
}
