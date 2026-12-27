//! Google Cast. Finds speakers with one mDNS question, asks the chosen one to open Google's standard
//! media player, and lends it, from a small server on this PC, either the listener's own music file
//! that is playing, or (3.9, approved by the owner) what HibiQ plays right now, live: the PC's own
//! sound as Windows hands it to the speakers, the way Chrome's "Cast tab" does. Nothing is downloaded
//! or taken from YouTube, and nothing is written to disk; the live sound only passes through memory.
//!
//! What is exposed while casting: one file or one live stream, at a random path, on this PC's address
//! on the speaker's network, answered only to the speaker itself. Nothing listens before or after.
use native_tls::TlsConnector;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{self, Cursor, Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream, ToSocketAddrs, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::atomic::AtomicU64;
use std::sync::mpsc::{Receiver, SyncSender, TryRecvError};
use std::sync::Mutex;
use std::sync::Arc;
use std::time::{Duration, Instant};

const NS_CONN: &str = "urn:x-cast:com.google.cast.tp.connection";
const NS_BEAT: &str = "urn:x-cast:com.google.cast.tp.heartbeat";
const NS_RECV: &str = "urn:x-cast:com.google.cast.receiver";
const NS_MEDIA: &str = "urn:x-cast:com.google.cast.media";
/// Google's default media receiver: plays a plain audio address, no account
const PLAYER: &str = "CC1AD845";
const ME: &str = "sender-hibiq";
const MAX_FRAME: usize = 256 * 1024;

// ---------- finding speakers ----------
#[derive(Clone, Debug, PartialEq)]
pub struct Device {
    pub id: String,
    pub name: String,
    pub model: String,
    pub addr: SocketAddr,
}

fn read_name(b: &[u8], mut at: usize) -> Option<(String, usize)> {
    let mut out = String::new();
    let mut end = None;
    for _ in 0..64 {
        let n = *b.get(at)? as usize;
        if n == 0 {
            return Some((out, end.unwrap_or(at + 1)));
        }
        if n & 0xc0 == 0xc0 {
            end.get_or_insert(at + 2);
            at = (n & 0x3f) << 8 | *b.get(at + 1)? as usize;
            continue;
        }
        if !out.is_empty() {
            out.push('.');
        }
        out.push_str(&String::from_utf8_lossy(b.get(at + 1..at + 1 + n)?));
        at += 1 + n;
    }
    None // a loop of pointers
}

/// the speakers named in one mDNS answer; `from` is who sent it
pub fn parse_answer(b: &[u8], from: IpAddr) -> Option<Vec<Device>> {
    let u16_at = |i: usize| Some((*b.get(i)? as usize) << 8 | *b.get(i + 1)? as usize);
    let mut at = 12;
    for _ in 0..u16_at(4)? {
        at = read_name(b, at)?.1 + 4;
    }
    let mut ports: HashMap<String, u16> = HashMap::new();
    let mut texts: HashMap<String, HashMap<String, String>> = HashMap::new();
    for _ in 0..(u16_at(6)? + u16_at(8)? + u16_at(10)?).min(200) {
        let (name, p) = read_name(b, at)?;
        let (kind, len) = (u16_at(p)?, u16_at(p + 8)?);
        let data = b.get(p + 10..p + 10 + len)?;
        at = p + 10 + len;
        if !name.ends_with("_googlecast._tcp.local") {
            continue;
        }
        if kind == 33 && len > 6 {
            ports.insert(name, (data[4] as u16) << 8 | data[5] as u16);
        } else if kind == 16 {
            let mut i = 0;
            let t = texts.entry(name).or_default();
            while i < data.len() {
                let n = data[i] as usize;
                let Some(s) = data.get(i + 1..i + 1 + n) else { break };
                if let Some((k, v)) = String::from_utf8_lossy(s).split_once('=') {
                    t.insert(k.to_string(), v.to_string());
                }
                i += 1 + n;
            }
        }
    }
    let device = |(inst, t): (String, HashMap<String, String>)| {
        let name = t.get("fn").filter(|n| !n.is_empty())?.chars().take(80).collect();
        let addr = SocketAddr::new(from, ports.get(&inst).copied().unwrap_or(8009));
        Some(Device { id: t.get("id").cloned().unwrap_or(inst), name, model: t.get("md").cloned().unwrap_or_default(), addr })
    };
    Some(texts.into_iter().filter_map(device).collect())
}

fn my_addresses() -> Vec<Ipv4Addr> {
    let mut out: Vec<Ipv4Addr> = Vec::new();
    // the usual route out; connecting a UDP socket sends nothing
    if let Ok(s) = UdpSocket::bind("0.0.0.0:0") {
        if s.connect("224.0.0.251:5353").is_ok() {
            if let Ok(SocketAddr::V4(a)) = s.local_addr() {
                out.push(*a.ip());
            }
        }
    }
    if let Ok(list) = (std::env::var("COMPUTERNAME").unwrap_or_default().as_str(), 0).to_socket_addrs() {
        out.extend(list.filter_map(|a| if let SocketAddr::V4(a) = a { Some(*a.ip()) } else { None }));
    }
    out.retain(|a| !a.is_loopback() && !a.is_unspecified());
    out.sort();
    out.dedup();
    out
}

/// asks the network and listens for a moment
pub fn find() -> Vec<Device> {
    // tests point this at a pretend speaker, and then nothing real is ever asked
    if let Some(t) = crate::test_var("HIBIQ_TEST_CAST") {
        let addr = t.parse().ok().filter(|a: &SocketAddr| a.ip().is_loopback());
        return addr.map(|addr| Device { id: "test".into(), name: "Test speaker".into(), model: "Pretend".into(), addr }).into_iter().collect();
    }
    let mut q = vec![0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
    for p in ["_googlecast", "_tcp", "local"] {
        q.push(p.len() as u8);
        q.extend(p.as_bytes());
    }
    q.extend([0, 0, 12, 0x80, 1]); // PTR, "answer me directly"
    let open = |ip: Ipv4Addr| {
        let s = socket2::Socket::new(socket2::Domain::IPV4, socket2::Type::DGRAM, None).ok()?;
        s.bind(&SocketAddr::from((ip, 0)).into()).ok()?;
        s.set_multicast_if_v4(&ip).ok()?;
        let s: UdpSocket = s.into();
        s.set_read_timeout(Some(Duration::from_millis(60))).ok()?;
        Some(s)
    };
    let socks: Vec<UdpSocket> = my_addresses().into_iter().filter_map(open).collect();
    let mut found: HashMap<String, Device> = HashMap::new();
    let start = Instant::now();
    let mut asked = 0;
    let mut buf = [0u8; 9000];
    while !socks.is_empty() && start.elapsed() < Duration::from_millis(2600) {
        if asked < 3 && start.elapsed() >= Duration::from_millis([0, 600, 1400][asked]) {
            asked += 1;
            for s in &socks {
                let _ = s.send_to(&q, "224.0.0.251:5353");
            }
        }
        for s in &socks {
            if let Ok((n, from)) = s.recv_from(&mut buf) {
                // a speaker on this network, not something further away claiming to be one
                if matches!(from.ip(), IpAddr::V4(a) if a.is_private() || a.is_link_local()) {
                    for d in parse_answer(&buf[..n], from.ip()).unwrap_or_default() {
                        found.insert(d.id.clone(), d);
                    }
                }
            }
        }
    }
    let mut v: Vec<_> = found.into_values().collect();
    v.sort_by(|a, b| a.name.cmp(&b.name));
    v
}

// ---------- the Cast messages ----------
fn varint(out: &mut Vec<u8>, mut n: usize) {
    while n > 127 {
        out.push(n as u8 | 128);
        n >>= 7;
    }
    out.push(n as u8);
}

/// one CastMessage (protobuf) with its length in front
pub fn frame(to: &str, ns: &str, body: &Value) -> Vec<u8> {
    let text = body.to_string();
    let mut m = vec![0x08, 0]; // protocol version
    let mut put = |tag: u8, s: &str| {
        m.push(tag);
        varint(&mut m, s.len());
        m.extend(s.as_bytes());
    };
    put(0x12, ME);
    put(0x1a, to);
    put(0x22, ns);
    m.extend([0x28, 0, 0x32]); // the body is text, and here it is
    varint(&mut m, text.len());
    m.extend(text.as_bytes());
    let mut out = (m.len() as u32).to_be_bytes().to_vec();
    out.extend(m);
    out
}

/// (sender, namespace, body) of one message
pub fn parse(b: &[u8]) -> Option<(String, String, Value)> {
    let (mut from, mut ns, mut body) = (String::new(), String::new(), Value::Null);
    let mut i = 0;
    let num = |i: &mut usize| {
        let mut n = 0usize;
        for k in 0..5 {
            let x = *b.get(*i)?;
            *i += 1;
            n |= ((x & 127) as usize) << (7 * k);
            if x < 128 {
                return Some(n);
            }
        }
        None
    };
    while i < b.len() {
        let tag = num(&mut i)?;
        match tag & 7 {
            0 => {
                num(&mut i)?;
            }
            2 => {
                let n = num(&mut i)?;
                let s = b.get(i..i.checked_add(n)?)?;
                i += n;
                match tag >> 3 {
                    2 => from = String::from_utf8_lossy(s).into(),
                    4 => ns = String::from_utf8_lossy(s).into(),
                    6 => body = serde_json::from_slice(s).unwrap_or(Value::Null),
                    _ => {}
                }
            }
            _ => return None,
        }
    }
    Some((from, ns, body))
}

// ---------- lending the file ----------
/// "bytes=a-b" as a first and last byte; None means the whole file
pub fn range(h: Option<&str>, len: usize) -> Option<Result<(usize, usize), ()>> {
    let (a, b) = h?.trim().strip_prefix("bytes=")?.split_once('-')?;
    if b.contains(',') {
        return None;
    }
    let last = len.saturating_sub(1);
    let r = match (a.parse::<usize>().ok(), b.parse::<usize>().ok()) {
        (Some(a), Some(b)) => (a, b.min(last)),
        (Some(a), None) => (a, last),
        (None, Some(n)) if n > 0 => (len.saturating_sub(n), last),
        _ => return Some(Err(())),
    };
    Some(if r.0 > r.1 || r.0 >= len { Err(()) } else { Ok(r) })
}

struct Bytes(Arc<Vec<u8>>);
impl AsRef<[u8]> for Bytes {
    fn as_ref(&self) -> &[u8] {
        &self.0
    }
}

fn head(k: &str, v: &str) -> tiny_http::Header {
    tiny_http::Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("plain header")
}

/// the file server; dropping it closes it
pub struct Lend {
    pub url: String,
    server: Arc<tiny_http::Server>,
    over: Arc<AtomicBool>,
}
impl Drop for Lend {
    fn drop(&mut self) {
        self.over.store(true, Ordering::SeqCst);
        self.server.unblock();
    }
}

/// serves one file on `here`, only to `speaker`
pub fn lend(file: Arc<Vec<u8>>, mime: &str, here: IpAddr, speaker: IpAddr) -> Result<Lend, String> {
    let mut r = [0u8; 16];
    getrandom::fill(&mut r).map_err(|e| e.to_string())?;
    let path = format!("/{}", r.iter().map(|b| format!("{b:02x}")).collect::<String>());
    let server = Arc::new(tiny_http::Server::http(SocketAddr::new(here, 0)).map_err(|e| e.to_string())?);
    let url = format!("http://{}{path}", server.server_addr().to_ip().ok_or("no address")?);
    let over = Arc::new(AtomicBool::new(false));
    let kind = head("Content-Type", mime);
    let (srv, done) = (server.clone(), over.clone());
    std::thread::spawn(move || {
        while !done.load(Ordering::SeqCst) {
            let Ok(req) = srv.recv() else { break };
            let ours = req.remote_addr().is_some_and(|a| a.ip() == speaker) && req.url() == path;
            if !ours || !matches!(req.method(), tiny_http::Method::Get | tiny_http::Method::Head) {
                let _ = req.respond(tiny_http::Response::empty(404));
                continue;
            }
            let (file, kind) = (Bytes(file.clone()), kind.clone());
            // one thread each: a speaker often opens the next part before it closes the last
            std::thread::spawn(move || give(req, file, kind));
        }
    });
    Ok(Lend { url, server, over })
}

fn give(req: tiny_http::Request, file: Bytes, kind: tiny_http::Header) {
    let len = file.0.len();
    let asked = req.headers().iter().find(|h| h.field.equiv("Range")).map(|h| h.value.as_str().to_string());
    let mut heads = vec![kind, head("Accept-Ranges", "bytes")];
    let (code, a, b) = match range(asked.as_deref(), len) {
        Some(Err(())) => {
            let _ = req.respond(tiny_http::Response::empty(416).with_header(head("Content-Range", &format!("bytes */{len}"))));
            return;
        }
        Some(Ok((a, b))) => {
            heads.push(head("Content-Range", &format!("bytes {a}-{b}/{len}")));
            (206, a, b + 1)
        }
        None => (200, 0, len),
    };
    let mut c = Cursor::new(file);
    c.set_position(a as u64);
    let r = tiny_http::Response::new(tiny_http::StatusCode(code), heads, c.take((b - a) as u64), Some(b - a), None);
    let _ = req.respond(r.with_chunked_threshold(usize::MAX));
}

// ---------- live: the PC's own sound ----------
/// A WAV header for an endless 16-bit stream: the length fields say "as long as it goes", the way
/// live PCM is served to Cast speakers (Google lists WAV/LPCM for Google Home and Home Mini).
pub fn wav_header(rate: u32, channels: u16) -> Vec<u8> {
    let block = channels as u32 * 2;
    let mut h = Vec::with_capacity(44);
    h.extend_from_slice(b"RIFF");
    h.extend_from_slice(&0xFFFF_FFFFu32.to_le_bytes());
    h.extend_from_slice(b"WAVEfmt ");
    h.extend_from_slice(&16u32.to_le_bytes());
    h.extend_from_slice(&1u16.to_le_bytes()); // PCM
    h.extend_from_slice(&channels.to_le_bytes());
    h.extend_from_slice(&rate.to_le_bytes());
    h.extend_from_slice(&(rate * block).to_le_bytes());
    h.extend_from_slice(&(block as u16).to_le_bytes());
    h.extend_from_slice(&16u16.to_le_bytes());
    h.extend_from_slice(b"data");
    h.extend_from_slice(&0xFFFF_FFFFu32.to_le_bytes());
    h
}

/// The live sound on its way out. Each connection the speaker opens gets its own short queue (about
/// three seconds); one that falls behind is dropped, so a stalled reader never holds up the PC.
pub struct Hub {
    subs: Mutex<Vec<SyncSender<Arc<Vec<u8>>>>>,
    /// bytes of sound handed to the speaker on its newest connection
    pub served: AtomicU64,
    pub rate: u32,
    /// what the capture hears: "app" (only HibiQ), "pc" (the whole PC's sound), or "" before it starts
    capture: Mutex<&'static str>,
}
impl Hub {
    pub fn new(rate: u32) -> Self {
        Hub { subs: Mutex::default(), served: AtomicU64::new(0), rate, capture: Mutex::new("") }
    }
    pub fn set_capture(&self, mode: &'static str) {
        *self.capture.lock().unwrap() = mode;
    }
    pub fn capture(&self) -> &'static str {
        *self.capture.lock().unwrap()
    }
    pub fn push(&self, b: Vec<u8>) {
        let b = Arc::new(b);
        self.subs.lock().unwrap().retain(|s| s.try_send(b.clone()).is_ok());
    }
    fn join(&self) -> Receiver<Arc<Vec<u8>>> {
        let (tx, rx) = std::sync::mpsc::sync_channel(96);
        self.subs.lock().unwrap().push(tx);
        self.served.store(0, Ordering::SeqCst);
        rx
    }
    /// seconds of sound handed to the speaker so far
    pub fn served_secs(&self) -> f64 {
        self.served.load(Ordering::SeqCst) as f64 / (self.rate as f64 * 4.0)
    }
}

struct LiveReader {
    head: Cursor<Vec<u8>>,
    rx: Receiver<Arc<Vec<u8>>>,
    cur: Arc<Vec<u8>>,
    at: usize,
    hub: Arc<Hub>,
}
impl Read for LiveReader {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.head.read(buf)?;
        if n > 0 {
            return Ok(n);
        }
        while self.at >= self.cur.len() {
            // no sound for a while means the cast is over (the capture always sends, silence too)
            match self.rx.recv_timeout(Duration::from_secs(5)) {
                Ok(b) => (self.cur, self.at) = (b, 0),
                Err(_) => return Ok(0),
            }
        }
        let n = buf.len().min(self.cur.len() - self.at);
        buf[..n].copy_from_slice(&self.cur[self.at..self.at + n]);
        self.at += n;
        self.hub.served.fetch_add(n as u64, Ordering::SeqCst);
        Ok(n)
    }
}

