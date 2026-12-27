// System audio for the beat. WebView2 has no getDisplayMedia loopback, so the shell captures the
// default output device with WASAPI loopback, folds it to mono 24 kHz 16-bit and streams ~30
// small chunks a second to the page, where the shim turns them back into a MediaStream.
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use windows::Win32::Media::Audio::*;
use windows::Win32::System::Com::*;

pub const RATE: u32 = 24_000;
const CHUNK: usize = (RATE / 30) as usize; // ~33 ms

pub struct Capture {
    stop: Arc<AtomicBool>,
}

impl Drop for Capture {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

impl Capture {
    /// true once it was asked to stop, or its listener went away (the page closed the channel)
    pub fn finished(&self) -> bool {
        self.stop.load(Ordering::Relaxed)
    }
}

/// sleeps `total`, but wakes at once when `stop` is set, so a stopped capture never lingers
fn nap(stop: &AtomicBool, total: Duration) {
    let mut left = total;
    while !left.is_zero() && !stop.load(Ordering::Relaxed) {
        let step = left.min(Duration::from_millis(50));
        std::thread::sleep(step);
        left -= step;
    }
}

/// Starts capturing; `send` gets little-endian i16 mono PCM at RATE. Stops when dropped.
pub fn start(send: impl Fn(Vec<u8>) -> bool + Send + 'static) -> Capture {
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    std::thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        // the default device can change or vanish; start over after a short pause
        while !flag.load(Ordering::Relaxed) {
            if let Err(e) = unsafe { run(&flag, &send) } {
                crate::log::log("warn", &format!("loopback: {e}"));
                nap(&flag, Duration::from_secs(1));
            }
        }
        unsafe { CoUninitialize() };
    });
    Capture { stop }
}

enum Fmt {
    F32,
    I16,
    I32,
}

unsafe fn run(stop: &AtomicBool, send: &impl Fn(Vec<u8>) -> bool) -> windows::core::Result<()> {
    let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
    let dev = en.GetDefaultAudioEndpoint(eRender, eConsole)?;
    let client: IAudioClient = dev.Activate(CLSCTX_ALL, None)?;
    let wf = client.GetMixFormat()?;
    let w = *wf;
    let channels = w.nChannels.max(1) as usize;
    let src_rate = w.nSamplesPerSec as f64;
    let float = w.wFormatTag == 3 /* IEEE_FLOAT */
        || (w.wFormatTag == 0xFFFE && {
            let ext = *(wf as *const WAVEFORMATEXTENSIBLE);
            let sub = ext.SubFormat;
            sub.data1 == 3 // KSDATAFORMAT_SUBTYPE_IEEE_FLOAT starts with 0x00000003
        });
    let fmt = match (float, w.wBitsPerSample) {
        (true, 32) => Fmt::F32,
        (false, 16) => Fmt::I16,
        (false, 32) => Fmt::I32,
        _ => {
            CoTaskMemFree(Some(wf as _));
            return Err(windows::core::Error::from_hresult(windows::core::HRESULT(0x88890008u32 as i32)));
        }
    };
    let r = client.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 1_000_000, 0, wf, None);
    CoTaskMemFree(Some(wf as _));
    r?;
    let cap: IAudioCaptureClient = client.GetService()?;
    client.Start()?;
    let step = RATE as f64 / src_rate; // output samples per input frame
    let (mut phase, mut acc, mut n) = (0.0f64, 0.0f32, 0u32);
    let mut out: Vec<u8> = Vec::with_capacity(CHUNK * 2 + 64);
    let result = (|| -> windows::core::Result<()> {
        while !stop.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(10));
            while cap.GetNextPacketSize()? > 0 {
                let (mut data, mut frames, mut flags) = (std::ptr::null_mut(), 0u32, 0u32);
                cap.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                let silent = flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32) != 0;
                for f in 0..frames as usize {
                    let mut s = 0f32;
                    if !silent {
                        for c in 0..channels {
                            let i = f * channels + c;
                            s += match fmt {
                                Fmt::F32 => *(data as *const f32).add(i),
                                Fmt::I16 => *(data as *const i16).add(i) as f32 / 32768.0,
                                Fmt::I32 => *(data as *const i32).add(i) as f32 / 2_147_483_648.0,
                            };
                        }
                        s /= channels as f32;
                    }
                    // box-filter decimation: average the input frames that make up each output sample
                    acc += s;
                    n += 1;
                    phase += step;
                    if phase >= 1.0 {
                        phase -= 1.0;
                        let v = (acc / n as f32).clamp(-1.0, 1.0);
                        out.extend_from_slice(&((v * 32767.0) as i16).to_le_bytes());
                        acc = 0.0;
                        n = 0;
                    }
                }
                cap.ReleaseBuffer(frames)?;
            }
            if out.len() >= CHUNK * 2 {
                if !send(std::mem::take(&mut out)) {
                    stop.store(true, Ordering::Relaxed);
                }
                out.reserve(CHUNK * 2 + 64);
            }
        }
        Ok(())
    })();
    let _ = client.Stop();
    result
}

