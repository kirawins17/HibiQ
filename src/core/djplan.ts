/**
 * DJMIZ's transition planner (pure: no players, no timers, no audio). Which song comes next is decided
 * elsewhere (core/djfit, core/endless); this only decides how two given songs are joined, from their
 * tempo, key, genre family and energy, and lays it out on the outgoing song's beat grid:
 *
 *  - how loud each player is at every moment (`outGain`, `inGain`);
 *  - when the outgoing player jumps back for a beat roll or vocal chop (`rolls`);
 *  - which recorded DJ sounds play and when (`sounds`): a scratch, a rewind, a riser. Never
 *    drums, chords or any other instrument: the two songs carry the change.
 *
 * Time `t` is in ms from grid zero. `tail` is what happens to the outgoing song before the hand-off
 * point; `fade` is the crossfade after it. YouTube audio is never read or changed: only player volume,
 * `seekTo` and speed are used on it.
 *
 * Blends and fades are the rule and may follow each other. The showy moves are the spice: at most one
 * change in three, and none of them twice within four.
 */
import { clash } from './djfit'
import { bars, gains, matchTempo, tempoGap, type Tempo } from './djmix'
import { CALM, energyOf, genreFamily } from './genre'

export type Technique = 'beatBlend' | 'gentleFade' | 'softFade' | 'breath' | 'energyDrop' | 'quickSwap' | 'riserDrop' | 'scratchCut' | 'rewind' | 'stutterOut' | 'beatRoll'
export const TECHNIQUES: Technique[] = ['beatBlend', 'gentleFade', 'softFade', 'breath', 'energyDrop', 'quickSwap', 'riserDrop', 'scratchCut', 'rewind', 'stutterOut', 'beatRoll']
/** these work without knowing the beat */
const FREE = new Set<Technique>(['gentleFade', 'softFade', 'breath', 'energyDrop', 'quickSwap'])
/** the showy moves */
export const SHOWY = new Set<Technique>(['riserDrop', 'scratchCut', 'rewind', 'stutterOut', 'beatRoll'])
/** these are nothing without their recorded sound */
const SOUNDED = new Set<Technique>(['riserDrop', 'scratchCut', 'rewind'])
/**
 * The moves the listener can switch on and off, one by one (menu under the queue, Mix options). The ones that
 * play a recorded sound over the music start switched off: they are a taste, and not everyone's.
 */
export const MOVES = [
  { id: 'blend', label: 'Beat blends', hint: 'Both songs run together on the same beat', does: ['beatBlend'], start: true },
  { id: 'fade', label: 'Soft fades', hint: 'One song sinks while the next comes up', does: ['gentleFade', 'softFade', 'breath', 'energyDrop'], start: true },
  { id: 'swap', label: 'Quick swaps', hint: 'A short crossfade, for songs whose beats do not meet', does: ['quickSwap'], start: true },
  { id: 'loop', label: 'Loops and stutters', hint: 'The last beats repeat, then the next song lands', does: ['stutterOut', 'beatRoll'], start: true },
  { id: 'riser', label: 'Build-ups', hint: 'A recorded whoosh that rises into the next song', does: ['riserDrop'], start: false },
  { id: 'scratch', label: 'Scratches', hint: 'A recorded record scratch on the cut', does: ['scratchCut'], start: false },
  { id: 'rewind', label: 'Rewinds', hint: 'A recorded spin back before the next song', does: ['rewind'], start: false },
] as const satisfies { id: string; label: string; hint: string; does: Technique[]; start: boolean }[]
export type Move = (typeof MOVES)[number]['id']
export const START_MOVES: Move[] = MOVES.filter((m) => m.start).map((m) => m.id)
/** the known moves of a saved list, in order; nothing left means the plain fade, which always works */
export const movesOf = (v: unknown): Move[] => {
  const on = Array.isArray(v) ? MOVES.filter((m) => v.includes(m.id)).map((m) => m.id) : START_MOVES
  return on.length ? on : ['fade']
}

/** a showy move stays away for this many changes after it was used, and any of them for `REST` */
export const APART = 4
export const REST = 2

export type SoundKind = 'scratch' | 'rewind' | 'riser' | 'reverse' | 'impact'
/** lead-ins end on their moment, the others start on it */
export const LEADS = new Set<SoundKind>(['scratch', 'rewind', 'riser', 'reverse'])
export interface Sound { kind: SoundKind; at: number }
/** in [from, to) the song is heard for `duty` of every `step` ms, from the step's start */
export interface Gate { from: number; to: number; step: number; duty: number }
/**
 * The outgoing song is heard from the roll's anchor again at `at`. YouTube's player is silent for
 * about 300 ms after every jump (275 to 387 ms over 18 jumps, tests/roll-latency.mjs), so the jump is
 * made that much ahead and the gap falls just before the beat, like a cut on a sampler. Loops
 * shorter than two beats would be mostly gap, which is why fast repeats are done with volume gates.
 */