/// serves the live sound on `here`, only to `speaker`, until dropped
pub fn lend_live(hub: Arc<Hub>, here: IpAddr, speaker: IpAddr) -> Result<Lend, String> {
    let mut r = [0u8; 16];
    getrandom::fill(&mut r).map_err(|e| e.to_string())?;
    let path = format!("/{}.wav", r.iter().map(|b| format!("{b:02x}")).collect::<String>());
    let server = Arc::new(tiny_http::Server::http(SocketAddr::new(here, 0)).map_err(|e| e.to_string())?);
    let url = format!("http://{}{path}", server.server_addr().to_ip().ok_or("no address")?);
    let over = Arc::new(AtomicBool::new(false));
    let (srv, done) = (server.clone(), over.clone());
    std::thread::spawn(move || {
        while !done.load(Ordering::SeqCst) {
            let Ok(req) = srv.recv() else { break };
            let ours = req.remote_addr().is_some_and(|a| a.ip() == speaker) && req.url() == path;
            if !ours || !matches!(req.method(), tiny_http::Method::Get | tiny_http::Method::Head) {
                let _ = req.respond(tiny_http::Response::empty(404));
                continue;
            }
            let hub = hub.clone();
            std::thread::spawn(move || {
                let heads = vec![head("Content-Type", "audio/wav"), head("Cache-Control", "no-store"), head("Accept-Ranges", "none")];
                if *req.method() == tiny_http::Method::Head {
                    let _ = req.respond(tiny_http::Response::new(tiny_http::StatusCode(200), heads, io::empty(), None, None));
                    return;
                }
                // a fresh header on every connection: a speaker may open the address more than once
                let body = LiveReader { head: Cursor::new(wav_header(hub.rate, 2)), rx: hub.join(), cur: Arc::new(Vec::new()), at: 0, hub: hub.clone() };
                // no length: sent as it comes (chunked), for as long as the cast lasts
                let _ = req.respond(tiny_http::Response::new(tiny_http::StatusCode(200), heads, body, None, None));
            });
        }
    });
    Ok(Lend { url, server, over })
}