// ---------- the Cast stream: the PC's sound in stereo ----------
// Separate from the beat feed above (that one stays mono 24 kHz). 16-bit stereo at 48 kHz, the
// rate a Cast speaker plays natively. Two sources: everything the PC plays (system loopback), or
// only what HibiQ's WebView2 processes play (process loopback, Windows 10 2004 and later),
// which keeps other apps' sounds off the speaker and still hears HibiQ with the PC turned down.

pub const CAST_RATE: u32 = 48_000;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Source {
    /// everything the default output device plays
    System,
    /// one process and its children (for HibiQ: the WebView2 browser process, see `webview_pid`)
    Process(u32),
    /// every app except this process and its children (for HibiQ: its WebView2, so it never hears itself)
    AllBut(u32),
}

/// how long to wait before the next try after `fails` failures in a row: 0.5, 1, 2, 5, then 10 s
pub fn retry_wait(fails: u32) -> Duration {
    Duration::from_millis(match fails {
        0 | 1 => 500,
        2 => 1000,
        3 => 2000,
        4 => 5000,
        _ => 10_000,
    })
}

/// Starts a stereo capture; `send` gets interleaved little-endian i16 at CAST_RATE, about 30 chunks
/// a second, silence included (loopback sends nothing while nothing plays, and a speaker waiting
/// for data would stall). Stops when dropped or when `send` returns false. `mode` hears "app" or "pc"
/// once the capture is really running (only HibiQ's own sound, or the whole PC's). A failing capture
/// is retried with a growing wait, and logged only when what is going on changes.
pub fn start_stereo(src: Source, mode: impl Fn(&'static str) + Send + 'static, send: impl Fn(Vec<u8>) -> bool + Send + 'static) -> Capture {
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    std::thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let (mut src, mut first, mut fails) = (src, true, 0u32);
        let mut last_err = String::new();
        while !flag.load(Ordering::Relaxed) {
            let live = AtomicBool::new(false);
            let (now, seen) = (src, &live);
            let heard = |b: Vec<u8>| {
                if !seen.swap(true, Ordering::Relaxed) {
                    mode(if matches!(now, Source::System) { "pc" } else { "app" });
                }
                send(b)
            };
            let r = unsafe { run_stereo(src, &flag, &heard) };
            if live.load(Ordering::Relaxed) {
                fails = 0; // it was running: start the waits over
                last_err.clear();
            }
            if let Err(e) = r {
                let msg = format!("cast capture ({src:?}): {e}");
                if msg != last_err {
                    crate::log::log("warn", &msg);
                    last_err = msg;
                }
                // Windows older than 10 version 2004 has no process loopback: hear the whole PC instead
                if first && matches!(src, Source::Process(_)) {
                    src = Source::System;
                    crate::log::log("warn", "cast capture: hearing the whole PC instead of HibiQ only");
                } else {
                    fails += 1;
                }
                first = false;
                let mut left = retry_wait(fails);
                while !left.is_zero() && !flag.load(Ordering::Relaxed) {
                    let step = left.min(Duration::from_millis(100));
                    std::thread::sleep(step);
                    left -= step;
                }
            }
        }
        unsafe { CoUninitialize() };
    });
    Capture { stop }
}

