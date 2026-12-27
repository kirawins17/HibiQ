//! Listening to the Mac through Core Audio process taps (macOS 14.4 and later; the system asks the listener once), and
//! muting it during a cast. Same outputs as on Windows: the beat is mono at 24 kHz, everything else stereo at 48 kHz,
//! 16-bit little-endian, about 30 chunks a second.
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{class, msg_send, AnyThread};
use objc2_foundation::{NSArray, NSDictionary, NSNumber, NSString, NSUUID};
use std::ffi::c_void;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{sync_channel, RecvTimeoutError, SyncSender};
use std::sync::Arc;
use std::time::{Duration, Instant};

pub const RATE: u32 = 24_000;
pub const CAST_RATE: u32 = 48_000;

type Id = u32;
type Status = i32;
const SYSTEM: Id = 1;

#[repr(C)]
struct Address {
    selector: u32,
    scope: u32,
    element: u32,
}
const fn code(s: &[u8; 4]) -> u32 {
    u32::from_be_bytes(*s)
}
const fn global(selector: &[u8; 4]) -> Address {
    Address { selector: code(selector), scope: code(b"glob"), element: 0 }
}

/// AudioStreamBasicDescription
#[repr(C)]
#[derive(Default, Clone, Copy)]
struct Format {
    rate: f64,
    id: u32,
    flags: u32,
    bytes_per_packet: u32,
    frames_per_packet: u32,
    bytes_per_frame: u32,
    channels: u32,
    bits: u32,
    reserved: u32,
}
#[repr(C)]
struct Buffer {
    channels: u32,
    bytes: u32,
    data: *mut c_void,
}
#[repr(C)]
struct BufferList {
    count: u32,
    first: Buffer,
}
type IoProc = unsafe extern "C" fn(Id, *const c_void, *const BufferList, *const c_void, *mut BufferList, *const c_void, *mut c_void) -> Status;

#[link(name = "CoreAudio", kind = "framework")]
extern "C" {
    fn AudioObjectGetPropertyDataSize(id: Id, a: *const Address, qs: u32, q: *const c_void, size: *mut u32) -> Status;
    fn AudioObjectGetPropertyData(id: Id, a: *const Address, qs: u32, q: *const c_void, size: *mut u32, out: *mut c_void) -> Status;
    fn AudioHardwareCreateProcessTap(description: *const AnyObject, tap: *mut Id) -> Status;
    fn AudioHardwareDestroyProcessTap(tap: Id) -> Status;
    fn AudioHardwareCreateAggregateDevice(description: *const c_void, device: *mut Id) -> Status;
    fn AudioHardwareDestroyAggregateDevice(device: Id) -> Status;
    fn AudioDeviceCreateIOProcID(device: Id, f: IoProc, ctx: *mut c_void, id: *mut *mut c_void) -> Status;
    fn AudioDeviceDestroyIOProcID(device: Id, id: *mut c_void) -> Status;
    fn AudioDeviceStart(device: Id, id: *mut c_void) -> Status;
    fn AudioDeviceStop(device: Id, id: *mut c_void) -> Status;
}
extern "C" {
    /// the app a helper process works for: WebKit's helpers are not our children, but we answer for them
    fn responsibility_get_pid_responsible_for_pid(pid: i32) -> i32;
}

fn check(what: &str, s: Status) -> Result<(), String> {
    if s == 0 { Ok(()) } else { Err(format!("{what}: {s}")) }
}

