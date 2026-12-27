/**
 * What a DJ needs to know about one of the listener's own files, read from its samples: tempo, key,
 * energy, where the music proper starts and ends, and exactly where the bars fall near both places.
 */
import type { Key } from './djplan'
import { beatsPerMinute, energyIn, keyOf } from './tempo'

export interface Facts {
  ms: number
  /** 0 when there is no steady beat */
  bpm: number
  key: Key | null
  energy: number
  /** the intro is over, and the outro starts (ms) */
  inAt: number
  outAt: number
  /** a bar starts here, near the intro's end and near the outro (ms) */
  inBar: number
  outBar: number
}
const HOP_S = 0.005

interface Onsets {
  /** how much louder the low end gets at every 5 ms, relative to before: when kicks fall, also quiet ones */
  rise: Float32Array
  /** the low end itself: which kick is the hardest */
  level: Float32Array
}
function onsets(x: Float32Array, rate: number): Onsets {
  const hop = Math.round(rate * HOP_S)
  const rise = new Float32Array(Math.floor(x.length / hop))
  const level = new Float32Array(rise.length)
  const k = 1 - Math.exp((-2 * Math.PI * 160) / rate)
  let low = 0
  let was = -9
  for (let f = 0; f < rise.length; f++) {
    let e = 0
    for (let i = f * hop; i < (f + 1) * hop; i++) {
      low += (x[i] - low) * k
      e += low * low
    }
    const db = Math.log10(e / hop + 1e-7)
    rise[f] = Math.max(0, db - was)
    level[f] = Math.sqrt(e / hop)
    was = db
  }
  return { rise, level }
}

/** the tempo made exact and the start of a bar near `at` (ms), from 16 s of onsets around it */
export function gridAt({ rise: on, level }: Onsets, hopMs: number, at: number, bpm: number): { bpm: number; bar: number } {
  const from = Math.max(0, Math.min(on.length - 1, Math.round((at - 8000) / hopMs)))
  const to = Math.min(on.length, from + Math.round(16_000 / hopMs))
  const near = (i: number) => (on[i] ?? 0) + 0.6 * ((on[i - 1] ?? 0) + (on[i + 1] ?? 0))
  let best = { score: -1, period: 0, start: 0 }
  for (let c = -15; c <= 15; c++) {
    const period = 60_000 / (bpm * (1 + c / 1000)) / hopMs
    for (let start = 0; start < period; start++) {
      let sum = 0
      let n = 0
      for (let i = from + start; i < to; i += period, n++) sum += near(Math.round(i))
      if (n && sum / n > best.score) best = { score: sum / n, period, start }
    }
  }
  // closer than 5 ms: the same search in finer steps around the best, reading between the points
  const between = (i: number) => near(Math.floor(i)) * (1 - (i % 1)) + near(Math.floor(i) + 1) * (i % 1)
  const rough = best
  best = { ...best, score: -1 }
  for (let c = -10; c <= 10; c++) {
    const period = rough.period * (1 + c / 10_000)
    for (let start = rough.start - 2; start <= rough.start + 2; start += 0.2) {
      let sum = 0
      let n = 0
      for (let i = from + Math.max(0, start); i < to; i += period, n++) sum += between(i)
      if (n && sum / n > best.score) best = { score: sum / n, period, start: Math.max(0, start) }
    }
  }
  // of the four beats, the one that hits hardest is taken as the first of the bar
  let bar = { sum: -1, k: 0 }
  for (let k = 0; k < 4; k++) {
    let sum = 0
    let n = 0
    for (let i = from + best.start + k * best.period; i < to; i += best.period * 4, n++) for (let j = 0; j < 12; j++) sum += level[Math.round(i) + j] ?? 0
    if (n && sum / n > bar.sum) bar = { sum: sum / n, k }
  }
  return { bpm: 60_000 / (best.period * hopMs), bar: (from + best.start + bar.k * best.period) * hopMs }
}

