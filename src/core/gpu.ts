/**
 * GPU housekeeping shared by every style:
 *  - tracks each WebGL context the page creates and frees the ones whose canvas has left the page
 *    (a style that forgot to dispose cannot leak a context, which the browser caps at 16)
 *  - an automatic quality tier per style: a frame-rate governor steps a style down when it can't
 *    hold the display's refresh, and the tier sets the pixel-ratio cap and effect budgets
 *  - pauses page videos while the window is hidden or minimised
 */
import { frameCap } from './frames'

type Ctx = WebGLRenderingContext | WebGL2RenderingContext
const live = new Map<Ctx, HTMLCanvasElement>()
/** Contexts whose canvas has been on the page. Work canvases never are (the 3D text's letter atlas) and must be left alone. */
const shown = new WeakSet<Ctx>()
let installed = false
/** tracked contexts that trigger a sweep before the next one is created (the browser's cap is 16) */
const SOFT_CAP = 8

export function installGpuGuard() {
  if (installed || typeof HTMLCanvasElement === 'undefined') return
  installed = true
  const orig = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, type: string, opts?: unknown) => RenderingContext | null
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, opts?: unknown) {
    // Chromium drops the oldest contexts past 16 and those are the app's own (bar, nav). Free every
    // context a removed canvas left behind before a new one is made, however fast styles switch.
    if (/webgl/.test(type) && live.size >= SOFT_CAP) sweepGpu()
    const c = orig.call(this, type, opts)
    if (c && /webgl/.test(type)) {
      live.set(c as Ctx, this)
      if (this.isConnected) shown.add(c as Ctx)
    }
    return c
  } as typeof HTMLCanvasElement.prototype.getContext

  let paused: HTMLVideoElement[] = []
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      paused = [...document.querySelectorAll('video')].filter((v) => !v.paused)
      paused.forEach((v) => v.pause())
    } else {
      paused.forEach((v) => v.isConnected && void v.play().catch(() => {}))
      paused = []
    }
  })
  // style switches clear their own debounced sweep, so one more runs on a steady clock
  window.setInterval(sweepGpu, 4000)
  governor()
}

/** Free every WebGL context whose canvas has left the document. */
export function sweepGpu(): number {
  let n = 0
  for (const [gl, canvas] of live) {
    if (gl.isContextLost()) live.delete(gl)
    else if (canvas.isConnected) shown.add(gl)
    else if (shown.has(gl)) {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      live.delete(gl)
      n++
    }
  }
  return n
}
export const liveContexts = () => {
  for (const gl of live.keys()) if (gl.isContextLost()) live.delete(gl)
  return live.size
}

// ---- quality tiers -------------------------------------------------------------------------

/** 0 = full, 1 = reduced, 2 = low. */
export type Tier = 0 | 1 | 2
const tiers = new Map<string, Tier>()
let current = 'none'
let forced: Tier | null = null
const subs = new Set<(t: Tier) => void>()

export const quality = {
  get tier(): Tier {
    return forced ?? tiers.get(current) ?? 0
  },
  /** device-pixel-ratio cap for canvases */
  dpr(): number {
    const d = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1
    return Math.min(d, [1.75, 1.25, 1][this.tier])
  },
  /** multiplier for particle counts and other effect budgets */
  get budget(): number {
    return [1, 0.6, 0.35][this.tier]
  },
}
export function onQuality(cb: (t: Tier) => void) {
  subs.add(cb)
  return () => void subs.delete(cb)
}
/** low-power "on" pins the low tier; "off" pins full quality; auto lets the governor decide */
export function forceTier(t: Tier | null) {
  forced = t
  subs.forEach((f) => f(quality.tier))
}
/** the governor's measurements restart whenever the style changes */
export function setActiveStyle(id: string) {
  current = id
  window.setTimeout(sweepGpu, 1500)
  settleUntil = performance.now() + 2500
  window.dispatchEvent(new CustomEvent('hibiq:quality', { detail: quality.tier }))
}
let settleUntil = 0

function governor() {
  // estimate the display's refresh from the fastest steady frames, then watch rolling 3 s windows
  let last = performance.now()
  let refresh = 60
  const fast: number[] = []
  let winStart = last
  let frames = 0
  const frame = (now: number) => {
    requestAnimationFrame(frame)
    const dt = now - last
    last = now
    // a deliberate 30 fps cap says nothing about what this GPU can do
    if (document.hidden || dt > 250 || frameCap() === 30) {
      winStart = now
      frames = 0
      return
    }
    if (fast.length < 120) {
      fast.push(dt)
      if (fast.length === 120) refresh = Math.min(240, Math.max(30, 1000 / [...fast].sort((a, b) => a - b)[30]))
    }
    if (now < settleUntil) {
      winStart = now
      frames = 0
      return
    }
    frames++
    if (now - winStart >= 3000) {
      const fps = (frames * 1000) / (now - winStart)
      winStart = now
      frames = 0
      const t = tiers.get(current) ?? 0
      if (forced === null && fps < Math.min(refresh * 0.8, 50) && t < 2) {
        tiers.set(current, (t + 1) as Tier)
        settleUntil = now + 2000
        subs.forEach((f) => f(quality.tier))
        window.dispatchEvent(new CustomEvent('hibiq:quality', { detail: quality.tier }))
      }
    }
  }
  requestAnimationFrame(frame)
}

/** dev and perf-test hook */
if (typeof window !== 'undefined') (window as unknown as { __hibiqGpu?: unknown }).__hibiqGpu = { quality, liveContexts, sweepGpu, tiers }
