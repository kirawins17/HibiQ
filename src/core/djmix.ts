/**
 * DJMIZ's decisions about where two songs meet, kept free of players and timers so they can be tested:
 * when a song may be left, where the next one comes in, how far the two speeds are bent toward each
 * other, and when the speed goes back. Everything is counted in bars from the lyrics' own timing.
 * YouTube's player offers volume and speed and nothing else: near normal speed it takes only 0.95, 1
 * and 1.05 (asked for 0.97 or 0.99 it plays 0.95, measured 13 December 2026), so the speed cannot
 * glide back. It steps back once, where a new line starts.
 */
import { analyze } from './lyrics/analysis'
import type { Lyrics } from './lyrics/types'

/** seconds to leave at the very end: videos report their length a little long */
const TAIL = 1500
/** a song is never left before this share of it has played */
const MIN_PLAYED = 0.62

export interface Tempo {
  /** speed for the song going out and the one coming in (YouTube takes 0.95, 1 and 1.05) */
  out: number
  in: number
  /** the two beats run at the same speed (within 2%) */
  matched: boolean
}

/** bend two tempos toward each other; half and double time count as the same beat */
export function matchTempo(outBpm: number, inBpm: number): Tempo {
  const plain = { out: 1, in: 1, matched: false }
  if (!outBpm || !inBpm) return plain
  let best = { ...plain, gap: Infinity, cost: Infinity }
  for (const o of [1, 0.95, 1.05]) {
    for (const i of [1, 0.95, 1.05]) {
      for (const k of [0.5, 1, 2]) {
        const gap = Math.abs((inBpm * i * k) / (outBpm * o) - 1)
        // leave speeds alone when it hardly helps; the song going out is the one people know by now
        const cost = gap + (o === 1 ? 0 : 0.012) + (i === 1 ? 0 : 0.006)
        if (cost < best.cost) best = { out: o, in: i, matched: gap <= 0.02, gap, cost }
      }
    }
  }
  return best.matched ? { out: best.out, in: best.in, matched: true } : plain
}

/** how far apart two songs' beats still run after bending (0.01: one per cent) */
export function tempoGap(outBpm: number, inBpm: number, t: Tempo): number {
  if (!outBpm || !inBpm) return Infinity
  return Math.min(...[0.5, 1, 2].map((k) => Math.abs((inBpm * t.in * k) / (outBpm * t.out) - 1)))
}

/** `n` bars, halved or doubled until they last between `min` and `max` ms */
export function bars(bar: number, n: number, min: number, max: number): number {
  let ms = bar * n
  while (ms > max && ms / 2 >= bar) ms /= 2
  while (ms < min) ms *= 2
  return ms
}

export interface Grid {
  /** where the song is (ms into it) at the moment the beats are compared, and a moment a beat fell */
  pos: number
  phase: number
  /** ms per beat at normal speed, and the speed it plays at */
  beat: number
  rate: number
}
/** how far the incoming beat runs ahead of the outgoing one (real ms; negative: behind), and the beat it wraps on */
export function beatError(out: Grid, inc: Grid): { ahead: number; wrap: number } {
  const since = (g: Grid) => ((((g.pos - g.phase) % g.beat) + g.beat) % g.beat) / g.rate
  const wrap = Math.min(out.beat / out.rate, inc.beat / inc.rate)
  let ahead = (since(inc) - since(out)) % wrap
  if (ahead > wrap / 2) ahead -= wrap
  if (ahead <= -wrap / 2) ahead += wrap
  return { ahead, wrap }
}
/** the quickest speed change that brings the incoming beat into place: which speed, and for how long (ms) */
export function nudge(ahead: number, wrap: number, rate: number): { rate: number; ms: number } {
  let best = { rate, ms: Infinity }
  if (Math.abs(ahead) < 8) return { rate, ms: 0 }
  for (const r of [0.95, 1, 1.05]) {
    if (r === rate) continue
    // slowing down loses the lead; speeding up makes the rest of the way round
    const lose = r < rate ? (ahead > 0 ? ahead : ahead + wrap) : ahead < 0 ? -ahead : wrap - ahead
    const ms = (lose * rate) / Math.abs(r - rate)
    if (ms < best.ms) best = { rate: r, ms }
  }
  return best
}