export interface Roll { at: number }
export const ROLL_LEAD = 300
export interface Key { pc: number; minor: boolean }

export interface TxPlan {
  technique: Technique
  tempo: Tempo
  /** the outgoing beat at its played speed (ms); 0 when the tempo is unknown */
  beat: number
  tail: number
  fade: number
  total: number
  /**
   * When the incoming song becomes the current one (title, cover, lyrics). After a cut this waits until
   * it is fully up: changing the whole screen can hold the page for 190 ms (measured), which would
   * otherwise delay its first note.
   */
  hand: number
  gates: Gate[]
  rolls: Roll[]
  sounds: Sound[]
  /** the outgoing song makes room for a sound: down to `to` over `over` ms, from `from` */
  duck?: { from: number; to: number; over: number }
}

export interface PairInfo {
  outBpm: number
  inBpm: number
  outGenre?: string
  inGenre?: string
  outKey?: Key | null
  inKey?: Key | null
  /** the techniques used lately, newest last: none of the last `APART` comes back */
  recent?: Technique[]
  /** the moves the listener has switched on; all of them when left out */
  moves?: Move[]
  /** which shape of a cut to use, 0 to 2 */
  shape?: number
  /** a lyric line start just before the tail, for a vocal chop */
  chop?: boolean
  /** measured energy, 0 to 1, when a preview was heard; else it is estimated from genre and tempo */
  outEnergy?: number
  inEnergy?: number
  /** both beat grids are known, so the kicks can be laid on top of each other */
  sync?: boolean
  /** recorded sounds can be heard now (not on a speaker, audio awake) */
  sounds?: boolean
  /** how this listener took each move before (1: nothing known) */
  liked?: (t: Technique) => number
  rnd?: () => number
}

/** the plain fade: needs nothing and always works */
export function fallbackPlan(fade = 7000): TxPlan {
  return { technique: 'gentleFade', tempo: { out: 1, in: 1, matched: false }, beat: 0, tail: 0, fade, total: fade, hand: fade / 2, gates: [], rolls: [], sounds: [] }
}

const energies = (p: PairInfo) => [p.outEnergy ?? energyOf(genreFamily(p.outGenre ?? ''), p.outBpm), p.inEnergy ?? energyOf(genreFamily(p.inGenre ?? ''), p.inBpm)]

/** how much each technique suits a pair (0: not at all) */
export function weights(p: PairInfo): Record<Technique, number> {
  const fa = genreFamily(p.outGenre ?? '')
  const fb = genreFamily(p.inGenre ?? '')
  const matched = !!beatOf(p) && matchTempo(p.outBpm, p.inBpm).matched
  const [ea, eb] = energies(p)
  const calm = CALM.has(fa) || CALM.has(fb)
  const is = (...f: string[]) => f.includes(fa) || f.includes(fb)
  const big = Math.abs(ea - eb) > 0.3
  const known = !!p.inBpm && !!beatOf(p)
  const w: Record<Technique, number> = {
    beatBlend: matched ? (big ? 2 : 6) * (p.sync ? 1.5 : 1) : 0,
    gentleFade: calm ? 3 : known && !matched ? 0.4 : 1,
    softFade: calm ? 2.6 : known && !matched ? 0.15 : ea < 0.5 && eb < 0.5 ? 2 : 0.4,
    breath: big ? 1.4 : 0.3,
    energyDrop: ea - eb > 0.3 ? 3 : 0.1,
    // two beats that cannot meet should not be heard together for long
    quickSwap: calm ? 0.2 : known && !matched ? 3 : 0.8,
    riserDrop: (is('dance') ? 1.6 : 0.4) + (eb - ea > 0.15 ? 1 : 0),
    scratchCut: is('hiphop') ? 1.8 : is('rnb', 'afro') ? 0.7 : 0.15,
    rewind: is('hiphop', 'afro', 'indian') ? 1 : 0.2,
    stutterOut: known && !matched ? 0.5 : 0.25,
    beatRoll: p.chop ? 0.5 : 0.2,
  }
  if (calm) for (const t of SHOWY) w[t] = 0
  if (!beatOf(p)) for (const t of TECHNIQUES) if (!FREE.has(t)) w[t] = 0
  if (p.sounds === false) for (const t of SOUNDED) w[t] = 0
  if (p.moves) for (const m of MOVES) if (!p.moves.includes(m.id)) for (const t of m.does) w[t] = 0
  return w
}