/// Every other app's sound in stereo, for Bass + space. HibiQ plays its added layer back while this
/// runs, so hearing itself would be a feedback loop: a capture that cannot leave HibiQ out (an older
/// Windows, no WebView2 process found) is never swapped for one that hears the whole PC. It sends one
/// empty chunk, which tells the page it cannot, and ends.
pub fn start_others(send: impl Fn(Vec<u8>) -> bool + Send + 'static) -> Capture {
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    std::thread::spawn(move || {
        let _com = Com::init();
        let r = match webview_pid() {
            Some(pid) => unsafe { run_stereo(Source::AllBut(pid), &flag, &send) }.map_err(|e| e.to_string()),
            None => Err("no WebView2 process to leave out".into()),
        };
        if let Err(e) = r {
            crate::log::log("warn", &format!("other apps' sound: {e}"));
            send(Vec::new());
        }
        flag.store(true, Ordering::Relaxed);
    });
    Capture { stop }
}

/// The WebView2 browser process HibiQ started (a direct child, named msedgewebview2.exe). HibiQ's
/// sound plays in that process's audio service, a child of it, so the Cast stream listens there: process
/// loopback hears a process and its children, not its grandchildren (measured 13 December 2026).
pub fn webview_pid() -> Option<u32> {
    use windows::Win32::System::Diagnostics::ToolHelp::*;
    let me = std::process::id();
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut found = None;
        let mut more = Process32FirstW(snap, &mut e).is_ok();
        while more {
            let name = String::from_utf16_lossy(&e.szExeFile[..e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len())]);
            if e.th32ParentProcessID == me && name.eq_ignore_ascii_case("msedgewebview2.exe") {
                found = Some(e.th32ProcessID);
                break;
            }
            more = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = windows::Win32::Foundation::CloseHandle(snap);
        found
    }
}

/// The PC's speakers as they were before a live cast muted them: which device, and its own mute.
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct PcMute {
    pub(crate) device: String,
    pub(crate) was: bool,
}

/// Tests only: with HIBIQ_DATA_DIR and HIBIQ_TEST_FAKE_MUTE=1 both set, the PC's mute is a flag in
/// memory, so a test can check it without touching the real speakers. Never used otherwise.
fn fake_mute() -> bool {
    std::env::var_os("HIBIQ_DATA_DIR").is_some() && std::env::var("HIBIQ_TEST_FAKE_MUTE").as_deref() == Ok("1")
}
static FAKE_MUTED: AtomicBool = AtomicBool::new(false);
const FAKE_DEVICE: &str = "fake-test-endpoint";

/// COM for the current thread, undone when dropped. Only a successful init (S_OK or S_FALSE) is
/// undone; a thread that already runs COM in another mode (RPC_E_CHANGED_MODE) is left alone.
/// Declare it before any COM object so the objects are released first.
struct Com(bool);
impl Com {
    fn init() -> Com {
        Com(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok())
    }
}
impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

/// Mutes this PC's default speakers and says how to put them back. `before` gets how the speakers
/// are now and runs BEFORE the mute: it must save that (the crash marker); if it says false the PC
/// is left alone and this returns None. Loopback hears the sound before this mute is applied
/// (measured 13 December 2026: system and process loopback kept the full level with the PC muted
/// or at volume 0), so the speaker keeps playing.
pub fn mute_pc(before: impl FnOnce(&PcMute) -> bool) -> Option<PcMute> {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    if fake_mute() {
        let m = PcMute { device: FAKE_DEVICE.into(), was: FAKE_MUTED.load(Ordering::SeqCst) };
        if !before(&m) {
            return None;
        }
        FAKE_MUTED.store(true, Ordering::SeqCst);
        return Some(m);
    }
    let _com = Com::init();
    let step = |what: &str, e: windows::core::Error| crate::log::log("warn", &format!("mute PC: {what} failed: {e}"));
    unsafe {
        let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| step("device enumerator", e)).ok()?;
        let dev = en.GetDefaultAudioEndpoint(eRender, eConsole).map_err(|e| step("default output device", e)).ok()?;
        let id = dev.GetId().map_err(|e| step("device id", e)).ok()?;
        let device = id.to_string().unwrap_or_default();
        CoTaskMemFree(Some(id.0 as _));
        let vol: IAudioEndpointVolume = dev.Activate(CLSCTX_ALL, None).map_err(|e| step("volume control", e)).ok()?;
        let was = vol.GetMute().map_err(|e| step("read mute", e)).ok()?.as_bool();
        let m = PcMute { device, was };
        if !before(&m) {
            return None;
        }
        vol.SetMute(true, std::ptr::null()).map_err(|e| step("set mute", e)).ok()?;
        Some(m)
    }
}

