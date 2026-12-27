// Network calls the page can't make itself: keyless YouTube Music search (InnerTube, search only,
// never audio; spaced out and backed off) and the optional YouTube account link (the owner's own
// OAuth client ID, installed-app flow with PKCE and a loopback redirect on 127.0.0.1).
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

fn client() -> &'static reqwest::Client {
    static C: OnceLock<reqwest::Client> = OnceLock::new();
    C.get_or_init(|| reqwest::Client::builder().timeout(Duration::from_secs(15)).build().expect("http client"))
}

struct Ytm {
    last: Option<Instant>,
    fails: u32,
    until: Option<Instant>,
}
static YTM: Mutex<Ytm> = Mutex::new(Ytm { last: None, fails: 0, until: None });

fn valid_params(p: &str) -> bool {
    (4..=80).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'%' | b'=' | b'-'))
}

pub async fn ytm_search(q: &str, params: Option<&str>) -> Value {
    let q = q.trim();
    if q.is_empty() {
        return Value::Null;
    }
    let query: String = q.chars().take(200).collect();
    let mut body = json!({ "context": ytm_context(), "query": query });
    if let Some(p) = params.filter(|p| valid_params(p)) {
        body["params"] = json!(p);
    }
    ytm_post("search", body).await
}

/// YouTube Music's own radio for one song (the "up next" list it plays after it): read-only, no
/// account, names and ids only. Shares the search's spacing and backoff.
pub async fn ytm_radio(video_id: &str) -> Value {
    if !valid_video_id(video_id) {
        return Value::Null;
    }
    let body = json!({ "context": ytm_context(), "videoId": video_id, "playlistId": format!("RDAMVM{video_id}"), "isAudioOnly": true });
    ytm_post("next", body).await
}

/// a playlist's id with its VL prefix, or an album page's id
fn valid_list_id(id: &str) -> bool {
    let word = |s: &str, min: usize| (min..=66).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'));
    id.strip_prefix("VL").is_some_and(|r| word(r, 10)) || id.strip_prefix("MPREb_").is_some_and(|r| word(r, 4))
}

/// one page of a public or unlisted playlist, or an album's page: titles, lengths and ids, never audio
pub async fn ytm_list(id: &str, more: Option<&str>) -> Value {
    if !valid_list_id(id) {
        return Value::Null;
    }
    let mut body = json!({ "context": ytm_context(), "browseId": id });
    if let Some(m) = more {
        if m.is_empty() || m.len() > 4000 || !m.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'%' | b'=')) {
            return Value::Null;
        }
        body = json!({ "context": ytm_context(), "continuation": m });
    }
    ytm_post("browse", body).await
}

/// the few public lookups the page makes: a search, an artist's lists, one track
fn valid_deezer(p: &str) -> bool {
    let (path, query) = p.split_once('?').unwrap_or((p, ""));
    // letters, digits and slashes only: no dots, plain or written as %2e, to climb out with. A song's name may hold any
    p.len() <= 900
        && ["search", "artist/", "track/", "chart/"].iter().any(|a| path.starts_with(a))
        && path.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'/')
        && query.bytes().all(|b| b.is_ascii_graphic() && !matches!(b, b'\\' | b'#'))
}

pub async fn deezer(path: &str) -> Value {
    if !valid_deezer(path) {
        return Value::Null;
    }
    let got = async {
        let mut r = client().get(format!("https://api.deezer.com/{path}")).timeout(Duration::from_secs(5)).send().await.ok()?;
        let mut body = Vec::new();
        while let Some(c) = r.chunk().await.ok()? {
            body.extend_from_slice(&c);
            if body.len() > 1_000_000 {
                return None;
            }
        }
        serde_json::from_slice(&body).ok()
    };
    got.await.unwrap_or(Value::Null)
}

