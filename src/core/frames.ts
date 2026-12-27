/**
 * The frame limiter: one place that slows every animation loop in the app (styles, 3D scenes,
 * the beat analyser) to 30 fps, on battery or when the user picks low power. Off, it is a plain
 * pass-through to the browser's own requestAnimationFrame.
 */
type Cb = (t: number) => void
const native = typeof window !== 'undefined' ? window.requestAnimationFrame.bind(window) : ((() => 0) as (cb: Cb) => number)
const nativeCancel = typeof window !== 'undefined' ? window.cancelAnimationFrame.bind(window) : () => {}
let cap = 0
let queue = new Map<number, Cb>()
let nextId = 1e9 // far from the browser's own ids, so a cancel always finds the right one
let running: Map<number, Cb> | null = null
let pumping = false
let last = 0

function pump(now: number) {
  // a little slack, or a 60 Hz display would land on every third frame
  if (cap && now - last < 1000 / cap - 4) return void native(pump)
  last = now
  const run = (running = queue)
  queue = new Map()
  pumping = false
  for (const cb of run.values()) {
    try {
      cb(now)
    } catch (e) {
      reportError(e)
    }
  }
  running = null
}

export function installFrameLimiter() {
  window.requestAnimationFrame = (cb) => {
    if (!cap) return native(cb)
    const id = nextId++
    queue.set(id, cb)
    if (!pumping) {
      pumping = true
      native(pump)
    }
    return id
  }
  window.cancelAnimationFrame = (id) => {
    if (id >= 1e9) {
      queue.delete(id)
      running?.delete(id) // a callback may cancel one later in the same batch
    } else nativeCancel(id)
  }
}
/** 0 = no limit */
export function limitFrames(fps: number) {
  cap = fps
}
export const frameCap = () => cap
