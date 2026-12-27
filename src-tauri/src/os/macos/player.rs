//! The page that holds YouTube's own player (player.html), served to this Mac's own web view only: loopback, a port and a
//! path picked at random at every start, GET of that one page, and only when asked for as `localhost`. YouTube wants a web
//! address behind its player (error 153 without one), and some songs refuse a bare number for one (150), so it is a name.
use serde_json::{json, Value};
use std::sync::OnceLock;
use tiny_http::{Header, Method, Request, Response, Server};

const PAGE: &str = include_str!("player.html");
/// the app's own page: the only one the player page listens to
const APP: &str = "tauri://localhost";

struct Player {
    port: u16,
    path: String,
    token: String,
}
static PLAYER: OnceLock<Option<Player>> = OnceLock::new();

fn random() -> String {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).expect("random");
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn head(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("plain header")
}

impl Player {
    fn start() -> Result<Player, String> {
        let four = Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
        let port = four.server_addr().to_ip().map(|a| a.port()).ok_or("no port")?;
        let p = Player { port, path: format!("/player/{}", random()), token: random() };
        // `localhost` may be asked for as ::1 first: hold that door too, so that nobody else answers there
        let six = Server::http(format!("[::1]:{port}")).ok();
        for server in [Some(four), six].into_iter().flatten() {
            let (host, path, html, rules) = (p.host(), p.path.clone(), PAGE.replace("__TOKEN__", &p.token).replace("__APP__", APP), p.rules());
            std::thread::spawn(move || {
                for req in server.incoming_requests() {
                    let _ = if fits(&req, &host, &path) {
                        req.respond(
                            Response::from_string(html.clone())
                                .with_header(head("Content-Type", "text/html; charset=utf-8"))
                                .with_header(head("Content-Security-Policy", &rules))
                                // WebKit leaves the address out for a frame inside the app's page unless told to give it
                                .with_header(head("Referrer-Policy", "strict-origin-when-cross-origin"))
                                .with_header(head("X-Content-Type-Options", "nosniff"))
                                .with_header(head("Cache-Control", "no-store")),
                        )
                    } else {
                        req.respond(Response::empty(404))
                    };
                }
            });
        }
        Ok(p)
    }
    fn host(&self) -> String {
        format!("localhost:{}", self.port)
    }
    fn url(&self) -> String {
        format!("http://{}{}", self.host(), self.path)
    }
    /// YouTube's script and player, and nothing else
    fn rules(&self) -> String {
        format!("default-src 'none'; script-src 'nonce-{}' https://www.youtube.com; style-src 'unsafe-inline'; frame-src https://www.youtube.com https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'", self.token)
    }
}

/// another website that found the port would ask under its own name
fn fits(req: &Request, host: &str, path: &str) -> bool {
    let hosts: Vec<&str> = req.headers().iter().filter(|h| h.field.equiv("Host")).map(|h| h.value.as_str()).collect();
    *req.method() == Method::Get && req.url() == path && hosts == [host]
}

fn player() -> Option<&'static Player> {
    PLAYER.get_or_init(|| Player::start().map_err(|e| crate::log::log("warn", &format!("player page: {e}"))).ok()).as_ref()
}

/// what the app's page needs to reach it (shim.js); null when it could not start
pub fn info() -> Value {
    player().map_or(Value::Null, |p| json!({ "url": p.url(), "token": p.token }))
}

/// WebKit asks before a frame loads: this one page may
pub fn is_page(url: &tauri::Url) -> bool {
    player().is_some_and(|p| url.as_str() == p.url())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpStream;

    fn ask(p: &Player, method: &str, path: &str, host: &str) -> String {
        let mut s = TcpStream::connect(("127.0.0.1", p.port)).unwrap();
        s.write_all(format!("{method} {path} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n").as_bytes()).unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        out
    }
    #[test]
    fn serves_one_page_under_one_name() {
        let p = Player::start().unwrap();
        let host = p.host();
        let good = ask(&p, "GET", &p.path, &host);
        assert!(good.starts_with("HTTP/1.1 200"), "{good}");
        assert!(good.contains("Referrer-Policy: strict-origin-when-cross-origin") && good.contains("default-src 'none'"));
        assert!(good.contains(&format!("nonce=\"{}\"", p.token)) && good.contains("'tauri://localhost'") && !good.contains("__TOKEN__") && !good.contains("__APP__"));
        assert!(!good.to_lowercase().contains("access-control-allow-origin"));
        assert!(!p.url().contains(&p.token), "YouTube may be told the address, so the token stays out of it");
        let (more, number) = (format!("{}?x", p.path), format!("127.0.0.1:{}", p.port));
        for (method, path, host) in [("GET", "/", &host), ("GET", "/player/", &host), ("GET", &more, &host), ("POST", &p.path, &host), ("HEAD", &p.path, &host), ("GET", &p.path, &"evil.example".to_string()), ("GET", &p.path, &number)] {
            let r = ask(&p, method, path, host);
            assert!(r.starts_with("HTTP/1.1 404"), "{method} {path} {host}: {r}");
        }
        let q = Player::start().unwrap();
        assert!(q.path != p.path && q.token != p.token);
    }
}