export function factsOf(x: Float32Array, rate: number): Facts {
  const ms = (x.length / rate) * 1000
  const win = rate * 2
  const loud: number[] = []
  for (let i = 0; i + win <= x.length; i += win) {
    let e = 0
    for (let j = i; j < i + win; j += 2) e += x[j] * x[j]
    loud.push(Math.sqrt(e / (win / 2)))
  }
  const mid = [...loud].sort((a, b) => a - b)[loud.length >> 1] ?? 0
  const full = loud.map((v) => v >= mid * 0.6)
  const inAt = Math.max(0, full.indexOf(true)) * 2000
  const last = full.lastIndexOf(true)
  const outAt = last < 0 ? ms : Math.min(ms, (last + 1) * 2000)
  const c = (inAt + outAt) / 2000
  const body = x.subarray(Math.max(0, Math.round((c - 15) * rate)), Math.round((c + 15) * rate))
  const rough = beatsPerMinute(body, rate)
  const facts = { ms, bpm: 0, key: keyOf(body, rate), energy: energyIn(body, rate), inAt, outAt, inBar: inAt, outBar: outAt }
  if (!rough) return facts
  const on = onsets(x, rate)
  const hopMs = (Math.round(rate * HOP_S) / rate) * 1000
  const a = gridAt(on, hopMs, inAt + 8000, rough)
  const b = gridAt(on, hopMs, outAt - 8000, rough)
  return { ...facts, bpm: Math.round(((a.bpm + b.bpm) / 2) * 100) / 100, inBar: a.bar, outBar: b.bar }
}

/** the next song runs unheard this long before the blend, to be moved exactly onto the beat (ms) */
export const LEAD = 2500

export interface FileMix {
  /** both beats run at one speed: a long blend with the bass handed over; else a short echo out */
  matched: boolean
  /** the listener wants soft fades only: one sinks while the other comes up, nothing else */
  soft: boolean
  /** where the outgoing song starts to leave and the incoming one starts (ms), and for how long */
  at: number
  enter: number
  fade: number
  /** the incoming song's speed during the blend, and one beat of the outgoing song (ms) */
  rate: number
  beat: number
}
/** how one file goes into the next: bar on bar, the old outro over the new intro */
export function mixFiles(a: Facts, b: Facts, bars = 8, soft = false): FileMix {
  if (soft) {
    const fade = Math.min(12_000, a.ms * 0.2)
    return { matched: false, soft, at: Math.max(0, Math.min(a.ms - fade - 500, a.outAt - fade / 2)), enter: Math.max(0, b.inAt - fade), fade, rate: 1, beat: 0 }
  }
  const beat = a.bpm ? 60_000 / a.bpm : 0
  let rate = 0
  if (a.bpm && b.bpm) for (const k of [1, 2, 0.5]) if (Math.abs((a.bpm * k) / b.bpm - 1) <= 0.07) rate ||= (a.bpm * k) / b.bpm
  const matched = !!rate
  const bar = beat * 4
  let n = matched ? bars : 1
  while (n > 1 && (bar * n > 20_000 || bar * n > a.ms * 0.2)) n /= 2
  const fade = bar ? bar * n : 3000
  const latest = a.ms - fade - 500
  let at = Math.min(latest, matched ? a.outAt - fade / 2 : a.outAt - fade)
  if (bar) at = a.outBar + Math.round((at - a.outBar) / bar) * bar
  while (bar && at > latest) at -= bar
  const barB = b.bpm ? 240_000 / b.bpm : 0
  // the new song's intro runs under the old one; a cut goes straight to where its music starts
  let enter = Math.max(0, matched ? b.inAt - fade * rate : b.inAt)
  if (barB) enter = b.inBar + Math.round((enter - b.inBar) / barB) * barB
  // it needs some of itself before the blend, to be moved onto the beat unheard
  while (barB && enter < (matched ? LEAD * rate : 0)) enter += barB
  return { matched, soft, at: Math.max(0, at), enter, fade, rate: rate || 1, beat }
}

/**
 * A matched blend that was missed or broken off needs its run-up again: the next bar that leaves room
 * for it, or null when the song has no room left (it then simply ends).
 */
export function laterStart(m: Pick<FileMix, 'at' | 'beat' | 'fade'>, pos: number, ms: number): number | null {
  const bar = m.beat * 4
  const at = m.at + Math.max(0, Math.ceil((pos + LEAD - m.at) / bar)) * bar
  return at + m.fade <= ms - 300 ? at : null
}
