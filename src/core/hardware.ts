import { useEffect, useState } from 'react'

/**
 * The physical display a window sits on, as reported by the desktop shell (electron/displays.mjs):
 * built-in or external, scale, and a Mac's notch from AppKit. In a browser (no shell) nothing is
 * known and the camera glow falls back to the manual controls.
 */
export interface DisplayInfo {
  id: number
  platform: string
  internal: boolean
  bounds: { x: number; y: number; width: number; height: number }
  scaleFactor: number
  window: { x: number; y: number; width: number; height: number } | null
  notch: { x: number; width: number; height: number } | null
  camera: 'notch' | 'bezel' | 'none'
  cornerRadius: number
  displays: number
}

type Listener = (d: DisplayInfo | null) => void
let current: DisplayInfo | null = null
const subs = new Set<Listener>()
const publish = (d: DisplayInfo | null) => {
  current = d
  subs.forEach((f) => f(d))
}
let started = false
function start() {
  if (started) return
  started = true
  const g = window.hibiq
  if (g?.displayInfo) {
    g.displayInfo().then(publish).catch(() => publish(null))
    g.onDisplay?.(publish)
  }
  // tests and previews can simulate hardware (e.g. a notched MacBook) without the shell
  ;(window as unknown as { __hibiqDisplay?: Listener }).__hibiqDisplay = publish
}

export function useDisplay(): DisplayInfo | null {
  const [d, setD] = useState(current)
  useEffect(() => {
    start()
    subs.add(setD)
    setD(current)
    return () => void subs.delete(setD)
  }, [])
  return d
}

export interface CameraOpts {
  camera: 'auto' | 'on' | 'off'
  camPos: 'left' | 'center' | 'right'
  camOffset: number
  camSize: number
  notch: boolean // manual notch shape when nothing is detected
}

/** What to draw around the camera, in window CSS pixels. */
export type CameraShape =
  | { kind: 'none'; reason: string }
  | { kind: 'notch'; cx: number; w: number; h: number; detected: boolean }
  | { kind: 'halo'; cx: number; w: number; h: number }

export function cameraShape(o: CameraOpts, hw: DisplayInfo | null, win: { w: number; h: number }): CameraShape {
  if (o.camera === 'off') return { kind: 'none', reason: 'off' }
  const s = Math.max(0.5, Math.min(2, o.camSize))
  // where the window sits on its display: the camera only matters if the window reaches the top edge
  const wx = hw?.window?.x ?? 0
  const wy = hw?.window?.y ?? 0
  if (hw && wy > 4) return { kind: 'none', reason: 'window below the top edge' }
  const posX = (base: number) => (o.camPos === 'left' ? win.w * 0.2 : o.camPos === 'right' ? win.w * 0.8 : base) + o.camOffset

  if (hw?.notch) {
    const n = hw.notch
    const cx = n.x + n.width / 2 - wx
    return { kind: 'notch', cx: o.camPos === 'center' ? cx + o.camOffset : posX(cx), w: n.width * (o.camPos === 'center' ? 1 : s), h: n.height, detected: true }
  }
  const builtIn = hw?.internal ?? false
  if (o.camera === 'auto' && hw && !builtIn) return { kind: 'none', reason: 'external display' }
  if (o.camera === 'auto' && !hw) {
    // nothing detected (a browser, or detection failed): only what the user set by hand
    if (o.notch) return { kind: 'notch', cx: posX(win.w / 2), w: Math.min(220, win.w * 0.16) * s, h: Math.min(32, win.h * 0.035), detected: false }
    return { kind: 'none', reason: 'not detected' }
  }
  if (o.notch) return { kind: 'notch', cx: posX(win.w / 2), w: Math.min(220, win.w * 0.16) * s, h: Math.min(32, win.h * 0.035), detected: false }
  // a webcam in the top bezel: a soft halo hugging the top edge around it
  const center = (hw?.bounds ? hw.bounds.width / 2 - wx : win.w / 2)
  return { kind: 'halo', cx: posX(center), w: 150 * s, h: 34 * s }
}

export function describeHardware(hw: DisplayInfo | null): string {
  if (!hw) return 'Camera not detected here (no desktop shell), so use the controls below'
  const what = hw.notch ? 'built-in display with a camera notch' : hw.internal ? 'built-in display, camera in the bezel' : 'external display'
  return `${what}, ${hw.bounds.width}×${hw.bounds.height} at ${hw.scaleFactor}×${hw.displays > 1 ? `, one of ${hw.displays} displays` : ''}`
}
