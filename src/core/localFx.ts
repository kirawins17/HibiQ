/**
 * Leaving one of the listener's own files for another song, the DJ way. These files have samples, so
 * the real effects that YouTube's player does not allow work here: the last beat stutters in halves
 * and quarters, the last of it plays backwards, a low-pass filter closes over it and an echo in time
 * with the song carries it under whatever starts next. Only while DJMIZ is on; a file that ends
 * by itself is never touched. Nothing is stored: the samples are dropped with the file.
 */
import { useSettings } from '@/state/settings'
import { logMix } from './mixLayers'
import { beatsPerMinute } from './tempo'

const RATE = 22050
/** longer files are not read: their samples would take too much memory */
const MAX_S = 12 * 60
/** beats of the exit: the last beat repeated as these parts, then one beat backwards */
const PARTS = [1, 0.5, 0.5, 0.25, 0.25, 0.25, 0.25]
export const EXIT_BEATS = 4

/** the exit from `at` (a sample index): stutters of the beat just heard, then that beat backwards */
export function exitSamples(x: Float32Array, rate: number, at: number, beatMs: number): Float32Array {
  const beat = Math.round((beatMs / 1000) * rate)
  const from = at - beat
  const out = new Float32Array(beat * EXIT_BEATS)
  if (from < 0 || at > x.length) return out
  const edge = Math.min(Math.round(rate * 0.003), beat >> 4) // 3 ms fades: no clicks at the cuts
  const put = (pos: number, len: number, read: (i: number) => number) => {
    for (let i = 0; i < len && pos + i < out.length; i++) out[pos + i] = read(i) * Math.min(1, i / edge, (len - 1 - i) / edge)
  }
  let pos = 0
  for (const p of PARTS) {
    const len = Math.round(beat * p)
    put(pos, len, (i) => x[from + i])
    pos += len
  }
  put(beat * (EXIT_BEATS - 1), beat, (i) => x[at - 1 - i])
  return out
}

/** put the exit through a closing low-pass filter and a beat-timed echo, into `dest`; returns its length (s) */
export function exitGraph(c: BaseAudioContext, dry: Float32Array, rate: number, beatMs: number, volume: number, when: number, dest: AudioNode): { length: number; src: AudioBufferSourceNode } {
  const buf = c.createBuffer(1, dry.length, rate)
  buf.getChannelData(0).set(dry)
  const src = c.createBufferSource()
  src.buffer = buf
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(9000, when)
  lp.frequency.exponentialRampToValueAtTime(500, when + buf.duration)
  const level = c.createGain()
  level.gain.setValueAtTime(volume, when)
  level.gain.linearRampToValueAtTime(volume * 0.35, when + buf.duration)
  const echo = c.createDelay(2)
  echo.delayTime.value = Math.min(1.9, (beatMs * 0.75) / 1000)
  const back = c.createGain()
  back.gain.value = 0.42
  src.connect(lp).connect(level)
  level.connect(dest)
  level.connect(echo)
  echo.connect(back).connect(echo)
  back.connect(dest)
  src.start(when)
  return { length: buf.duration + (beatMs * 0.75 * 5) / 1000, src }
}

/**
 * Get a file ready for its exit (read in the background while it plays). Call the returned function
 * when the file is being left: `forNext` when another HibiQ song takes over and this PC was the one
 * playing (a plain stop stays plain, and so does a file on a Cast speaker).
 */
export function armExit(file: Blob, el: HTMLMediaElement): (forNext: boolean) => void {
  let x: Float32Array | null = null
  let beat = 500
  let gone = false
  const timer = setTimeout(() => {
    if (gone || !useSettings.getState().djMix || !(el.duration < MAX_S)) return
    void (async () => {
      const b = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer())
      if (gone) return
      const l = b.getChannelData(0)
      const r = b.numberOfChannels > 1 ? b.getChannelData(1) : l
      const mono = new Float32Array(l.length)
      for (let i = 0; i < mono.length; i++) mono[i] = (l[i] + r[i]) / 2
      const mid = mono.length >> 1
      const bpm = beatsPerMinute(mono.subarray(Math.max(0, mid - 15 * RATE), mid + 15 * RATE), RATE)
      if (bpm) beat = 60_000 / bpm
      x = mono
      logMix('local-ready', { bpm })
    })().catch(() => {})
  }, 3000)
  return (forNext) => {
    gone = true
    clearTimeout(timer)
    if (!forNext || !x || el.paused || el.ended || el.muted || !el.volume || !useSettings.getState().djMix) return
    play(exitSamples(x, RATE, Math.round(el.currentTime * RATE), beat), beat, el.volume)
    x = null
  }
}

function play(dry: Float32Array, beat: number, volume: number) {
  const c = new AudioContext()
  const master = c.createGain()
  master.connect(c.destination)
  const { length } = exitGraph(c, dry, RATE, beat, volume, c.currentTime + 0.01, master)
  logMix('local-exit', { beat: Math.round(beat), effects: 'stutter reverse lowpass echo', length: +length.toFixed(2) })
  const end = () => {
    clearTimeout(t)
    off()
    if (c.state !== 'closed') void c.close()
  }
  const t = setTimeout(end, length * 1000 + 100)
  const off = useSettings.subscribe((s) => !s.djMix && (logMix('local-exit-stop'), end()))
}
