/**
 * What DJMIZ remembers, only on this PC: how each change between two songs went (kept, or skipped soon
 * after), and where a video's beat falls once it has been heard. BPM, key and energy live in core/tempo,
 * plays and likes in core/taste.
 */
import { songKey } from './taste'
import type { Technique } from './djplan'

interface S { title: string; artist: string }
interface Change { pair: string; tech: Technique; ok: boolean }
interface Memory { changes: Change[]; beats: Record<string, [number, number]> }

const KEY = 'hibiq.djmiz'
/** a skip this soon after a change speaks about the change */
export const SOON = 40_000

function load(): Memory {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Memory>
    return { changes: Array.isArray(v.changes) ? v.changes : [], beats: v.beats ?? {} }
  } catch {
    return { changes: [], beats: {} }
  }
}
function save(m: Memory) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ changes: m.changes.slice(-400), beats: Object.fromEntries(Object.entries(m.beats).slice(-800)) }))
  } catch {
    /* full: nothing is learnt this time */
  }
}
const pairOf = (a: S, b: S) => `${songKey(a.title, a.artist)}>${songKey(b.title, b.artist)}`

export function rememberChange(a: S, b: S, tech: Technique, ok: boolean) {
  const m = load()
  m.changes.push({ pair: pairOf(a, b), tech, ok })
  save(m)
}
/** 0.3 to 1.3: how this listener took each move so far */
export function likedMoves(): (t: Technique) => number {
  const { changes } = load()
  return (t) => {
    const mine = changes.filter((c) => c.tech === t).slice(-12)
    const ok = mine.filter((c) => c.ok).length
    return 0.3 + (ok + 7) / (mine.length + 10)
  }
}
/** was `b` skipped away right after `a` the last time? */
export function badPair(a: S, b: S): boolean {
  return load().changes.findLast((c) => c.pair === pairOf(a, b))?.ok === false
}

/** half a minute of a video: a small error in the tempo cannot add up to a beat inside one */
const slot = (video: string, at: number) => `${video}:${Math.floor(at / 30_000)}`
/** the slot being heard now; written out when the next one starts or someone asks */
let hearing: { k: string; x: number; y: number } | null = null
function flush() {
  if (!hearing) return
  const m = load()
  delete m.beats[hearing.k]
  m.beats[hearing.k] = [+hearing.x.toFixed(2), +hearing.y.toFixed(2)]
  save(m)
}
/** a beat was heard at `at` (ms into the video) */
export function learnBeat(video: string, at: number, beat: number) {
  const k = slot(video, at)
  if (hearing?.k !== k) {
    flush()
    const [x, y] = load().beats[k] ?? [0, 0]
    hearing = { k, x, y }
  }
  const a = (2 * Math.PI * (at % beat)) / beat
  hearing.x = hearing.x * 0.9 + Math.cos(a)
  hearing.y = hearing.y * 0.9 + Math.sin(a)
}
/**
 * Where the beat falls near `at` (ms, 0 to `beat`), or null when it was not heard clearly there. The
 * sum tops out at 10 when every beat agrees; beats at random reach about 2.
 */
export function heardPhase(video: string, at: number, beat: number): number | null {
  flush()
  const v = load().beats[slot(video, at)]
  if (!v || !beat || Math.hypot(...v) < 6) return null
  return (((Math.atan2(v[1], v[0]) / (2 * Math.PI)) * beat) + beat) % beat
}
