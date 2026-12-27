// What each display physically is, for the camera-aware glow: built-in or external, its size,
// scale and work area, and on Macs with a notch the notch's exact shape.
//
// The notch comes from AppKit itself (NSScreen.safeAreaInsets and auxiliaryTopLeftArea /
// auxiliaryTopRightArea, macOS 12+), read through JavaScript for Automation so no native module
// has to be compiled. Anything that fails to answer is reported as "no notch".
import { screen } from 'electron'
import { execFile } from 'node:child_process'

let macScreens = [] // [{ frame: {x, y, w, h}, top, left: {x, w} | null, right: {x, w} | null }]

const JXA = `
ObjC.import('AppKit');
var out = [];
var list = $.NSScreen.screens;
for (var i = 0; i < list.count; i++) {
  var s = list.objectAtIndex(i), f = s.frame, o = { frame: { x: f.origin.x, y: f.origin.y, w: f.size.width, h: f.size.height }, top: 0, left: null, right: null };
  try {
    o.top = s.safeAreaInsets.top;
    var a = s.auxiliaryTopLeftArea, b = s.auxiliaryTopRightArea;
    if (a && a.size.width > 0) o.left = { x: a.origin.x, w: a.size.width };
    if (b && b.size.width > 0) o.right = { x: b.origin.x, w: b.size.width };
  } catch (e) {}
  out.push(o);
}
JSON.stringify(out);`

export function probeMacScreens() {
  if (process.platform !== 'darwin') return Promise.resolve([])
  return new Promise((resolve) => {
    execFile('osascript', ['-l', 'JavaScript', '-e', JXA], { timeout: 4000 }, (err, stdout) => {
      try {
        macScreens = err ? [] : JSON.parse(String(stdout).trim())
      } catch {
        macScreens = []
      }
      resolve(macScreens)
    })
  })
}

/** Notch in display-local DIPs ({ x, width, height }) or null. */
function notchFor(d) {
  // AppKit frames start bottom-left of the primary screen; match on size and horizontal position
  const m = macScreens.find((s) => Math.abs(s.frame.w - d.bounds.width) < 2 && Math.abs(s.frame.h - d.bounds.height) < 2 && Math.abs(s.frame.x - d.bounds.x) < 2)
  if (!m || !m.left || !m.right || m.top <= 0) return null
  const x = m.left.x + m.left.w - m.frame.x
  const width = m.right.x - (m.left.x + m.left.w)
  if (width <= 0 || width > d.bounds.width / 2) return null
  return { x, width, height: m.top }
}

export function describeDisplay(d, winBounds) {
  const notch = notchFor(d)
  return {
    id: d.id,
    platform: process.platform,
    internal: !!d.internal,
    bounds: d.bounds,
    workArea: d.workArea,
    scaleFactor: d.scaleFactor,
    rotation: d.rotation,
    // where this window sits on that display, so the renderer can place the camera in window space
    window: winBounds ? { x: winBounds.x - d.bounds.x, y: winBounds.y - d.bounds.y, width: winBounds.width, height: winBounds.height } : null,
    notch,
    camera: notch ? 'notch' : d.internal ? 'bezel' : 'none',
    // built-in Mac panels have rounded top corners; other panels are square to the pixel
    cornerRadius: process.platform === 'darwin' && d.internal ? 10 : 0,
    displays: screen.getAllDisplays().length,
  }
}

export function infoForWindow(win) {
  const b = win.getBounds()
  return describeDisplay(screen.getDisplayMatching(b), b)
}