pub struct Capture {
    stop: Arc<AtomicBool>,
}
impl Drop for Capture {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}
impl Capture {
    pub fn finished(&self) -> bool {
        self.stop.load(Ordering::Relaxed)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Source {
    /// everything the Mac plays
    System,
    /// what HibiQ and its web view play. The number is only what Windows needs
    Process(u32),
    /// every app but HibiQ
    AllBut(u32),
}

/// Core Audio's objects for the processes that belong to HibiQ: itself and WebKit's helpers working for it
fn own_processes() -> Vec<Id> {
    let me = std::process::id() as i32;
    let list = global(b"prs#");
    let pid_of = global(b"ppid");
    unsafe {
        let mut size = 0u32;
        if AudioObjectGetPropertyDataSize(SYSTEM, &list, 0, std::ptr::null(), &mut size) != 0 {
            return vec![];
        }
        let mut ids = vec![0 as Id; size as usize / size_of::<Id>()];
        if AudioObjectGetPropertyData(SYSTEM, &list, 0, std::ptr::null(), &mut size, ids.as_mut_ptr().cast()) != 0 {
            return vec![];
        }
        ids.truncate(size as usize / size_of::<Id>());
        ids.retain(|id| {
            let (mut pid, mut n) = (0i32, size_of::<i32>() as u32);
            AudioObjectGetPropertyData(*id, &pid_of, 0, std::ptr::null(), &mut n, (&mut pid as *mut i32).cast()) == 0 && (pid == me || responsibility_get_pid_responsible_for_pid(pid) == me)
        });
        ids.sort_unstable(); // compared later, and the system promises no order
        ids
    }
}

/// a tap, the private device that carries it and the callback on it; taken down in the right order when dropped
struct Tap {
    tap: Id,
    device: Id,
    proc: *mut c_void,
    out: *mut SyncSender<Vec<f32>>,
    format: Format,
}
impl Drop for Tap {
    fn drop(&mut self) {
        unsafe {
            if !self.proc.is_null() {
                AudioDeviceStop(self.device, self.proc);
                AudioDeviceDestroyIOProcID(self.device, self.proc);
            }
            if self.device != 0 {
                AudioHardwareDestroyAggregateDevice(self.device);
            }
            if self.tap != 0 {
                AudioHardwareDestroyProcessTap(self.tap);
            }
            // only now can no callback be using it
            drop(Box::from_raw(self.out));
        }
    }
}

/// on Core Audio's own thread: copy the samples out and leave; a full queue drops them, it never waits
unsafe extern "C" fn heard(_: Id, _: *const c_void, input: *const BufferList, _: *const c_void, _: *mut BufferList, _: *const c_void, ctx: *mut c_void) -> Status {
    if input.is_null() || (*input).count == 0 {
        return 0;
    }
    let b = &(*input).first;
    if !b.data.is_null() && b.bytes >= 4 {
        let s = std::slice::from_raw_parts(b.data.cast::<f32>(), b.bytes as usize / 4);
        let _ = (*ctx.cast::<SyncSender<Vec<f32>>>()).try_send(s.to_vec());
    }
    0
}

fn open(src: Source, mine: &[Id], out: SyncSender<Vec<f32>>) -> Result<Tap, String> {
    if mine.is_empty() && src != Source::System {
        // nothing of ours has made a sound yet: a tap made now would hear nothing, or HibiQ itself
        return Err("HibiQ is not known to the sound system yet".into());
    }
    let mut t = Tap { tap: 0, device: 0, proc: std::ptr::null_mut(), out: Box::into_raw(Box::new(out)), format: Format::default() };
    unsafe {
        let nums: Vec<Retained<NSNumber>> = if src == Source::System { vec![] } else { mine.iter().map(|i| NSNumber::new_u32(*i)).collect() };
        let list = NSArray::from_retained_slice(&nums);
        let new: objc2::rc::Allocated<AnyObject> = msg_send![class!(CATapDescription), alloc];
        let d: Retained<AnyObject> = if matches!(src, Source::Process(_)) { msg_send![new, initStereoMixdownOfProcesses: &*list] } else { msg_send![new, initStereoGlobalTapButExcludeProcesses: &*list] };
        let id: Retained<NSUUID> = NSUUID::init(NSUUID::alloc());
        let _: () = msg_send![&*d, setUUID: &*id];
        let _: () = msg_send![&*d, setPrivate: true];
        check("tap", AudioHardwareCreateProcessTap(&*d, &mut t.tap))?;
        let mut n = size_of::<Format>() as u32;
        check("tap format", AudioObjectGetPropertyData(t.tap, &global(b"tfmt"), 0, std::ptr::null(), &mut n, (&mut t.format as *mut Format).cast()))?;
        if t.format.bits != 32 || t.format.flags & 1 == 0 || t.format.rate < 8000.0 {
            return Err(format!("unexpected tap format: {} bits at {} Hz", t.format.bits, t.format.rate));
        }
        let s = |v: &str| Retained::into_super(Retained::into_super(NSString::from_str(v)));
        let yes = || Retained::into_super(Retained::into_super(Retained::into_super(NSNumber::new_bool(true))));
        let sub = NSDictionary::<NSString, AnyObject>::from_retained_objects(&[&*NSString::from_str("uid"), &*NSString::from_str("drift")], &[s(&id.UUIDString().to_string()), yes()]);
        let taps = NSArray::from_retained_slice(&[sub]);
        let keys = ["name", "uid", "private", "tapautostart", "taps"].map(NSString::from_str);
        let vals = [s("HibiQ"), s(&format!("app.hibiq.tap.{}", id.UUIDString())), yes(), yes(), Retained::into_super(Retained::into_super(taps))];
        let all = NSDictionary::<NSString, AnyObject>::from_retained_objects(&keys.each_ref().map(|k| &**k), &vals);
        // NSDictionary is CFDictionary under another name
        check("tap device", AudioHardwareCreateAggregateDevice(Retained::as_ptr(&all).cast(), &mut t.device))?;
        check("tap callback", AudioDeviceCreateIOProcID(t.device, heard, t.out.cast(), &mut t.proc))?;
        check("tap start", AudioDeviceStart(t.device, t.proc))?;
    }
    Ok(t)
}

/// Resamples interleaved float input to `rate` and folds or keeps its channels. Linear between samples: the input is at
/// or near the target rate already, and the beat does not mind.
pub(crate) struct Shape {
    step: f64,
    at: f64,
    prev: [f32; 2],
    mono: bool,
}
impl Shape {
    pub(crate) fn new(from: f64, to: u32, mono: bool) -> Self {
        Shape { step: from / to as f64, at: 0.0, prev: [0.0; 2], mono }
    }
    pub(crate) fn push(&mut self, x: &[f32], channels: usize, out: &mut Vec<u8>) {
        let ch = channels.max(1);
        let mut put = |v: f32| out.extend_from_slice(&((v.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes());
        for f in x.chunks_exact(ch) {
            let cur = [f[0], f[if ch > 1 { 1 } else { 0 }]];
            while self.at < 1.0 {
                let k = self.at as f32;
                let [l, r] = [0, 1].map(|i| self.prev[i] + (cur[i] - self.prev[i]) * k);
                if self.mono { put((l + r) / 2.0) } else { put(l); put(r) }
                self.at += self.step;
            }
            self.at -= 1.0;
            self.prev = cur;
        }
    }
}

/// the tap no longer fits: a process of ours came or went (WebKit starts its sound helper late), or the output changed
fn stale(src: Source, tap: &Tap, mine: &[Id]) -> bool {
    let mut now = Format::default();
    let mut n = size_of::<Format>() as u32;
    let read = unsafe { AudioObjectGetPropertyData(tap.tap, &global(b"tfmt"), 0, std::ptr::null(), &mut n, (&mut now as *mut Format).cast()) };
    read != 0 || now.rate != tap.format.rate || now.channels != tap.format.channels || (src != Source::System && own_processes() != mine)
}

/// one capture until it is stopped, its listener goes or the device changes under it
fn listen(src: Source, rate: u32, mono: bool, stop: &AtomicBool, live: &dyn Fn(), send: &dyn Fn(Vec<u8>) -> bool) -> Result<(), String> {
    let (tx, rx) = sync_channel(64);
    let mine = own_processes();
    let tap = open(src, &mine, tx)?;
    let mut shape = Shape::new(tap.format.rate, rate, mono);
    let chunk = (rate / 30) as usize * if mono { 2 } else { 4 };
    let mut out = Vec::with_capacity(chunk * 2);
    let mut told = false;
    let mut looked = Instant::now();
    while !stop.load(Ordering::Relaxed) {
        if looked.elapsed() > Duration::from_secs(2) {
            looked = Instant::now();
            if stale(src, &tap, &mine) {
                return Ok(()); // the caller opens a new one at once
            }
        }
        match rx.recv_timeout(Duration::from_millis(33)) {
            Ok(x) => shape.push(&x, tap.format.channels as usize, &mut out),
            // nothing plays: silence, so that a speaker waiting for data does not stall
            Err(RecvTimeoutError::Timeout) => out.resize(out.len() + chunk, 0),
            Err(RecvTimeoutError::Disconnected) => return Err("the tap ended".into()),
        }
        while out.len() >= chunk {
            if !told {
                told = true;
                live();
            }
            let rest = out.split_off(chunk);
            if !send(std::mem::replace(&mut out, rest)) {
                stop.store(true, Ordering::Relaxed);
                return Ok(());
            }
        }
    }
    Ok(())
}

/// how long to wait before the next try after `fails` failures in a row
pub fn retry_wait(fails: u32) -> Duration {
    Duration::from_millis(match fails {
        0 | 1 => 500,
        2 => 1000,
        3 => 2000,
        4 => 5000,
        _ => 10_000,
    })
}

fn keep_listening(src: Source, rate: u32, mono: bool, live: impl Fn() + Send + 'static, send: impl Fn(Vec<u8>) -> bool + Send + 'static) -> Capture {
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    std::thread::spawn(move || {
        let (mut fails, mut last) = (0u32, String::new());
        while !flag.load(Ordering::Relaxed) {
            let Err(e) = listen(src, rate, mono, &flag, &live, &send) else { continue };
            fails += 1;
            if e != last {
                crate::log::log("warn", &format!("listening ({src:?}): {e}"));
                last = e;
            }
            let mut left = retry_wait(fails);
            while !left.is_zero() && !flag.load(Ordering::Relaxed) {
                let step = left.min(Duration::from_millis(50));
                std::thread::sleep(step);
                left -= step;
            }
        }
    });
    Capture { stop }
}

pub fn start(send: impl Fn(Vec<u8>) -> bool + Send + 'static) -> Capture {
    keep_listening(Source::System, RATE, true, || {}, send)
}

pub fn start_stereo(src: Source, mode: impl Fn(&'static str) + Send + 'static, send: impl Fn(Vec<u8>) -> bool + Send + 'static) -> Capture {
    let name = if src == Source::System { "pc" } else { "app" };
    keep_listening(src, CAST_RATE, false, move || mode(name), send)
}

/// Every other app's sound. Never swapped for a capture that hears HibiQ too: that would feed back. One empty chunk
/// tells the page it cannot.
pub fn start_others(send: impl Fn(Vec<u8>) -> bool + Send + 'static) -> Capture {
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    std::thread::spawn(move || {
        let mut fails = 0;
        while !flag.load(Ordering::Relaxed) {
            let Err(e) = listen(Source::AllBut(0), CAST_RATE, false, &flag, &|| {}, &send) else { continue };
            fails += 1;
            crate::log::log("warn", &format!("other apps' sound: {e}"));
            if fails > 3 {
                send(Vec::new());
                break;
            }
            std::thread::sleep(retry_wait(fails));
        }
        flag.store(true, Ordering::Relaxed);
    });
    Capture { stop }
}

/// which process plays HibiQ's sound: on a Mac the tap finds them itself, so ours stands for all of them
pub fn webview_pid() -> Option<u32> {
    Some(std::process::id())
}

/// the Mac's speakers as they were before a cast muted them
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct PcMute {
    pub(crate) device: String,
    pub(crate) was: bool,
}

const FAKE_DEVICE: &str = "fake-test-endpoint";
static FAKE_MUTED: AtomicBool = AtomicBool::new(false);
/// tests only, as on Windows: never the real speakers
fn fake_mute() -> bool {
    std::env::var_os("HIBIQ_DATA_DIR").is_some() && std::env::var("HIBIQ_TEST_FAKE_MUTE").as_deref() == Ok("1")
}

fn osascript(s: &str) -> Option<String> {
    let o = Command::new("/usr/bin/osascript").args(["-e", s]).output().ok()?;
    o.status.success().then(|| String::from_utf8_lossy(&o.stdout).trim().to_string())
}

pub fn pc_muted() -> Option<bool> {
    if fake_mute() {
        return Some(FAKE_MUTED.load(Ordering::SeqCst));
    }
    match osascript("output muted of (get volume settings)")?.as_str() {
        "true" => Some(true),
        "false" => Some(false),
        _ => None, // an output without a mute of its own (some HDMI screens)
    }
}
fn set_muted(on: bool) -> bool {
    if fake_mute() {
        FAKE_MUTED.store(on, Ordering::SeqCst);
        return true;
    }
    osascript(&format!("set volume output muted {on}")).is_some()
}

/// `before` saves how the speakers are and runs before the mute; if it says false they are left alone
pub fn mute_pc(before: impl FnOnce(&PcMute) -> bool) -> Option<PcMute> {
    let m = PcMute { device: if fake_mute() { FAKE_DEVICE.into() } else { "default".into() }, was: pc_muted()? };
    (before(&m) && set_muted(true)).then_some(m)
}

pub fn unmute_pc(m: PcMute) {
    // a marker from a fake run is never applied to real speakers, nor the other way round
    if (m.device == FAKE_DEVICE) == fake_mute() {
        set_muted(m.was);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shape_keeps_the_length_and_the_level() {
        let x = vec![0.5f32; 48_000 * 2];
        for (rate, mono, bytes) in [(24_000, true, 48_000), (48_000, false, 192_000)] {
            let mut out = vec![];
            let mut s = Shape::new(48_000.0, rate, mono);
            for c in x.chunks(1024) {
                s.push(c, 2, &mut out);
            }
            assert!((out.len() as i64 - bytes).abs() <= 8, "{} bytes", out.len());
            assert_eq!(i16::from_le_bytes([out[1000], out[1001]]), 16383);
        }
    }
}