// ---------- the conversation ----------
pub enum Cmd {
    Play,
    Pause,
    Seek(f64),
    Volume(f64),
    Stop,
}

pub struct Song {
    /// the listener's own file; empty when `live` is set
    pub file: Arc<Vec<u8>>,
    /// what the PC plays now, live, instead of a file
    pub live: Option<Arc<Hub>>,
    pub mime: String,
    pub title: String,
    pub artist: String,
    pub at: f64,
    pub play: bool,
}

const LOST: &str = "Lost the connection to the speaker.";
const FIREWALL: &str = "If Windows asks about the firewall, allow HibiQ on private networks.";

/// connects to the speaker and plays the song on it until it ends, is stopped, or goes wrong
pub fn run(d: &Device, song: Song, cmds: Receiver<Cmd>, tell: &dyn Fn(Value)) {
    let go = || -> Result<(), String> {
        let tcp = TcpStream::connect_timeout(&d.addr, Duration::from_secs(5)).map_err(|_| format!("{} did not answer. Is it still on?", d.name))?;
        let here = tcp.local_addr().map_err(|e| e.to_string())?.ip();
        let _ = tcp.set_nodelay(true);
        tcp.set_read_timeout(Some(Duration::from_secs(5))).map_err(|e| e.to_string())?;
        // speakers sign their own certificate, so there is no public name to check it against
        let tls = TlsConnector::builder().danger_accept_invalid_certs(true).danger_accept_invalid_hostnames(true).use_sni(false).build().map_err(|e| e.to_string())?;
        let s = tls.connect("cast", tcp).map_err(|_| format!("{} would not connect.", d.name))?;
        s.get_ref().set_read_timeout(Some(Duration::from_millis(100))).map_err(|e| e.to_string())?;
        talk(s, here, d, song, cmds, tell)
    };
    match go() {
        Ok(()) => tell(json!({ "state": "off" })),
        Err(e) => tell(json!({ "state": "error", "error": e })),
    }
}

