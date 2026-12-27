//! Display facts, keeping the screen awake and the mouse button.
use std::collections::HashMap;
use std::process::{Child, Command};
use std::sync::Mutex;

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGGetActiveDisplayList(max: u32, ids: *mut u32, count: *mut u32) -> i32;
    fn CGDisplayIsBuiltin(id: u32) -> u32;
    fn CGDisplayRotation(id: u32) -> f64;
    fn CGDisplayModelNumber(id: u32) -> u32;
    fn CGEventSourceButtonState(state: i32, button: u32) -> bool;
}

/// `caffeinate` is the system's own tool for this; tied to our process, it can never outlive HibiQ
static AWAKE: Mutex<Option<Child>> = Mutex::new(None);

pub fn keep_awake(on: bool) {
    let mut g = AWAKE.lock().unwrap();
    if on && g.is_none() {
        let me = std::process::id().to_string();
        match Command::new("/usr/bin/caffeinate").args(["-d", "-i", "-w", &me]).spawn() {
            Ok(c) => *g = Some(c),
            Err(e) => crate::log::log("warn", &format!("keep awake: {e}")),
        }
    } else if !on {
        if let Some(mut c) = g.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}

pub fn awake() -> bool {
    AWAKE.lock().unwrap().is_some()
}

pub fn left_button_down() -> bool {
    unsafe { CGEventSourceButtonState(0, 0) }
}

fn displays() -> Vec<u32> {
    let (mut ids, mut n) = ([0u32; 16], 0u32);
    if unsafe { CGGetActiveDisplayList(16, ids.as_mut_ptr(), &mut n) } != 0 {
        return vec![];
    }
    ids[..(n as usize).min(16)].to_vec()
}
/// the name Tauri gives a Mac's monitor (tao: the display's model number)
fn name_of(id: u32) -> String {
    format!("Monitor #{}", unsafe { CGDisplayModelNumber(id) })
}

pub fn internal_displays() -> HashMap<String, bool> {
    displays().into_iter().map(|id| (name_of(id), unsafe { CGDisplayIsBuiltin(id) } != 0)).collect()
}

pub fn rotation(name: &str) -> u32 {
    displays().into_iter().find(|id| name_of(*id) == name).map_or(0, |id| unsafe { CGDisplayRotation(id) }.round().rem_euclid(360.0) as u32)
}

/// (plugged in, 0 to 1), from the system's own `pmset`; None on a Mac without a battery
pub fn battery() -> Option<(bool, f64)> {
    let o = Command::new("/usr/bin/pmset").args(["-g", "batt"]).output().ok()?;
    read_battery(&String::from_utf8_lossy(&o.stdout))
}
fn read_battery(t: &str) -> Option<(bool, f64)> {
    let end = t.find('%')?;
    let digits: String = t[..end].chars().rev().take_while(char::is_ascii_digit).collect::<Vec<_>>().into_iter().rev().collect();
    Some((t.contains("'AC Power'"), digits.parse::<f64>().ok()?.clamp(0.0, 100.0) / 100.0))
}

#[cfg(test)]
mod tests {
    #[test]
    fn battery_text() {
        let on = "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t23%; discharging; 1:58 remaining present: true\n";
        assert_eq!(super::read_battery(on), Some((false, 0.23)));
        assert_eq!(super::read_battery(&on.replace("Battery Power", "AC Power").replace("23%", "100%")), Some((true, 1.0)));
        assert_eq!(super::read_battery("Now drawing from 'AC Power'\n"), None);
    }
}
