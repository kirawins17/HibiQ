//! What the Mac's players say (nowplaying.js), turned into the line the page knows from Windows. No system calls here, so
//! it is tested on every system.
use serde_json::{json, Value};

const APPS: [(&str, &str); 12] = [
    ("com.spotify.client", "Spotify"),
    ("com.apple.Music", "Apple Music"),
    ("com.apple.Safari", "Safari"),
    ("com.google.Chrome", "Chrome"),
    ("com.microsoft.edgemac", "Edge"),
    ("org.mozilla.firefox", "Firefox"),
    ("com.brave.Browser", "Brave"),
    ("company.thebrowser.Browser", "Arc"),
    ("com.operasoftware.Opera", "Opera"),
    ("com.tidal.desktop", "TIDAL"),
    ("com.apple.podcasts", "Podcasts"),
    ("org.videolan.vlc", "VLC"),
];

pub fn app_name(bundle: &str) -> String {
    APPS.iter().find(|(id, _)| bundle.eq_ignore_ascii_case(id)).map(|(_, n)| n.to_string()).unwrap_or_else(|| {
        let last = bundle.rsplit('.').next().unwrap_or(bundle);
        let mut c = last.chars();
        c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
    })
}

/// HibiQ's own player shows up as playing too: under its own name, or as WebKit's helper
pub fn is_own(bundle: &str) -> bool {
    let b = bundle.to_ascii_lowercase();
    b.contains("hibiq") || b.starts_with("com.apple.webkit")
}

pub fn wanted(bundle: &str, only: &str) -> bool {
    !bundle.is_empty() && !is_own(bundle) && (only.is_empty() || bundle.to_ascii_lowercase().contains(&only.to_ascii_lowercase()))
}

/// Which of the answers to follow: one that plays, Spotify's or Music's own answer first (their position is exact), then
/// the one followed so far, so that a pause does not jump to another app.
pub fn pick<'a>(sample: &'a Value, only: &str, last: &str) -> Option<&'a Value> {
    let all: Vec<&Value> = sample["players"].as_array()?.iter().filter(|p| wanted(p["app"].as_str().unwrap_or_default(), only)).collect();
    let on = |p: &&&Value| p["playing"].as_bool() == Some(true);
    all.iter().find(on).or_else(|| all.iter().find(|p| p["app"].as_str() == Some(last))).or_else(|| all.first()).copied()
}

/// `now` is this computer's clock in ms, the same one the page reads
pub fn line(sample: &Value, only: &str, last: &str, now: u64) -> Value {
    let Some(p) = pick(sample, only, last) else { return json!({ "ok": true, "app": false, "now": now }) };
    let app = p["app"].as_str().unwrap_or_default();
    let ms = |k: &str| p[k].as_f64().filter(|v| v.is_finite() && *v >= 0.0).map(|v| (v * 1000.0).round() as i64).unwrap_or(0);
    let playing = p["playing"].as_bool() == Some(true);
    let text = |k: &str| p[k].as_str().unwrap_or_default().to_string();
    // the player's own time stamp when it gave one that makes sense, else when we asked
    let at = p["at"].as_f64().map(|v| v as u64).filter(|v| *v <= now + 1000 && now.saturating_sub(*v) < 24 * 3_600_000).unwrap_or(now);
    let seek = p["seek"].as_bool() != Some(false);
    json!({
        "ok": true, "app": true, "appId": app, "appName": app_name(app),
        "title": text("title"), "artist": text("artist"), "album": text("album"), "albumArtist": text("albumArtist"),
        "playing": playing, "status": if playing { "Playing" } else { "Paused" },
        "rate": p["rate"].as_f64().filter(|r| *r > 0.0).unwrap_or(1.0),
        "shuffle": p["shuffle"].as_bool(), "repeat": p["repeat"].as_str(),
        "positionMs": ms("position"), "durationMs": ms("duration"), "updatedAt": at, "now": now,
        "controls": { "play": true, "pause": true, "next": true, "prev": true, "seek": seek, "shuffle": p["shuffle"].is_boolean(), "repeat": p["repeat"].is_string() },
        "volume": p["volume"].as_f64(), "muted": p["volume"].as_f64().map(|v| v == 0.0),
        "art": p["art"].as_str(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sample() -> Value {
        json!({ "players": [
            { "app": "app.hibiq.desktop", "playing": true, "title": "ours" },
            { "app": "com.spotify.client", "playing": true, "title": "Song", "artist": "Artist", "position": 12.3456, "duration": 200.0, "volume": 0.5, "at": 5000 },
            { "app": "com.google.Chrome", "playing": false, "title": "Video", "position": 3.0 },
        ] })
    }
    #[test]
    fn follows_the_one_that_plays_and_never_itself() {
        let l = line(&sample(), "", "", 5200);
        assert_eq!((l["appName"].as_str(), l["positionMs"].as_i64(), l["updatedAt"].as_u64()), (Some("Spotify"), Some(12346), Some(5000)));
        assert!(is_own("com.apple.WebKit.GPU") && !is_own("com.apple.Safari"));
    }
    #[test]
    fn a_pause_stays_with_the_same_app() {
        let mut s = sample();
        s["players"][1]["playing"] = json!(false);
        assert_eq!(line(&s, "", "com.google.Chrome", 1)["appName"], "Chrome");
        assert_eq!(line(&s, "", "", 1)["playing"], false);
        assert_eq!(line(&json!({ "players": [] }), "", "", 1)["app"], false);
        assert_eq!(line(&s, "no-such-player", "", 1)["app"], false);
    }
    #[test]
    fn a_nonsense_time_stamp_is_not_believed() {
        let mut s = sample();
        s["players"][1]["at"] = json!(9_999_999_999_999u64);
        assert_eq!(line(&s, "", "", 5200)["updatedAt"], 5200);
        assert_eq!(app_name("com.example.player"), "Player");
    }
}
