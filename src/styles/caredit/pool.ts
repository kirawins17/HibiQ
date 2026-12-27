/**
 * Car edit, Edits mode: the pool's type and the shuffle.
 *
 * Every video is played through YouTube's official embed (never downloaded or bundled); the list is
 * in editsPool.ts. The shuffle keeps creators and themes spread out, alternates energy (drift and
 * calm cruising: never three drift in a row, never two calm) and remembers what has played, across
 * launches, until the whole pool has been seen.
 */
import { EDITS } from './editsPool'
export interface Edit {
  id: string
  creator: string
  /** the theme or event it belongs to; the shuffle keeps these (and creators) apart */
  event: string
  car: string
  aspect: number
  /** drift or track energy vs calm, cool cruising; local clips have none */
  energy?: Energy
  /** where a local clip came from; YouTube edits have none */
  file?: File
}

export type Energy = 'calm' | 'drift'
export { EDITS }
/** a video's energy for the shuffle; local clips have none */
export const energyOf = (e?: Edit): Energy | '' => e?.energy ?? ''
export const CREATORS = [...new Set(EDITS.map((e) => e.creator))]
/** the tags a video is balanced on: creator, then theme */
export const tagsOf = (e?: Edit): string[] => (e ? [e.creator, e.event] : [])

function shuffle<T>(a: T[], rnd: () => number) {
  const o = a.slice()
  for (let i = o.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[o[i], o[j]] = [o[j], o[i]]
  }
  return o
}
const hash = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

/** the tags a video is balanced on: its creator and its event (or theme) */
export type TagsOf = (id: string) => string[]
/** a video's energy; '' (a local clip) is neutral and breaks any run */
export type EnergyOf = (id: string) => Energy | ''
const NO_ENERGY: EnergyOf = () => ''
/**
 * The energy the next video must have: calm after calm is out, and so is a third drift in a row.
 * `run` is the energies played last, oldest first.
 */
export const needed = (run: (Energy | '')[]): Energy | '' => {
  const a = run.at(-2), b = run.at(-1)
  if (b === 'calm') return 'drift'
  if (a === 'drift' && b === 'drift') return 'calm'
  return ''
}
const clash = (a: string[], b: string[]) => a.some((t) => b.includes(t))

/**
 * Lay an order out as drift, drift, calm, drift, calm, drift, drift, calm...: every calm one is
 * followed by one or two drift ones, spread by the dice, so no run breaks the rule (never three drift
 * in a row, never two calm). The order inside each energy is kept. Neutral videos (local clips) are
 * dealt in evenly; they break any run, so they never spoil the rule. When the mix can't satisfy the rule (too few calm ones) the pool is left as it was.
 * `run` is what played just before, so a new round carries on the pattern.
 */
export function alternate(order: string[], energyOf: EnergyOf, rnd: () => number, run: (Energy | '')[] = []): string[] {
  const calm = order.filter((id) => energyOf(id) === 'calm')
  const drift = order.filter((id) => energyOf(id) === 'drift')
  const neutral = order.filter((id) => !energyOf(id))
  if (!calm.length || !drift.length) return order
  // the drift stretches around the calm ones: before the first (shaped by what just played), then
  // one or two between each pair, then up to two after the last
  const prev = run.at(-2), last = run.at(-1)
  const head: [number, number] = last === 'calm' ? [1, 2] : last === 'drift' ? (prev === 'drift' ? [0, 0] : [0, 1]) : [0, 2]
  const lo = [head[0], ...calm.slice(1).map(() => 1), 0]
  const hi = [head[1], ...calm.slice(1).map(() => 2), 2]
  const gaps = lo.slice()
  let left = drift.length - lo.reduce((x, y) => x + y, 0)
  if (left < 0 || left > hi.reduce((x, y, i) => x + y - lo[i], 0)) return order // too few calm ones: keep the plain order
  while (left > 0) {
    const room = gaps.map((g, i) => (g < hi[i] ? i : -1)).filter((i) => i >= 0)
    gaps[room[Math.floor(rnd() * room.length)]]++
    left--
  }
  const out: string[] = []
  let d = 0
  gaps.forEach((g, i) => {
    for (let k = 0; k < g; k++) out.push(drift[d++])
    if (calm[i]) out.push(calm[i])
  })
  neutral.forEach((id, j) => out.splice(Math.floor(((j + rnd()) * out.length) / neutral.length) + j, 0, id))
  return out
}