fn send<S: Write>(s: &mut S, to: &str, ns: &str, v: Value) -> Result<(), String> {
    s.write_all(&frame(to, ns, &v)).and_then(|_| s.flush()).map_err(|_| LOST.to_string())
}

/// `s` must give up on a read after a moment, so commands get their turn
pub fn talk<S: Read + Write>(mut s: S, here: IpAddr, d: &Device, song: Song, cmds: Receiver<Cmd>, tell: &dyn Fn(Value)) -> Result<(), String> {
    let lend = match &song.live {
        Some(hub) => lend_live(hub.clone(), here, d.addr.ip())?,
        None => lend(song.file.clone(), &song.mime, here, d.addr.ip())?,
    };
    let (mut to, mut app) = (String::new(), String::new());
    let mut media: Option<i64> = None;
    let mut want = Vec::new(); // asked for before the song was ready
    let mut seq = 1i64;
    let mut buf: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 16 * 1024];
    let start = Instant::now();
    let (mut heard, mut beat, mut asked) = (start, start, start);
    send(&mut s, "receiver-0", NS_CONN, json!({ "type": "CONNECT" }))?;
    send(&mut s, "receiver-0", NS_RECV, json!({ "type": "LAUNCH", "appId": PLAYER, "requestId": seq }))?;
    loop {
        // what the listener asked for
        loop {
            seq += 1;
            match cmds.try_recv() {
                Ok(Cmd::Stop) | Err(TryRecvError::Disconnected) => {
                    if !app.is_empty() {
                        let _ = send(&mut s, "receiver-0", NS_RECV, json!({ "type": "STOP", "sessionId": app, "requestId": seq }));
                    }
                    return Ok(());
                }
                Ok(Cmd::Volume(v)) => send(&mut s, "receiver-0", NS_RECV, json!({ "type": "SET_VOLUME", "volume": { "level": v.clamp(0.0, 1.0) }, "requestId": seq }))?,
                Ok(c) => want.push(c),
                Err(TryRecvError::Empty) => break,
            }
        }
        if let Some(id) = media {
            for c in want.drain(..) {
                seq += 1;
                let mut v = match c {
                    Cmd::Play => json!({ "type": "PLAY" }),
                    Cmd::Pause => json!({ "type": "PAUSE" }),
                    Cmd::Seek(t) => json!({ "type": "SEEK", "currentTime": t.max(0.0) }),
                    _ => continue,
                };
                v["mediaSessionId"] = json!(id);
                v["requestId"] = json!(seq);
                send(&mut s, &to, NS_MEDIA, v)?;
            }
            if asked.elapsed() > Duration::from_secs(2) {
                asked = Instant::now();
                seq += 1;
                send(&mut s, &to, NS_MEDIA, json!({ "type": "GET_STATUS", "mediaSessionId": id, "requestId": seq }))?;
            }
        } else if start.elapsed() > Duration::from_secs(25) {
            return Err(format!("{} did not start playing. {FIREWALL}", d.name));
        }
        if beat.elapsed() > Duration::from_secs(5) {
            beat = Instant::now();
            send(&mut s, "receiver-0", NS_BEAT, json!({ "type": "PING" }))?;
        }
        if heard.elapsed() > Duration::from_secs(16) {
            return Err(LOST.into());
        }
        // what the speaker says
        match s.read(&mut chunk) {
            Ok(0) => return Err(LOST.into()),
            Ok(n) => {
                buf.extend(&chunk[..n]);
                heard = Instant::now();
            }
            Err(e) if matches!(e.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut | io::ErrorKind::Interrupted) => {}
            Err(_) => return Err(LOST.into()),
        }
        while buf.len() >= 4 {
            let n = u32::from_be_bytes([buf[0], buf[1], buf[2], buf[3]]) as usize;
            if n > MAX_FRAME {
                return Err(LOST.into());
            }
            if buf.len() < 4 + n {
                break;
            }
            let msg = parse(&buf[4..4 + n]);
            buf.drain(..4 + n);
            let Some((from, ns, v)) = msg else { continue };
            match v["type"].as_str().unwrap_or_default() {
                "PING" if ns == NS_BEAT => send(&mut s, &from, NS_BEAT, json!({ "type": "PONG" }))?,
                "CLOSE" if ns == NS_CONN && from == to => return Ok(()), // someone else took the speaker
                "LAUNCH_ERROR" => return Err(format!("{} could not open its player.", d.name)),
                "LOAD_FAILED" | "LOAD_CANCELLED" => return Err(format!("{} could not play this file. {FIREWALL}", d.name)),
                "RECEIVER_STATUS" if v["status"].is_object() => {
                    if let Some(l) = v["status"]["volume"]["level"].as_f64() {
                        tell(json!({ "volume": l }));
                    }
                    let ours = v["status"]["applications"].as_array().and_then(|a| a.iter().find(|a| a["appId"] == PLAYER));
                    let Some(a) = ours else {
                        if to.is_empty() {
                            continue;
                        }
                        return Ok(()); // stopped by voice or from another phone
                    };
                    if !to.is_empty() {
                        continue;
                    }
                    to = a["transportId"].as_str().unwrap_or_default().into();
                    app = a["sessionId"].as_str().unwrap_or_default().into();
                    if to.is_empty() {
                        continue;
                    }
                    seq += 1;
                    send(&mut s, &to, NS_CONN, json!({ "type": "CONNECT" }))?;
                    let load = json!({
                        "type": "LOAD", "requestId": seq, "sessionId": app, "autoplay": song.play, "currentTime": song.at,
                        "media": {
                            "contentId": lend.url, "contentType": song.mime, "streamType": if song.live.is_some() { "LIVE" } else { "BUFFERED" },
                            "metadata": { "metadataType": 3, "title": song.title, "artist": song.artist }
                        }
                    });
                    send(&mut s, &to, NS_MEDIA, load)?;
                }
                "MEDIA_STATUS" if v["status"][0].is_object() => {
                    let st = &v["status"][0];
                    media = st["mediaSessionId"].as_i64().or(media);
                    let state = match (st["playerState"].as_str().unwrap_or_default(), st["idleReason"].as_str()) {
                        ("PLAYING", _) => "playing",
                        ("PAUSED", _) => "paused",
                        ("BUFFERING" | "LOADING", _) => "buffering",
                        ("IDLE", Some("FINISHED")) => "ended",
                        ("IDLE", Some("ERROR")) => return Err(format!("{} could not play this file. {FIREWALL}", d.name)),
                        ("IDLE", Some("CANCELLED" | "INTERRUPTED")) => return Ok(()),
                        _ => continue,
                    };
                    match &song.live {
                        // how far the speaker plays behind what the PC hands it: the lyrics wait that long
                        Some(hub) => tell(json!({ "state": state, "at": st["currentTime"].as_f64(), "served": hub.served_secs(), "capture": hub.capture() })),
                        None => tell(json!({ "state": state, "at": st["currentTime"].as_f64() })),
                    }
                }
                _ => {}
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::sync::{mpsc, Mutex};

    #[test]
    fn messages_survive_the_round_trip() {
        let v = json!({ "type": "LOAD", "title": "é".repeat(300) });
        let f = frame("receiver-0", NS_MEDIA, &v);
        assert_eq!(u32::from_be_bytes([f[0], f[1], f[2], f[3]]) as usize, f.len() - 4);
        assert_eq!(parse(&f[4..]).unwrap(), (ME.to_string(), NS_MEDIA.to_string(), v));
        for n in 4..f.len() {
            let _ = parse(&f[4..n]); // cut short: never a panic
        }
        assert!(parse(&[0x32, 0xff, 0xff, 0xff, 0xff, 0x7f]).is_none());
    }

    #[test]
    fn reads_a_speakers_answer() {
        let mut b = vec![0, 0, 0x84, 0, 0, 0, 0, 2, 0, 0, 0, 0];
        for p in ["Mini-1", "_googlecast", "_tcp", "local"] {
            b.push(p.len() as u8);
            b.extend(p.as_bytes());
        }
        b.extend([0, 0, 16, 0, 1, 0, 0, 0, 60]);
        let mut txt: Vec<u8> = Vec::new();
        for p in ["id=abc", "md=Google Home Mini", "fn=Kitchen"] {
            txt.push(p.len() as u8);
            txt.extend(p.as_bytes());
        }
        b.extend([0, txt.len() as u8]);
        b.extend(txt);
        b.extend([0xc0, 12, 0, 33, 0, 1, 0, 0, 0, 60, 0, 8, 0, 0, 0, 0, 0x1f, 0x49, 0xc0, 12]); // same name, by pointer
        let from = IpAddr::from([192, 168, 1, 9]);
        let want = Device { id: "abc".into(), name: "Kitchen".into(), model: "Google Home Mini".into(), addr: SocketAddr::new(from, 8009) };
        assert_eq!(parse_answer(&b, from).unwrap(), vec![want]);
        for n in 0..b.len() {
            let _ = parse_answer(&b[..n], from);
        }
        assert!(read_name(&[0xc0, 0], 0).is_none()); // points at itself
    }

    #[test]
    fn ranges() {
        assert_eq!(range(None, 10), None);
        assert_eq!(range(Some("bytes=2-4"), 10), Some(Ok((2, 4))));
        assert_eq!(range(Some("bytes=2-"), 10), Some(Ok((2, 9))));
        assert_eq!(range(Some("bytes=-3"), 10), Some(Ok((7, 9))));
        assert_eq!(range(Some("bytes=0-99"), 10), Some(Ok((0, 9))));
        assert_eq!(range(Some("bytes=10-"), 10), Some(Err(())));
        assert_eq!(range(Some("bytes=-"), 10), Some(Err(())));
    }

    fn get(url: &str, extra: &str) -> (String, Vec<u8>) {
        let (host, path) = url.strip_prefix("http://").unwrap().split_once('/').unwrap();
        let mut s = TcpStream::connect(host).unwrap();
        write!(s, "GET /{path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n{extra}\r\n").unwrap();
        let mut v = Vec::new();
        s.read_to_end(&mut v).unwrap();
        let i = v.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
        (String::from_utf8_lossy(&v[..i]).into(), v[i + 4..].to_vec())
    }

    #[test]
    fn streams_the_live_sound_to_the_speaker_only() {
        let lo = IpAddr::from([127, 0, 0, 1]);
        let hub = Arc::new(Hub::new(48_000));
        let l = lend_live(hub.clone(), lo, lo).unwrap();
        assert!(l.url.ends_with(".wav"));
        let (host, path) = l.url.strip_prefix("http://").unwrap().split_once('/').unwrap();
        let mut s = TcpStream::connect(host).unwrap();
        write!(s, "GET /{path} HTTP/1.1\r\nHost: x\r\nRange: bytes=0-\r\n\r\n").unwrap();
        // the sound keeps coming while the speaker listens
        let feed = hub.clone();
        let pump = std::thread::spawn(move || {
            for k in 0..20u8 {
                feed.push(vec![k; 6400]);
                std::thread::sleep(Duration::from_millis(30));
            }
        });
        s.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let mut got = Vec::new();
        let mut chunk = [0u8; 8192];
        while got.len() < 30_000 {
            let n = s.read(&mut chunk).unwrap();
            assert!(n > 0);
            got.extend_from_slice(&chunk[..n]);
        }
        pump.join().unwrap();
        let text = String::from_utf8_lossy(&got);
        assert!(text.starts_with("HTTP/1.1 200") && text.contains("audio/wav") && text.to_lowercase().contains("transfer-encoding: chunked"), "{}", &text[..200.min(text.len())]);
        let body = &got[got.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4..];
        // the first chunk holds the endless WAV header: 48 kHz, stereo, 16-bit
        let i = body.windows(4).position(|w| w == b"RIFF").unwrap();
        assert_eq!(&body[i..i + 44], &wav_header(48_000, 2)[..]);
        assert_eq!(u32::from_le_bytes(body[i + 24..i + 28].try_into().unwrap()), 48_000);
        assert!(hub.served_secs() > 0.1, "served {}", hub.served_secs());
        let other = lend_live(hub.clone(), lo, IpAddr::from([192, 168, 1, 9])).unwrap();
        assert!(get(&other.url, "").0.starts_with("HTTP/1.1 404"), "only the speaker is answered");
        let host = host.to_string();
        drop(l);
        drop(s);
        std::thread::sleep(Duration::from_millis(400));
        assert!(TcpStream::connect_timeout(&host.parse().unwrap(), Duration::from_millis(500)).is_err(), "nothing listens afterwards");
    }
    #[test]
    fn lends_one_file_to_the_speaker_only_and_stops() {
        let lo = IpAddr::from([127, 0, 0, 1]);
        let file = Arc::new((0..5000u32).map(|i| i as u8).collect::<Vec<_>>());
        let l = lend(file.clone(), "audio/mpeg", lo, lo).unwrap();
        let (h, body) = get(&l.url, "");
        assert!(h.starts_with("HTTP/1.1 200") && body == *file);
        let (h, body) = get(&l.url, "Range: bytes=100-199\r\n");
        assert!(h.starts_with("HTTP/1.1 206") && h.contains("bytes 100-199/5000") && body == file[100..200], "{h}");
        assert!(get(&format!("{}x", l.url), "").0.starts_with("HTTP/1.1 404"));
        let other = lend(file, "audio/mpeg", lo, IpAddr::from([192, 168, 1, 9])).unwrap();
        assert!(get(&other.url, "").0.starts_with("HTTP/1.1 404"), "only the speaker is answered");
        let host = l.url[7..].split('/').next().unwrap().to_string();
        drop(l);
        std::thread::sleep(Duration::from_millis(400));
        assert!(TcpStream::connect_timeout(&host.parse().unwrap(), Duration::from_millis(500)).is_err(), "nothing listens afterwards");
    }

    #[test]
    fn plays_pauses_seeks_and_stops_a_pretend_speaker() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        let log = Arc::new(Mutex::new(Vec::<String>::new()));
        let seen = log.clone();
        let fake = std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let mut got = Vec::new();
            loop {
                let mut n = [0u8; 4];
                if s.read_exact(&mut n).is_err() {
                    return got;
                }
                let mut b = vec![0; u32::from_be_bytes(n) as usize];
                s.read_exact(&mut b).unwrap();
                let (_, _, v) = parse(&b).unwrap();
                let kind = v["type"].as_str().unwrap().to_string();
                seen.lock().unwrap().push(kind.clone());
                let status = |st: &str, at: f64| json!({ "type": "MEDIA_STATUS", "status": [{ "mediaSessionId": 7, "playerState": st, "currentTime": at }] });
                let (ns, body) = match kind.as_str() {
                    "LAUNCH" => (NS_RECV, json!({ "type": "RECEIVER_STATUS", "status": { "volume": { "level": 0.4 }, "applications": [{ "appId": PLAYER, "transportId": "t1", "sessionId": "s1" }] } })),
                    "LOAD" => {
                        assert_eq!(v["currentTime"], 12.5);
                        got = get(v["media"]["contentId"].as_str().unwrap(), "").1;
                        (NS_MEDIA, status("PLAYING", 12.5))
                    }
                    "PAUSE" => (NS_MEDIA, status("PAUSED", 13.0)),
                    "SEEK" => (NS_MEDIA, status("PLAYING", v["currentTime"].as_f64().unwrap())),
                    _ => continue,
                };
                s.write_all(&frame(ME, ns, &body)).unwrap();
            }
        });
        let s = TcpStream::connect(addr).unwrap();
        s.set_read_timeout(Some(Duration::from_millis(50))).unwrap();
        let (tx, rx) = mpsc::channel();
        let told = Arc::new(Mutex::new(Vec::<Value>::new()));
        let t2 = told.clone();
        let until = |what: Value| {
            for _ in 0..150 {
                if told.lock().unwrap().contains(&what) {
                    return;
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            panic!("never heard {what}: {:?}", told.lock().unwrap());
        };
        let d = Device { id: "t".into(), name: "Pretend".into(), model: String::new(), addr };
        let song = Song { file: Arc::new(vec![5; 70_000]), live: None, mime: "audio/mpeg".into(), title: "T".into(), artist: "A".into(), at: 12.5, play: true };
        tx.send(Cmd::Pause).unwrap(); // pressed before the speaker was ready: kept, not lost
        let h = std::thread::spawn(move || talk(s, addr.ip(), &d, song, rx, &move |v| t2.lock().unwrap().push(v)));
        until(json!({ "state": "playing", "at": 12.5 }));
        until(json!({ "state": "paused", "at": 13.0 }));
        tx.send(Cmd::Seek(60.0)).unwrap();
        until(json!({ "state": "playing", "at": 60.0 }));
        tx.send(Cmd::Volume(0.3)).unwrap();
        tx.send(Cmd::Stop).unwrap();
        assert_eq!(h.join().unwrap(), Ok(()));
        assert_eq!(fake.join().unwrap(), vec![5; 70_000]);
        let l = log.lock().unwrap();
        assert!(l.contains(&"SET_VOLUME".to_string()) && l.last().unwrap() == "STOP", "{l:?}");
        assert!(told.lock().unwrap().contains(&json!({ "volume": 0.4 })));
    }
}