/**
 * When to start leaving (ms into the song): as its last chorus ends, or once the singing is over when
 * a long outro follows; otherwise just before the end. `shift` is how much later the lyrics run in
 * this video than in their sheet. With `bar` (ms) known, it waits for the phrase to finish: the next
 * whole 8, 4, 2 or 1 bars counted from where that section began, when nobody sings over it.
 */
export function leaveAt(lyrics: Lyrics | null, durationMs: number, fade: number, shift = 0, bar = 0): number {
  const latest = Math.max(0, durationMs - fade - TAIL)
  if (!lyrics || lyrics.lines.length < 8 || lyrics.timing === 'estimated') return latest
  const earliest = Math.max(45_000, durationMs * MIN_PLAYED)
  const cues = analyze(lyrics)
  const lines = lyrics.lines
  let at = latest
  let last = -1
  for (let i = lines.length - 1; i >= 0; i--) {
    const next = lines[i + 1]
    // the end of a sung section: the last line, or a chorus line with something else (or a gap) after it
    const ends = !next || (cues[i].chorus && (!cues[i + 1].chorus || next.start - lines[i].end > 4000))
    if (!ends) continue
    const t = lines[i].end + shift - (next ? 800 : 0)
    if (t < earliest) break
    // the song going out should not start a new line while it is still clearly heard
    const room = !next || next.start + shift - t >= fade * 0.6
    if (t <= latest && (room || at === latest)) {
      at = t
      last = i
      if (cues[i].chorus && room) break
    }
  }
  at = Math.max(Math.min(earliest, latest), Math.min(latest, at))
  if (!bar || last < 0) return at
  let first = last
  while (first > 0 && lines[first].start - lines[first - 1].end < bar && !!cues[first - 1].chorus === !!cues[last].chorus) first--
  const from = lines[first].start + shift
  const next = lines[last + 1]
  for (const n of [8, 4, 2, 1]) {
    const t = from + Math.ceil((at - from) / (bar * n) - 0.05) * bar * n
    if (t <= latest && t - at <= bar * 2 && (!next || next.start + shift - t >= fade * 0.6)) return t
  }
  return at
}

/**
 * Where the next song comes in (ms): in its first quarter, so that a line or section starts just as the
 * blend ends. The places are the first line, every chorus start and every line after a pause. The one
 * with the least singing under the blend wins, the earliest when they tie. Without timed lyrics it
 * starts from the top. With `bar` known the line starts a whole number of bars after the entry, so the
 * two songs' phrases run together.
 */
export function enterAt(lyrics: Lyrics | null, fade: number, shift = 0, durationMs = 0, bar = 0): number {
  const lines = lyrics && lyrics.timing !== 'estimated' ? lyrics.lines : []
  if (!lines.length) return 0
  const cues = lyrics!.lines.length > 4 ? analyze(lyrics!) : []
  const limit = Math.max(45_000, (durationMs || 240_000) * 0.25)
  const sung = (at: number) => lines.filter((l) => l.start + shift < at + fade && l.end + shift > at).length
  let best = { at: 0, n: sung(0) }
  let first = true
  lines.forEach((l, i) => {
    const prev = lines[i - 1]
    const section = i === 0 || (cues[i]?.chorus && !cues[i - 1]?.chorus) || (prev && l.start - prev.end > 2500)
    if (!section) return
    const at = Math.round(l.start + shift - (bar ? Math.ceil((fade + 200) / bar) * bar : fade + 1500))
    if (at < 3000 || at > limit) return
    const n = sung(at)
    // a long intro is skipped even when the top of the song is just as quiet
    if (n < best.n || (n === best.n && first)) best = { at, n }
    first = false
  })
  return best.at
}

/**
 * When to put the incoming song's speed back to normal (ms into it), after a blend that bent it: at
 * the first line start after the blend, where a new phrase hides the step; at the blend's end when
 * no line comes within 20 s.
 */
export function restoreAt(lyrics: Lyrics | null, blendEnd: number, shift = 0): number {
  const lines = lyrics && lyrics.timing !== 'estimated' ? lyrics.lines : []
  const next = lines.find((l) => l.start + shift >= blendEnd)
  return next && next.start + shift - blendEnd <= 20_000 ? next.start + shift : blendEnd
}

/** equal-power volumes at `x` (0 to 1) of the blend, so the music never dips in the middle */
export const gains = (x: number) => {
  const a = Math.max(0, Math.min(1, x)) * (Math.PI / 2)
  return { out: Math.cos(a), in: Math.sin(a) }
}