pub fn valid_video_id(id: &str) -> bool {
    id.len() == 11 && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

fn ytm_context() -> Value {
    json!({ "client": { "clientName": "WEB_REMIX", "clientVersion": "1.20241211.01.00", "hl": "en", "gl": "US" } })
}

/// one InnerTube call, at most four a second, with a growing pause after a refusal
async fn ytm_post(path: &str, body: Value) -> Value {
    let wait = {
        let mut s = YTM.lock().unwrap();
        let now = Instant::now();
        if s.until.is_some_and(|u| now < u) {
            return Value::Null;
        }
        let next = s.last.map_or(now, |l| (l + Duration::from_millis(250)).max(now));
        s.last = Some(next);
        next - now
    };
    if !wait.is_zero() {
        tokio::time::sleep(wait).await;
    }
    let res = async {
        let r = client()
            .post(format!("https://music.youtube.com/youtubei/v1/{path}?prettyPrint=false"))
            .header("Origin", "https://music.youtube.com")
            .header("Referer", "https://music.youtube.com/")
            .json(&body)
            .timeout(Duration::from_secs(7))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !r.status().is_success() {
            return Err(r.status().as_u16().to_string());
        }
        r.json::<Value>().await.map_err(|e| e.to_string())
    }
    .await;
    let mut s = YTM.lock().unwrap();
    match res {
        Ok(v) => {
            s.fails = 0;
            v
        }
        Err(e) => {
            s.fails += 1;
            let back = (15_000u64 << (s.fails - 1).min(10)).min(600_000);
            s.until = Some(Instant::now() + Duration::from_millis(back));
            crate::log::log("info", &format!("ytm {path} failed: {e}"));
            Value::Null
        }
    }
}

// ---------- YouTube account link ----------
const SCOPE: &str = "https://www.googleapis.com/auth/youtube.readonly";

fn rand_b64(n: usize) -> String {
    let mut b = vec![0u8; n];
    getrandom::fill(&mut b).expect("random");
    URL_SAFE_NO_PAD.encode(b)
}

fn enc(s: &str) -> String {
    let mut o = String::new();
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            o.push(b as char)
        } else {
            o.push_str(&format!("%{b:02X}"))
        }
    }
    o
}

fn query_param(url: &str, key: &str) -> Option<String> {
    let q = url.split_once('?')?.1;
    q.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=').unwrap_or((kv, ""));
        (k == key).then(|| decode(v))
    })
}

fn decode(s: &str) -> String {
    fn hex(c: u8) -> Option<u8> {
        (c as char).to_digit(16).map(|d| d as u8)
    }
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' => match (b.get(i + 1).copied().and_then(hex), b.get(i + 2).copied().and_then(hex)) {
                (Some(h), Some(l)) => {
                    out.push(h * 16 + l);
                    i += 2;
                }
                _ => out.push(b'%'),
            },
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

async fn token(form: Vec<(&str, String)>) -> Result<Value, ()> {
    let r = client().post("https://oauth2.googleapis.com/token").form(&form).send().await.map_err(|_| ())?;
    r.json::<Value>().await.map_err(|_| ())
}

fn s(o: &Value, k: &str) -> Option<String> {
    o.get(k).and_then(Value::as_str).filter(|v| !v.is_empty()).map(str::to_string)
}

fn valid_client(id: &str) -> bool {
    id.strip_suffix(".apps.googleusercontent.com")
        .is_some_and(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-')))
}

/// Opens the consent page in the browser; resolves with the token response or { error }.
pub async fn link_youtube(o: &Value, open: impl FnOnce(String)) -> Value {
    let client_id = s(o, "clientId").unwrap_or_default();
    if !valid_client(&client_id) {
        return json!({ "error": "That does not look like a Google OAuth client ID." });
    }
    let secret = s(o, "clientSecret");
    let verifier = rand_b64(48);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let state = rand_b64(16);
    let Ok(server) = tiny_http::Server::http("127.0.0.1:0") else { return json!({ "error": "network" }) };
    let port = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(0);
    let redirect = format!("http://127.0.0.1:{port}/");
    let url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&code_challenge={}&code_challenge_method=S256&state={}&access_type=offline&prompt=consent",
        enc(&client_id), enc(&redirect), enc(SCOPE), challenge, state
    );
    open(url);
    // give up after 5 minutes
    let deadline = Instant::now() + Duration::from_secs(300);
    let server = std::sync::Arc::new(server);
    let req = loop {
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return json!({ "error": "timeout" });
        }
        let srv = server.clone();
        let got = tauri::async_runtime::spawn_blocking(move || srv.recv_timeout(left)).await;
        match got {
            Ok(Ok(Some(r))) => {
                // only Google's own answer carries our state: anything else that knocks on the port is turned away
                if r.url().split('?').next() == Some("/") && query_param(r.url(), "state").as_deref() == Some(state.as_str()) {
                    break r;
                }
                let _ = r.respond(tiny_http::Response::empty(400));
            }
            Ok(Ok(None)) => return json!({ "error": "timeout" }),
            _ => return json!({ "error": "network" }),
        }
    };
    let done = |req: tiny_http::Request, msg: &str| {
        let html = format!("<!doctype html><title>HibiQ</title><p style=\"font:16px system-ui;padding:2em\">{msg} You can close this tab.</p>");
        let h = tiny_http::Header::from_bytes("content-type", "text/html; charset=utf-8").unwrap();
        let _ = req.respond(tiny_http::Response::from_string(html).with_header(h));
    };
    let u = req.url().to_string();
    let code = query_param(&u, "code").filter(|c| !c.is_empty());
    let Some(code) = code else {
        done(req, "YouTube was not linked.");
        return json!({ "error": query_param(&u, "error").unwrap_or_else(|| "cancelled".into()) });
    };
    let mut form = vec![("client_id", client_id), ("code", code), ("code_verifier", verifier), ("grant_type", "authorization_code".into()), ("redirect_uri", redirect)];
    if let Some(sec) = secret {
        form.push(("client_secret", sec));
    }
    match token(form).await {
        Ok(j) if j.get("access_token").is_some() => {
            done(req, "YouTube is linked to HibiQ.");
            json!({ "access_token": j["access_token"], "refresh_token": j.get("refresh_token"), "expires_in": j.get("expires_in") })
        }
        Ok(j) => {
            done(req, "YouTube was not linked.");
            json!({ "error": j.get("error").cloned().unwrap_or(json!("token")) })
        }
        Err(()) => {
            done(req, "YouTube was not linked.");
            json!({ "error": "network" })
        }
    }
}