/** choose a technique for a pair and lay it out */
export function planTransition(p: PairInfo): TxPlan {
  if (p.moves?.length === 1 && p.moves[0] === 'fade') return layout('softFade', p)
  const rnd = p.rnd ?? Math.random
  const w = weights(p)
  const recent = p.recent ?? []
  for (const t of recent.slice(-APART)) if (SHOWY.has(t)) w[t] = 0
  if (recent.slice(-REST).some((t) => SHOWY.has(t))) for (const t of SHOWY) w[t] = 0
  // a plain fade twice running is dull when something else fits; a beat-matched blend never is
  const last = recent.at(-1)
  if (last && last !== 'beatBlend') w[last] *= 0.3
  if (p.liked) for (const t of TECHNIQUES) w[t] *= p.liked(t)
  const list = TECHNIQUES.filter((t) => w[t] > 0)
  // none of the chosen moves fits these two songs (no beat known, or just used)
  if (!list.length) return layout('gentleFade', p)
  let x = rnd() * list.reduce((a, t) => a + w[t], 0)
  const technique = list.find((t) => (x -= w[t]) < 0) ?? list[list.length - 1]
  return layout(technique, { shape: Math.min(2, Math.floor(rnd() * 3)), ...p })
}

/** a song's tempo when it is one that can be mixed on, else 0 */
const beatOf = (p: PairInfo) => (p.outBpm >= 50 && p.outBpm <= 220 ? p.outBpm : 0)

/** two kicks further apart than this are heard as two (ms) */
const FLAM = 70
/**
 * How long a beat-matched blend may last. The speeds never meet exactly, so the kicks slide apart;
 * they are laid together at the middle of the blend and it ends before they are heard as two.
 * Without both beat grids, or with keys that rub, the songs swap within a few bars instead.
 */
function blendMs(p: PairInfo, t: Tempo, bar: number): number {
  const want = clash(p.outKey, p.inKey) ? 4 : 8
  if (!p.sync) return bars(bar, 2, 3200, 5200)
  const gap = tempoGap(p.outBpm, p.inBpm, t)
  return bars(bar, want, bar * 2, Math.max(bar * 2, Math.min(18_000, gap ? (2 * FLAM) / gap : Infinity)))
}