/// is this PC's default output muted? (for tests and the panel)
pub fn pc_muted() -> Option<bool> {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    if fake_mute() {
        return Some(FAKE_MUTED.load(Ordering::SeqCst));
    }
    let _com = Com::init();
    unsafe {
        let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let vol: IAudioEndpointVolume = en.GetDefaultAudioEndpoint(eRender, eConsole).ok()?.Activate(CLSCTX_ALL, None).ok()?;
        Some(vol.GetMute().ok()?.as_bool())
    }
}

/// puts the speakers that `mute_pc` muted back as they were, even if another device is the default now
pub fn unmute_pc(m: PcMute) {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    if m.device == FAKE_DEVICE {
        // a marker from a fake run is never applied to real speakers
        if fake_mute() {
            FAKE_MUTED.store(m.was, Ordering::SeqCst);
        }
        return;
    }
    let _com = Com::init();
    unsafe {
        let Ok(en) = CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) else { return };
        let id: Vec<u16> = m.device.encode_utf16().chain(Some(0)).collect();
        let Ok(dev) = en.GetDevice(windows::core::PCWSTR(id.as_ptr())) else { return };
        if let Ok(vol) = dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) {
            let _ = vol.SetMute(m.was, std::ptr::null());
        }
    }
}

#[windows::core::implement(IActivateAudioInterfaceCompletionHandler)]
struct Activated(std::sync::mpsc::SyncSender<()>);
impl IActivateAudioInterfaceCompletionHandler_Impl for Activated_Impl {
    fn ActivateCompleted(&self, _op: windows::core::Ref<IActivateAudioInterfaceAsyncOperation>) -> windows::core::Result<()> {
        let _ = self.0.try_send(());
        Ok(())
    }
}

/// an audio client that hears only `pid` and the processes it started, or (`but`) everything except them
unsafe fn process_client(pid: u32, but: bool) -> windows::core::Result<IAudioClient> {
    use windows::core::Interface;
    use windows::Win32::System::Com::StructuredStorage::{PROPVARIANT, PROPVARIANT_0, PROPVARIANT_0_0, PROPVARIANT_0_0_0};
    use windows::Win32::System::Variant::VT_BLOB;
    let mut params = AUDIOCLIENT_ACTIVATION_PARAMS {
        ActivationType: AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK,
        Anonymous: AUDIOCLIENT_ACTIVATION_PARAMS_0 { ProcessLoopbackParams: AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS { TargetProcessId: pid, ProcessLoopbackMode: if but { PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE } else { PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE } } },
    };
    // never dropped: PROPVARIANT's drop would free the blob, which lives on this stack
    let pv = std::mem::ManuallyDrop::new(PROPVARIANT {
        Anonymous: PROPVARIANT_0 {
            Anonymous: std::mem::ManuallyDrop::new(PROPVARIANT_0_0 {
                vt: VT_BLOB,
                Anonymous: PROPVARIANT_0_0_0 { blob: windows::Win32::System::Com::BLOB { cbSize: std::mem::size_of::<AUDIOCLIENT_ACTIVATION_PARAMS>() as u32, pBlobData: &mut params as *mut _ as *mut u8 } },
                ..Default::default()
            }),
        },
    });
    let (tx, rx) = std::sync::mpsc::sync_channel(1);
    let handler: IActivateAudioInterfaceCompletionHandler = Activated(tx).into();
    let op = ActivateAudioInterfaceAsync(VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK, &IAudioClient::IID, Some(&*pv as *const PROPVARIANT), &handler)?;
    rx.recv_timeout(Duration::from_secs(5)).map_err(|_| windows::core::Error::from_hresult(windows::core::HRESULT(0x8000_000Au32 as i32)))?;
    let (mut hr, mut unk) = (windows::core::HRESULT(0), None);
    op.GetActivateResult(&mut hr, &mut unk)?;
    hr.ok()?;
    unk.ok_or_else(|| windows::core::Error::from_hresult(windows::core::HRESULT(0x8000_4005u32 as i32)))?.cast()
}

