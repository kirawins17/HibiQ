/**
 * The easter egg chime: a calm but urgent double chime, synthesised with WebAudio (no sound files).
 * Two soft bell strokes a fifth apart, the second a little higher and quicker, so it asks for
 * attention without startling. `times` repeats the pair.
 */
export interface Note { at: number; hz: number; dur: number; gain: number }

const PAIR_GAP_S = 1.3
const PAIR_TAIL_S = 1.25

/** the notes of `times` double chimes, in seconds from now */
export function chimeNotes(times = 1): Note[] {
  const out: Note[] = []
  for (let i = 0; i < Math.max(1, Math.min(3, Math.round(times))); i++) {
    const t = i * PAIR_GAP_S
    out.push({ at: t, hz: 659.25, dur: 1.0, gain: 0.16 }, { at: t + 0.2, hz: 987.77, dur: 1.05, gain: 0.14 })
  }
  return out
}
/** how long `times` double chimes take to ring out, ms */
export const chimeMs = (times = 1) => Math.round(((Math.max(1, Math.min(3, Math.round(times))) - 1) * PAIR_GAP_S + PAIR_TAIL_S) * 1000)

let ctx: AudioContext | null = null
let idle = 0

/** strike these notes: `partials` colour each one, `attack` is how fast it speaks */
function strike(notes: Note[], partials: readonly (readonly [number, number])[], attack: number, delay: number) {
  try {
    ctx ??= new AudioContext()
    const c = ctx
    void c.resume()
    const t0 = c.currentTime + delay
    // an open context costs the processor a little for as long as it runs: it sleeps when the last note is out
    clearTimeout(idle)
    idle = window.setTimeout(() => void c.suspend(), (delay + Math.max(...notes.map((n) => n.at + n.dur))) * 1000 + 3000)
    for (const n of notes) {
      const g = c.createGain()
      g.gain.setValueAtTime(0.0001, t0 + n.at)
      g.gain.exponentialRampToValueAtTime(n.gain, t0 + n.at + attack)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.dur)
      g.connect(c.destination)
      for (const [mul, level] of partials) {
        const o = c.createOscillator()
        const v = c.createGain()
        v.gain.value = level
        o.type = 'sine'
        o.frequency.value = n.hz * mul
        o.connect(v).connect(g)
        o.start(t0 + n.at)
        o.stop(t0 + n.at + n.dur + 0.05)
      }
    }
  } catch { /* no audio device: what it announces still shows */ }
}

/** a sine for the body, a quiet inharmonic partial for the bell */
export const playChime = (times = 1) => strike(chimeNotes(times), [[1, 1], [2.76, 0.18]], 0.01, 0.03)

/**
 * The badge ping: one bright, glassy strike (two partials a twelfth apart over a soft fundamental) with a
 * quick shimmer a beat later, so winning sounds like a win and not like the easter egg's call.
 */
const PING_NOTES: Note[] = [
  { at: 0, hz: 1318.5, dur: 1.4, gain: 0.15 },
  { at: 0, hz: 659.25, dur: 0.9, gain: 0.06 },
  { at: 0.11, hz: 1975.5, dur: 1.1, gain: 0.08 },
]
export const playPing = () => strike(PING_NOTES, [[1, 1], [3, 0.12], [4.2, 0.05]], 0.004, 0.02)

/** the style wheel: a dry tick for each name that passes, never faster than a dial can click */
let ticked = 0
export function playTick() {
  const now = performance.now()
  if (now - ticked < 34) return
  ticked = now
  strike([{ at: 0, hz: 2350, dur: 0.022, gain: 0.034 }, { at: 0, hz: 410, dur: 0.028, gain: 0.03 }], [[1, 1], [2.31, 0.4]], 0.001, 0.002)
}
/** and the notch it falls into when it stops: lower and rounder, in two parts like a real detent */
export const playDetent = () => strike([{ at: 0, hz: 1500, dur: 0.02, gain: 0.05 }, { at: 0.018, hz: 172, dur: 0.11, gain: 0.13 }], [[1, 1], [2.02, 0.25]], 0.0015, 0.002)
