/**
 * The startup film's sound: three recordings (public/intro, makers in src/ui/credits.ts). A rush of air that peaks as
 * the Q opens, the low hit under it, and the last chord of a piano ringing as "Ready to Q the music" comes up.
 * Quiet, on its own output, and gone when the film is. `cue` is called with the film's time, so it stays with the picture.
 */
import { T } from './scene'

/** the rush is at its loudest this long after it starts (ms) */
const PEAK = 1150
const CUES: [at: number, file: string, gain: number][] = [[T.through - PEAK, 'rush', 0.5], [T.through, 'hit', 0.55], [T.ready, 'chord', 0.6]]

export function filmSound() {
  let ctx: AudioContext
  try { ctx = new AudioContext() } catch { return null }
  void ctx.resume().catch(() => {})
  const out = ctx.createGain()
  out.gain.value = 0.7
  out.connect(ctx.destination)
  const clips = CUES.map(([, file]) => fetch(`./intro/${file}.m4a`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch(() => null))
  let next = 0
  return {
    cue(t: number) {
      while (next < CUES.length && t >= CUES[next][0]) {
        const [at, , gain] = CUES[next]
        const due = ctx.currentTime - (t - at) / 1000
        void clips[next++].then((buffer) => {
          const late = ctx.currentTime - due
          if (!buffer || ctx.state === 'closed' || late > 0.8) return // too late to fit the picture: better silent
          const s = ctx.createBufferSource(), g = ctx.createGain()
          s.buffer = buffer
          g.gain.value = gain
          s.connect(g).connect(out)
          s.start(0, Math.max(0, late))
        })
      }
    },
    /** let the last of it ring, then give the output back */
    stop(fast = false) {
      out.gain.setTargetAtTime(0, ctx.currentTime, fast ? 0.06 : 0.7)
      window.setTimeout(() => void ctx.close().catch(() => {}), fast ? 400 : 3200)
    },
  }
}