unsafe fn run_stereo(src: Source, stop: &AtomicBool, send: &impl Fn(Vec<u8>) -> bool) -> windows::core::Result<()> {
    // what Windows hands over: process loopback takes the format it is asked for (converted for us);
    // system loopback hands over the mix format, read below
    let pcm = WAVEFORMATEX { wFormatTag: 1, nChannels: 2, nSamplesPerSec: CAST_RATE, nAvgBytesPerSec: CAST_RATE * 4, nBlockAlign: 4, wBitsPerSample: 16, cbSize: 0 };
    let (client, channels, src_rate, fmt) = match src {
        Source::Process(pid) | Source::AllBut(pid) => {
            let c = process_client(pid, matches!(src, Source::AllBut(_)))?;
            c.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, 1_000_000, 0, &pcm, None)?;
            (c, 2usize, CAST_RATE as f64, Fmt::I16)
        }
        Source::System => {
            let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let dev = en.GetDefaultAudioEndpoint(eRender, eConsole)?;
            let c: IAudioClient = dev.Activate(CLSCTX_ALL, None)?;
            let wf = c.GetMixFormat()?;
            let w = *wf;
            let float = w.wFormatTag == 3 || (w.wFormatTag == 0xFFFE && (*(wf as *const WAVEFORMATEXTENSIBLE)).SubFormat.data1 == 3);
            let fmt = match (float, w.wBitsPerSample) {
                (true, 32) => Fmt::F32,
                (false, 16) => Fmt::I16,
                (false, 32) => Fmt::I32,
                _ => {
                    CoTaskMemFree(Some(wf as _));
                    return Err(windows::core::Error::from_hresult(windows::core::HRESULT(0x88890008u32 as i32)));
                }
            };
            let r = c.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 1_000_000, 0, wf, None);
            CoTaskMemFree(Some(wf as _));
            r?;
            (c, w.nChannels.max(1) as usize, w.nSamplesPerSec as f64, fmt)
        }
    };
    let cap: IAudioCaptureClient = client.GetService()?;
    client.Start()?;
    let step = src_rate / CAST_RATE as f64; // input frames per output frame
    let started = std::time::Instant::now();
    let mut made: u64 = 0; // output frames sent so far
    let mut pos = 0f64; // where the next output frame sits in the input
    let mut prev = [0f32; 2];
    let mut out: Vec<u8> = Vec::with_capacity(8192);
    // a speaker on the network is happy with 33 ms at a time; a layer over live music wants 10
    let chunk = CAST_RATE as usize / if matches!(src, Source::AllBut(_)) { 100 } else { 30 } * 4;
    let result = (|| -> windows::core::Result<()> {
        while !stop.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(10));
            while cap.GetNextPacketSize()? > 0 {
                let (mut data, mut frames, mut flags) = (std::ptr::null_mut(), 0u32, 0u32);
                cap.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                let silent = flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32) != 0;
                let at = |i: usize| -> f32 {
                    if silent {
                        return 0.0;
                    }
                    match fmt {
                        Fmt::F32 => *(data as *const f32).add(i),
                        Fmt::I16 => *(data as *const i16).add(i) as f32 / 32768.0,
                        Fmt::I32 => *(data as *const i32).add(i) as f32 / 2_147_483_648.0,
                    }
                };
                for f in 0..frames as usize {
                    // left and right; a mono device feeds both, extra channels are left out
                    let cur = [at(f * channels), at(f * channels + (channels > 1) as usize)];
                    // linear resampling: emit every output frame that falls between prev and cur
                    while pos < 1.0 {
                        for c in 0..2 {
                            let v = (prev[c] + (cur[c] - prev[c]) * pos as f32).clamp(-1.0, 1.0);
                            out.extend_from_slice(&((v * 32767.0) as i16).to_le_bytes());
                        }
                        made += 1;
                        pos += step;
                    }
                    pos -= 1.0;
                    prev = cur;
                }
                cap.ReleaseBuffer(frames)?;
            }
            // nothing playing: Windows sends no packets, so fill the gap with silence by the clock
            let due = (started.elapsed().as_secs_f64() * CAST_RATE as f64) as u64;
            if due > made + CAST_RATE as u64 / 10 {
                let gap = (due - made - CAST_RATE as u64 / 20) as usize;
                out.resize(out.len() + gap * 4, 0);
                made += gap as u64;
            }
            if out.len() >= chunk {
                if !send(std::mem::take(&mut out)) {
                    stop.store(true, Ordering::Relaxed);
                }
            }
        }
        Ok(())
    })();
    let _ = client.Stop();
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    #[test]
    fn capture_stops_when_dropped_or_listener_gone() {
        let c = Capture { stop: Arc::new(AtomicBool::new(false)) };
        let flag = c.stop.clone();
        assert!(!c.finished());
        drop(c);
        assert!(flag.load(Ordering::Relaxed));
        // a listener that went away sets the flag itself: finished() sees it
        let c = Capture { stop: Arc::new(AtomicBool::new(false)) };
        c.stop.store(true, Ordering::Relaxed);
        assert!(c.finished());
    }

    #[test]
    fn nap_wakes_when_stopped() {
        let stop = AtomicBool::new(true);
        let t = std::time::Instant::now();
        nap(&stop, Duration::from_secs(5));
        assert!(t.elapsed() < Duration::from_millis(500));
    }

    #[test]
    fn capture_retries_back_off() {
        let ms: Vec<u128> = (0..8).map(|n| retry_wait(n).as_millis()).collect();
        assert_eq!(ms, [500, 500, 1000, 2000, 5000, 10_000, 10_000, 10_000]);
    }

    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;

    /// level of `hz` in interleaved stereo i16 (Goertzel on the left channel), in dB below full scale
    fn tone_db(pcm: &[u8], hz: f64) -> f64 {
        let x: Vec<f64> = pcm.chunks_exact(4).map(|c| i16::from_le_bytes([c[0], c[1]]) as f64 / 32768.0).collect();
        if x.is_empty() {
            return -200.0;
        }
        let k = 2.0 * (2.0 * std::f64::consts::PI * hz / CAST_RATE as f64).cos();
        let (mut a, mut b) = (0.0, 0.0);
        for v in &x {
            let s = v + k * a - b;
            b = a;
            a = s;
        }
        let power = a * a + b * b - k * a * b;
        let amp = 2.0 * power.sqrt() / x.len() as f64;
        20.0 * amp.max(1e-10).log10()
    }

    /// a quiet 1234 Hz tone from this process for `secs` (about -50 dBFS)
    unsafe fn play_tone(secs: f64) {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).unwrap();
        let dev = en.GetDefaultAudioEndpoint(eRender, eConsole).unwrap();
        let render: IAudioClient = dev.Activate(CLSCTX_ALL, None).unwrap();
        let wf = render.GetMixFormat().unwrap();
        let (ch, rate) = ((*wf).nChannels as usize, (*wf).nSamplesPerSec as f64);
        render.Initialize(AUDCLNT_SHAREMODE_SHARED, 0, 2_000_000, 0, wf, None).unwrap();
        let out: IAudioRenderClient = render.GetService().unwrap();
        let size = render.GetBufferSize().unwrap();
        render.Start().unwrap();
        let (start, mut n) = (std::time::Instant::now(), 0u64);
        while start.elapsed().as_secs_f64() < secs {
            let free = size - render.GetCurrentPadding().unwrap_or(size);
            if free > 0 {
                let buf = out.GetBuffer(free).unwrap() as *mut f32;
                for f in 0..free as usize {
                    let v = 0.003 * (2.0 * std::f64::consts::PI * 1234.0 * n as f64 / rate).sin() as f32;
                    for c in 0..ch {
                        *buf.add(f * ch + c) = v;
                    }
                    n += 1;
                }
                out.ReleaseBuffer(free, 0).unwrap();
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        let _ = render.Stop();
        CoTaskMemFree(Some(wf as _));
    }

    /// helper for the test below: with HIBIQ_TONE_DEPTH=n it starts itself once more (n-1), and at 0 plays
    #[test]
    #[ignore]
    fn tone_child() {
        let depth: u32 = std::env::var("HIBIQ_TONE_DEPTH").ok().and_then(|d| d.parse().ok()).unwrap_or(0);
        if depth == 0 {
            unsafe { play_tone(3.5) };
        } else {
            let me = std::env::current_exe().unwrap();
            std::process::Command::new(me).args(["--ignored", "--exact", "os::imp::audio::tests::tone_child"]).env("HIBIQ_TONE_DEPTH", (depth - 1).to_string()).status().unwrap();
        }
    }

    /// HibiQ's sound comes from a grandchild (hibiq.exe > WebView2 browser > its audio service). Process
    /// loopback's "process tree" reaches children only, not grandchildren (measured), so HibiQ listens to
    /// WebView2's browser process. Here: a child starts a grandchild that plays; listening to the child
    /// hears it, listening to ourselves does not.
    ///   cargo test --release -- --ignored hears_through_the_middle --nocapture
    #[test]
    #[ignore]
    fn hears_through_the_middle() {
        let me = std::env::current_exe().unwrap();
        let mut kid = std::process::Command::new(me).args(["--ignored", "--exact", "os::imp::audio::tests::tone_child"]).env("HIBIQ_TONE_DEPTH", "1").spawn().unwrap();
        let listen = |pid: u32| {
            let buf = Arc::new(Mutex::new(Vec::<u8>::new()));
            let b2 = buf.clone();
            (start_stereo(Source::Process(pid), |_| {}, move |c| { b2.lock().unwrap().extend(c); true }), buf)
        };
        let (_a, middle) = listen(kid.id());
        let (_b, top) = listen(std::process::id());
        std::thread::sleep(Duration::from_millis(1800));
        middle.lock().unwrap().clear();
        top.lock().unwrap().clear();
        std::thread::sleep(Duration::from_millis(1000));
        let (m, t) = (tone_db(&middle.lock().unwrap(), 1234.0), tone_db(&top.lock().unwrap(), 1234.0));
        kid.wait().unwrap();
        println!("grandchild's tone: listening to its parent {m:.1} dB, to its grandparent {t:.1} dB");
        assert!(m > -60.0, "listening to the parent did not hear it ({m:.1} dB)");
    }

    /// puts the owner's volume and mute back, whatever happens
    struct Restore(IAudioEndpointVolume, f32, bool);
    impl Drop for Restore {
        fn drop(&mut self) {
            unsafe {
                let _ = self.0.SetMasterVolumeLevelScalar(self.1, std::ptr::null());
                let _ = self.0.SetMute(self.2, std::ptr::null());
            }
        }
    }

    /// Does loopback still hear HibiQ with the PC turned down or muted? Plays a very quiet 1234 Hz tone
    /// (about -50 dBFS) from this process for a few seconds, captures it with system loopback and with
    /// process loopback, and turns the PC's volume to 0, mutes it and sets this app's own volume to 0
    /// in turn, each for about a second. The owner's volume and mute are put back after.
    ///   cargo test --release -- --ignored loopback_vs_volume --nocapture
    #[test]
    #[ignore]
    fn loopback_vs_volume() {
        // changes the PC's real volume and mute: only with an explicit yes, never by --ignored alone
        if std::env::var("HIBIQ_TEST_REAL_AUDIO").as_deref() != Ok("1") {
            eprintln!("skipped: set HIBIQ_TEST_REAL_AUDIO=1 to let this test change the real volume");
            return;
        }
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).unwrap();
            let dev = en.GetDefaultAudioEndpoint(eRender, eConsole).unwrap();
            let vol: IAudioEndpointVolume = dev.Activate(CLSCTX_ALL, None).unwrap();
            let guard = Restore(vol.clone(), vol.GetMasterVolumeLevelScalar().unwrap(), vol.GetMute().unwrap().as_bool());
            // the tone, from this process
            let render: IAudioClient = dev.Activate(CLSCTX_ALL, None).unwrap();
            let wf = render.GetMixFormat().unwrap();
            let (ch, rate) = ((*wf).nChannels as usize, (*wf).nSamplesPerSec as f64);
            render.Initialize(AUDCLNT_SHAREMODE_SHARED, 0, 2_000_000, 0, wf, None).unwrap();
            let out: IAudioRenderClient = render.GetService().unwrap();
            let session: ISimpleAudioVolume = render.GetService().unwrap();
            let size = render.GetBufferSize().unwrap();
            let stop = Arc::new(AtomicBool::new(false));
            let tone_stop = stop.clone();
            let (r2, o2) = (render.clone(), out.clone());
            struct Send2<T>(T);
            unsafe impl<T> Send for Send2<T> {}
            let pair = Send2((r2, o2));
            let tone = std::thread::spawn(move || {
                let pair = pair;
                let (render, out) = &pair.0;
                let mut n = 0u64;
                let _ = render.Start();
                while !tone_stop.load(Ordering::Relaxed) {
                    let free = size - render.GetCurrentPadding().unwrap_or(size);
                    if free > 0 {
                        let buf = out.GetBuffer(free).unwrap() as *mut f32;
                        for f in 0..free as usize {
                            let v = 0.003 * (2.0 * std::f64::consts::PI * 1234.0 * n as f64 / rate).sin() as f32;
                            for c in 0..ch {
                                *buf.add(f * ch + c) = v;
                            }
                            n += 1;
                        }
                        out.ReleaseBuffer(free, 0).unwrap();
                    }
                    std::thread::sleep(Duration::from_millis(5));
                }
                let _ = render.Stop();
            });
            let got = |src: Source| {
                let buf = Arc::new(Mutex::new(Vec::<u8>::new()));
                let b2 = buf.clone();
                (start_stereo(src, |_| {}, move |c| { b2.lock().unwrap().extend(c); true }), buf)
            };
            let (_sys, sys) = got(Source::System);
            let (_pro, pro) = got(Source::Process(std::process::id()));
            std::thread::sleep(Duration::from_millis(1200));
            let measure = |name: &str| {
                sys.lock().unwrap().clear();
                pro.lock().unwrap().clear();
                std::thread::sleep(Duration::from_millis(900));
                let (s, p) = (tone_db(&sys.lock().unwrap(), 1234.0), tone_db(&pro.lock().unwrap(), 1234.0));
                println!("{name:<28} system loopback {s:>7.1} dB   process loopback {p:>7.1} dB");
            };
            measure("normal");
            vol.SetMasterVolumeLevelScalar(0.0, std::ptr::null()).unwrap();
            measure("PC volume 0");
            vol.SetMasterVolumeLevelScalar(guard.1, std::ptr::null()).unwrap();
            vol.SetMute(true, std::ptr::null()).unwrap();
            measure("PC muted");
            vol.SetMute(guard.2, std::ptr::null()).unwrap();
            session.SetMasterVolume(0.0, std::ptr::null()).unwrap();
            measure("this app's own volume 0");
            session.SetMasterVolume(1.0, std::ptr::null()).unwrap();
            session.SetMute(true, std::ptr::null()).unwrap();
            measure("this app muted in the mixer");
            session.SetMute(false, std::ptr::null()).unwrap();
            stop.store(true, Ordering::Relaxed);
            tone.join().unwrap();
            stop.store(true, Ordering::Relaxed);
            std::thread::sleep(Duration::from_millis(400));
            measure("tone stopped (background)");
            drop(guard);
            CoTaskMemFree(Some(wf as _));
        }
    }
}