/**
 * A shuffle that spreads the tags out. Each theme gets evenly spaced slots with a random jitter, so
 * every stretch of the order holds each theme in proportion (the biggest never bunches up at the
 * start or the end), then any two neighbours that share a creator or a theme are swapped apart
 * while another choice exists. `before` is what played just ahead of this order.
 */
function balancedOrder(ids: string[], tagsOf: TagsOf, rnd: () => number, before?: string, energyOf: EnergyOf = NO_ENERGY, run: (Energy | '')[] = []): string[] {
  const groups = new Map<string, string[]>()
  for (const id of shuffle(ids, rnd)) {
    const g = tagsOf(id)[1] ?? ''
    groups.set(g, [...(groups.get(g) ?? []), id])
  }
  const keyed: { id: string; k: number }[] = []
  for (const list of groups.values()) list.forEach((id, j) => keyed.push({ id, k: (j + rnd()) / list.length }))
  let o = keyed.sort((x, y) => x.k - y.k).map((x) => x.id)
  o = alternate(o, energyOf, rnd, run)
  const t = (i: number) => (i === -1 ? (before ? tagsOf(before) : []) : i >= 0 && i < o.length ? tagsOf(o[i]) : [])
  // the cost of the pairs starting at p: a theme or creator twice in a row is heavy, the same
  // creator within three plays is light
  const pairs = (p: number) => {
    let c = 0
    for (let d = 1; d <= 3; d++) {
      const a = t(p), b = t(p + d)
      if (d === 1 && clash(a, b)) c += 20
      else if (a[0] && a[0] === b[0]) c += 4 - d
    }
    return c
  }
  const local = (i: number, k: number) => {
    const at = new Set<number>()
    for (let d = 0; d <= 3; d++) for (const x of [i, k]) if (x - d >= -1) at.add(x - d)
    let c = 0
    for (const p of at) c += pairs(p)
    return c
  }
  for (let i = 0; i < o.length; i++) {
    if (!pairs(i - 1) && !pairs(i - 2) && !pairs(i - 3)) continue
    let bestK = -1
    let bestGain = 0
    for (let k = Math.max(0, i - 6); k < Math.min(o.length, i + 25); k++) {
      if (k === i || energyOf(o[k]) !== energyOf(o[i])) continue // swaps keep the energy pattern
      const was = local(i, k)
      ;[o[i], o[k]] = [o[k], o[i]]
      const gain = was - local(i, k)
      ;[o[i], o[k]] = [o[k], o[i]]
      if (gain > bestGain) {
        bestGain = gain
        bestK = k
      }
    }
    if (bestK >= 0) [o[i], o[bestK]] = [o[bestK], o[i]]
  }
  return o
}

/**
 * A new play order: a balanced shuffle that never starts with the video that just played and has
 * never been used before (`seen` holds hashes of every past order). `recent` (the end of the last
 * round) is kept out of the first half of the new one, so a video never comes back a couple of
 * plays later.
 */
export function newOrder(ids: string[], seen: string[], last: string | undefined, rnd = Math.random, recent: string[] = [], tagsOf: TagsOf = () => [], energyOf: EnergyOf = NO_ENERGY, run: (Energy | '')[] = []): string[] {
  let o = ids
  const head = Math.floor(ids.length / 2)
  for (let i = 0; i < 200; i++) {
    o = balancedOrder(ids, tagsOf, rnd, last, energyOf, run)
    if (ids.length > 1 && o[0] === last) continue
    if (i < 150 && o.slice(0, head).some((id) => recent.includes(id))) continue
    if (ids.length > 2 && seen.includes(hash(o.join(',')))) continue
    break
  }
  return o
}

interface DeckState { order: string[]; pos: number; seen: string[]; last?: string; prev?: string }