/// A fresh access token from the refresh token.
pub async fn refresh_youtube(o: &Value) -> Value {
    let mut form = vec![("client_id", s(o, "clientId").unwrap_or_default()), ("refresh_token", s(o, "refreshToken").unwrap_or_default()), ("grant_type", "refresh_token".into())];
    if let Some(sec) = s(o, "clientSecret") {
        form.push(("client_secret", sec));
    }
    match token(form).await {
        Ok(j) if j.get("access_token").is_some() => json!({ "access_token": j["access_token"], "expires_in": j.get("expires_in") }),
        Ok(j) => json!({ "error": j.get("error").cloned().unwrap_or(json!("token")) }),
        Err(()) => json!({ "error": "network" }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn params_and_query() {
        assert!(valid_params("EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D"));
        assert!(!valid_params("a b c d"));
        assert_eq!(query_param("/?code=4%2F0Ab&state=xyz", "code").as_deref(), Some("4/0Ab"));
        assert!(valid_client("123-abc.apps.googleusercontent.com"));
        assert!(!valid_client("evil.com"));
    }
    #[test]
    fn deezer_takes_only_known_lookups() {
        assert!(valid_deezer("search?q=daft%20punk&limit=15"));
        assert!(valid_deezer("artist/27/top?limit=10"));
        assert!(valid_deezer("chart/0/tracks?limit=30"));
        assert!(valid_deezer("search?q=...Ready%20for%20It%3F&limit=15"));
        for bad in ["artist/%2e%2e/user/2529", "user/me", "artist/../user/me", "search?q=a b", "track/1#x", "@evil.com/", ""] {
            assert!(!valid_deezer(bad), "{bad}");
        }
    }
    #[test]
    fn lists_take_only_a_playlist_or_album_id() {
        assert!(valid_list_id("VLPLzMiNMX5U5tZLRdlwoOFjU0BySP2McFZV"));
        assert!(valid_list_id("MPREb_7ltM34kr0mH"));
        for bad in ["VLWL", "PLzMiNMX5U5tZLRdlwoOFjU0BySP2McFZV", "VLPLzMi/../../x", "FEmusic_home", "MPREb_", ""] {
            assert!(!valid_list_id(bad), "{bad}");
        }
    }
    #[test]
    fn radio_takes_only_a_video_id() {
        assert!(valid_video_id("fHI8X4OXluQ"));
        assert!(valid_video_id("a-b_c-d_e-f"));
        assert!(!valid_video_id("fHI8X4OXluQx"));
        assert!(!valid_video_id("fHI8X4OXl/Q"));
        assert!(!valid_video_id(""));
    }
    #[test]
    fn decode_survives_bad_input() {
        assert_eq!(decode("%aéx"), "%aéx"); // a non-ASCII byte after % used to panic
        assert_eq!(decode("%é"), "%é");
        assert_eq!(decode("%"), "%");
        assert_eq!(decode("%4"), "%4");
        assert_eq!(decode("%zz+a"), "%zz a");
        assert_eq!(decode("a%41"), "aA");
        assert_eq!(decode("%C3%A9"), "é");
        assert_eq!(decode("日本%"), "日本%");
        assert_eq!(decode("%FF"), "\u{FFFD}");
    }
}
