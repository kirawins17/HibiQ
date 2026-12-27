// A small local log, for when something goes wrong. It never leaves the computer unless the user
// exports it. No song titles, no file names: only what the app itself did and any error text.
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

static FILE: OnceLock<PathBuf> = OnceLock::new();
static STARTED: OnceLock<Instant> = OnceLock::new();
const MAX: u64 = 512 * 1024;

pub fn init(data_dir: &Path) {
    let _ = FILE.set(data_dir.join("logs").join("hibiq.log"));
}

/// call first thing in main: `since_start` counts from here (a few ms after the process began)
pub fn mark_start() {
    let _ = STARTED.set(Instant::now());
}

/// milliseconds since `mark_start` (0 if it was never called)
pub fn since_start() -> u128 {
    STARTED.get().map_or(0, |t| t.elapsed().as_millis())
}

/// a start-up timing line: "t+123ms what happened" (for the cold start split)
pub fn at(what: &str) {
    log("info", &format!("t+{}ms {what}", since_start()));
}

pub fn file() -> Option<&'static PathBuf> {
    FILE.get()
}

/// user folder names are personal: keep them out of the log
pub fn scrub(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let lower = s.to_ascii_lowercase();
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        let rest = &lower[i..];
        let hit = [":\\users\\", ":/users/", "/users/", "/home/"].iter().find(|p| rest.starts_with(**p));
        if let Some(p) = hit {
            out.push_str(&s[i..i + p.len()]);
            out.push('~');
            i += p.len();
            // a Windows user folder may hold a space ("John Smith")
            let windows = p.starts_with(':');
            while i < b.len() && !matches!(b[i], b'\\' | b'/' | b'\n' | b'"' | b'\'') && (windows || !matches!(b[i], b' ' | b'\t')) {
                i += 1;
            }
            continue;
        }
        let ch = s[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out.chars().take(2000).collect()
}

fn stamp() -> String {
    let d = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = d.as_secs() as i64;
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    // civil-from-days (Howard Hinnant), enough for an ISO timestamp without a date crate
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + if month <= 2 { 1 } else { 0 };
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z", rem / 3600, rem / 60 % 60, rem % 60, d.subsec_millis())
}

pub fn log(level: &str, msg: &str) {
    let Some(path) = FILE.get() else { return };
    // a full or read-only disk must not take the app down
    let _ = (|| -> std::io::Result<()> {
        fs::create_dir_all(path.parent().unwrap())?;
        if fs::metadata(path).map(|m| m.len() > MAX).unwrap_or(false) {
            fs::rename(path, path.with_extension("log.1"))?;
        }
        let mut f = OpenOptions::new().create(true).append(true).open(path)?;
        writeln!(f, "{} {} {}", stamp(), level, scrub(msg))
    })();
}

#[cfg(test)]
mod tests {
    #[test]
    fn scrubs_user_folders() {
        assert_eq!(super::scrub(r"C:\Users\someone\AppData x"), r"C:\Users\~\AppData x");
        assert_eq!(super::scrub(r"C:\Users\John Smith\x"), r"C:\Users\~\x");
        assert_eq!(super::scrub("/home/me/file"), "/home/~/file");
    }

    #[test]
    fn start_clock_counts_up() {
        super::mark_start();
        let a = super::since_start();
        std::thread::sleep(std::time::Duration::from_millis(5));
        assert!(super::since_start() >= a + 4);
    }
}