/**
 * The play deck: every video once, in a fresh balanced order, before anything repeats. Kept in
 * localStorage, so restarting the app carries on through the same round instead of starting over,
 * and each launch starts on a random video of those not yet played (never one that clashes with the
 * last one played).
 */
export class Deck {
  private s: DeckState
  private ids: string[]
  private key: string
  private rnd: () => number
  private tagsOf: TagsOf
  private energyOf: EnergyOf
  private fresh = true
  constructor(ids: string[], key = 'hibiq.edits.deck', rnd: () => number = Math.random, tagsOf: TagsOf = () => [], energyOf: EnergyOf = NO_ENERGY) {
    this.energyOf = energyOf
    this.ids = ids
    this.key = key
    this.rnd = rnd
    this.tagsOf = tagsOf
    let s: DeckState | null = null
    try {
      s = JSON.parse(localStorage.getItem(key) ?? 'null')
    } catch {
      /* start fresh */
    }
    this.s = s && Array.isArray(s.order) ? s : { order: [], pos: 0, seen: [] }
    this.sync()
  }
  /** the pool changed (a local folder added or removed): drop missing ids, deal new ones in unplayed */
  setIds(ids: string[]) {
    this.ids = ids
    this.sync()
  }
  private sync() {
    const have = new Set(this.ids)
    const played = this.s.order.slice(0, this.s.pos).filter((id) => have.has(id))
    const left = this.s.order.slice(this.s.pos).filter((id) => have.has(id))
    const rest = this.ids.filter((id) => !played.includes(id) && !left.includes(id))
    const fresh = played.length + left.length ? shuffle(rest, this.rnd) : balancedOrder(rest, this.tagsOf, this.rnd, undefined, this.energyOf)
    this.s.order = [...played, ...left, ...fresh]
    this.s.pos = played.length
    this.save()
  }
  next(): string {
    if (!this.ids.length) return ''
    if (this.s.pos >= this.s.order.length) {
      this.s.order = newOrder(this.ids, this.s.seen, this.s.last, this.rnd, this.s.order.slice(-Math.floor(this.ids.length / 2)), this.tagsOf, this.energyOf, this.run())
      this.s.pos = 0
    }
    // remember every order the moment it starts, the very first one included
    if (this.s.pos === 0) this.s.seen = [...this.s.seen, hash(this.s.order.join(','))].slice(-200)
    this.pickAhead()
    const id = this.s.order[this.s.pos++]
    this.s.prev = this.s.last
    this.s.last = id
    // re-lay what is left on the pattern: a skipped video, a restart or a tag swap may have shifted it
    this.s.order = [...this.s.order.slice(0, this.s.pos), ...alternate(this.s.order.slice(this.s.pos), this.energyOf, this.rnd, this.run())]
    this.fresh = false
    this.save()
    return id
  }
  /** the energies of the last two videos played, oldest first */
  private run(): (Energy | '')[] {
    return [this.s.prev, this.s.last].map((id) => (id ? this.energyOf(id) : ''))
  }
  /**
   * Put the next video at the front of what is left: one that doesn't share a creator or event with
   * the last played (the order already spaces them, but the pool, a restart or a skipped video can
   * undo that), and on the first pick of a launch a random one of those.
   */
  private pickAhead() {
    const { order, pos, last } = this.s
    const prev = last ? this.tagsOf(last) : []
    let ok: number[] = []
    for (let i = pos; i < order.length; i++) if (!clash(this.tagsOf(order[i]), prev) && order[i] !== last) ok.push(i)
    // the energy that comes next (see needed), when one is left; otherwise the tags alone decide
    const want = needed(this.run())
    const fit = ok.filter((j) => !want || this.energyOf(order[j]) === want)
    if (fit.length) ok = fit
    const near = ok.filter((j) => j - pos < Math.max(8, order.length / 4))
    const i = this.fresh && near.length ? near[Math.floor(this.rnd() * near.length)] : ok[0]
    if (i === undefined || i === pos) return
    ;[order[pos], order[i]] = [order[i], order[pos]]
  }
  private save() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.s))
    } catch {
      /* private mode: the deck still works for this session */
    }
  }
}