/** the timings and sounds of one technique for one pair */
export function layout(technique: Technique, p: PairInfo): TxPlan {
  const calm = CALM.has(genreFamily(p.outGenre ?? '')) || CALM.has(genreFamily(p.inGenre ?? ''))
  const shape = p.shape ?? 0
  const bpm = beatOf(p)
  const match = bpm ? matchTempo(bpm, p.inBpm) : { out: 1, in: 1, matched: false }
  // the speeds only bend where both beats are heard together
  const tempo = technique === 'beatBlend' ? match : { out: 1, in: 1, matched: match.matched }
  // very fast counts are felt at half speed: gates at the full count would sound frantic
  const beat = bpm ? ((bpm > 160 ? 2 : 1) * 60_000) / (bpm * tempo.out) : 0
  const bar = beat * 4
  // a tail of at least about 2 s: two bars when one bar is quicker than that
  const tail = bar * (bar < 2000 ? 2 : 1)
  const base = { technique, tempo, beat, gates: [] as Gate[], rolls: [] as Roll[], sounds: [] as Sound[] }
  const fades = (fade: number, hand = 0.5): TxPlan => ({ ...base, tail: 0, fade, total: fade, hand: fade * hand })
  /** a cut on the one after a tail; the incoming song is up within `fade` */
  const cut = (len: number, fade: number, more: Partial<TxPlan>): TxPlan => ({ ...base, tail: len, fade, total: len + fade, hand: len + fade, ...more })

  switch (technique) {
    case 'beatBlend':
      return fades(bar ? blendMs(p, tempo, bar) : 7000)
    case 'gentleFade':
      return fades(calm ? 9000 : 6000)
    case 'softFade':
      // the old one sinks slowly, the new one comes up from nothing
      return fades(calm ? 16_000 : 13_000, 0.55)
    case 'breath':
      // the old song goes all the way out, a moment of almost nothing, then the new one rises
      return fades(9000, 0.42)
    case 'energyDrop':
      return fades(9000)
    case 'quickSwap':
      return fades(bar ? bars(bar, 1, 1600, 2800) : 2400)
    case 'riserDrop':
      return cut(tail, beat, { sounds: [{ kind: 'riser', at: tail }, { kind: 'impact', at: tail }], duck: { from: 0, to: 0.45, over: tail }, gates: [{ from: tail - beat, to: tail, step: beat / 2, duty: 0.5 }] })
    case 'scratchCut':
      return cut(tail, beat / 2, { sounds: [{ kind: 'scratch', at: tail }], duck: { from: tail - beat * 1.5, to: 0.3, over: beat / 2 } })
    case 'rewind': {
      // the record is pulled back: the song stops, only the rewind is heard, and the next one lands
      const from = Math.max(0, tail - 1500)
      return cut(tail, beat / 2, { sounds: [{ kind: 'rewind', at: tail }], duck: { from, to: 0, over: 160 } })
    }
    case 'stutterOut': {
      const fast = beat / 4 >= 110 ? beat / 4 : beat / 2
      return cut(tail, beat * 2, { gates: [
        // three shapes: closing in step by step; whole until one quick burst; every second eighth pulled out
        [
          { from: 0, to: tail * 0.5, step: beat, duty: 0.75 },
          { from: tail * 0.5, to: tail * 0.75, step: beat / 2, duty: 0.5 },
          { from: tail * 0.75, to: tail - beat / 2, step: fast, duty: 0.5 },
        ],
        [{ from: tail - beat * 1.5, to: tail - beat / 2, step: fast, duty: 0.5 }],
        [{ from: tail * 0.5, to: tail - beat / 2, step: beat, duty: 0.5 }],
      ][shape].concat({ from: tail - beat / 2, to: tail, step: beat, duty: 0 }) })
    }
    case 'beatRoll': {
      // the same two beats (or the start of a sung line: a vocal chop) three times over, one clean rewind
      // of a bar, or repeats that close in; then a stutter
      const len = bar * 2
      return cut(len, beat * 2, {
        gates: [
          { from: len - beat, to: len - beat / 2, step: beat / 2, duty: 0.5 },
          { from: len - beat / 2, to: len, step: beat, duty: 0 },
        ],
        rolls: [[2, 4, 6], [4], [4, 6, 7]][shape].map((k) => ({ at: k * beat })),
      })
    }
  }
}

/** is the outgoing song gated off at `t` (a stutter gap or a roll's dip)? */
export function gatedOff(tx: TxPlan, t: number): boolean {
  for (const g of tx.gates) if (t >= g.from && t < g.to && (t - g.from) % g.step >= g.step * g.duty) return true
  for (const r of tx.rolls) if (t >= r.at - ROLL_LEAD && t < r.at) return true
  return false
}

/** the outgoing player's volume (0 to 1 of the listener's volume) at `t`; `plain` skips gates and rolls */
export function outGain(tx: TxPlan, t: number, plain = false): number {
  if (t < 0) return 1
  if (!plain && gatedOff(tx, t)) return 0
  const after = t - tx.tail
  if (after < 0) return tx.duck && t > tx.duck.from ? 1 - (1 - tx.duck.to) * Math.min(1, (t - tx.duck.from) / tx.duck.over) : 1
  if (tx.tail) return 0
  switch (tx.technique) {
    case 'energyDrop':
      return gains(after / (tx.fade * 0.6)).out
    case 'softFade':
      return Math.cos((Math.min(1, after / tx.fade) ** 1.35 * Math.PI) / 2)
    case 'breath':
      return gains(after / (tx.fade * 0.42)).out
    default:
      return gains(after / tx.fade).out
  }
}

/** the incoming player's volume (0 to 1 of the listener's volume) at `t` */
export function inGain(tx: TxPlan, t: number): number {
  const after = t - tx.tail
  if (after < 0) return 0
  const x = after / tx.fade
  switch (tx.technique) {
    case 'softFade':
      return gains(Math.min(1, x) ** 1.35).in
    case 'breath':
      return gains((x - 0.4) / 0.6).in
    default:
      return gains(x).in
  }
}

/** the gate edges (on or off) between `from` and `to`, for tests and the event log */
export function gateEdges(tx: TxPlan, from = 0, to = tx.tail, step = 5): { t: number; on: boolean }[] {
  const out: { t: number; on: boolean }[] = []
  let was = !gatedOff(tx, from)
  for (let t = from + step; t < to; t += step) {
    const on = !gatedOff(tx, t)
    if (on !== was) out.push({ t, on })
    was = on
  }
  return out
}
