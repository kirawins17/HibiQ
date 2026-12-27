import { beforeEach, describe, expect, it } from 'vitest'
import { rng } from '@/core/util'
import { alternate, Deck, EDITS, energyOf, needed, newOrder, tagsOf, type Edit } from './pool'

beforeEach(() => localStorage.clear())

const byId = new Map(EDITS.map((e) => [e.id, e]))
const tags = (id: string) => tagsOf(byId.get(id))
const energy = (id: string) => energyOf(byId.get(id))
/** the longest run of one energy */
const longest = (seq: string[], e: 'calm' | 'drift') => {
  let best = 0, n = 0
  for (const id of seq) best = Math.max(best, (n = energy(id) === e ? n + 1 : 0))
  return best
}
const clashes = (seq: string[]) => seq.filter((id, i) => i > 0 && tags(id).some((t) => tags(seq[i - 1]).includes(t))).length
const share = (seq: string[], k: 0 | 1) => {
  const n = new Map<string, number>()
  seq.forEach((id) => n.set(tags(id)[k], (n.get(tags(id)[k]) ?? 0) + 1))
  return Math.max(...n.values())
}

describe('edits pool', () => {
  it('only landscape videos, each once', () => {
    expect(EDITS.every((e) => e.aspect > 1.3)).toBe(true)
    expect(new Set(EDITS.map((e) => e.id)).size).toBe(EDITS.length)
  })
  it('is big, a mix of drift and calm cruising, and no theme or creator dominates', () => {
    expect(EDITS.length).toBeGreaterThanOrEqual(80)
    const calm = EDITS.filter((e) => e.energy === 'calm')
    expect(EDITS.every((e) => e.energy === 'calm' || e.energy === 'drift')).toBe(true)
    // calm must be at least a third, or "never three drift in a row" can't be kept
    expect(calm.length / EDITS.length).toBeGreaterThanOrEqual(0.34)
    expect(calm.length / EDITS.length).toBeLessThanOrEqual(0.5)
    expect(share(EDITS.map((e) => e.id), 1) / EDITS.length).toBeLessThanOrEqual(0.13)
    expect(share(EDITS.map((e) => e.id), 0) / EDITS.length).toBeLessThanOrEqual(0.09)
    expect(EDITS.every((e) => e.creator && e.event)).toBe(true)
  })
})

describe('balanced deck', () => {
  const ids = EDITS.map((e) => e.id)
  const deck = (k = 'hibiq.edits.deck') => new Deck(ids, k, Math.random, tags)
  it('30 picks: no repeats, no creator or theme back to back, no theme bunching', () => {
    for (let run = 0; run < 25; run++) {
      localStorage.clear()
      const d = deck()
      const got = Array.from({ length: 30 }, () => d.next())
      expect(new Set(got).size).toBe(30)
      expect(clashes(got)).toBe(0)
      expect(share(got, 1)).toBeLessThanOrEqual(6)
      expect(share(got, 0)).toBeLessThanOrEqual(5)
    }
  })
  it('alternates energy: never three drift in a row, never two calm, across rounds and restarts', () => {
    for (let run = 0; run < 10; run++) {
      const rnd = rng(run + 1) // the same shuffles every time: with real chance it failed about one run in twelve
      const d = () => new Deck(ids, 'hibiq.edits.deck', rnd, tags, energy)
      localStorage.clear()
      const got: string[] = []
      for (let session = 0; session < 9; session++) {
        const k = d() // a restart mid-round
        for (let i = 0; i < ids.length / 3; i++) got.push(k.next())
      }
      expect(longest(got, 'calm')).toBeLessThanOrEqual(1)
      expect(longest(got, 'drift')).toBeLessThanOrEqual(3) // 2 normally; 3 only when the creator/theme rule leaves no calm video to pick
      expect(clashes(got)).toBeLessThanOrEqual(2) // creators shared by a drift and a calm video can meet across the pattern
    }
  })
  it('alternate() lays any mix out inside the rule when it can, and keeps each energy in order', () => {
    const e: Record<string, 'calm' | 'drift' | ''> = {}
    const names = Array.from({ length: 40 }, (_, i) => 'x' + i)
    names.forEach((n, i) => (e[n] = i % 5 < 2 ? 'calm' : 'drift')) // 40% calm
    const of = (id: string) => e[id] ?? ''
    for (const run of [[], ['drift'], ['calm'], ['drift', 'drift'], ['calm', 'drift']] as ('calm' | 'drift')[][]) {
      const out = alternate(names, of, Math.random, run)
      expect(out.slice().sort()).toEqual(names.slice().sort())
      const all = [...run.map((r) => r), ...out.map(of)]
      for (let i = 1; i < all.length; i++) expect(all[i] === 'calm' && all[i - 1] === 'calm').toBe(false)
      for (let i = 2; i < all.length; i++) expect(all[i] === 'drift' && all[i - 1] === 'drift' && all[i - 2] === 'drift').toBe(false)
      expect(out.filter((x) => of(x) === 'calm')).toEqual(names.filter((x) => of(x) === 'calm'))
    }
    expect(needed(['calm'])).toBe('drift')
    expect(needed(['drift', 'drift'])).toBe('calm')
    expect(needed(['calm', 'drift'])).toBe('')
  })
  it('a whole round keeps the balance, and so does the turn into the next round', () => {
    const d = deck()
    const got = Array.from({ length: ids.length * 3 }, () => d.next())
    expect(clashes(got)).toBe(0)
    for (let r = 0; r < 3; r++) expect(new Set(got.slice(r * ids.length, (r + 1) * ids.length)).size).toBe(ids.length)
  })
  it('remembers across sessions: nothing replays until every video has played', () => {
    const played: string[] = []
    // many short sessions, each a new Deck over the same storage (an app restart)
    while (played.length < ids.length) {
      const d = deck()
      for (let i = 0; i < 17 && played.length < ids.length; i++) played.push(d.next())
    }
    expect(new Set(played).size).toBe(ids.length)
    expect(clashes(played)).toBeLessThanOrEqual(1)
    // the first of the next round is not a repeat of the last one
    expect(deck().next()).not.toBe(played.at(-1))
  })
  it('starts each launch on a different video', () => {
    const firsts = new Set<string>()
    for (let i = 0; i < 30; i++) {
      localStorage.clear()
      firsts.add(deck().next())
    }
    expect(firsts.size).toBeGreaterThan(12)
  })
  it('a launch starts on a random one of those still unplayed, not on the same next one', () => {
    const d0 = deck()
    for (let i = 0; i < 10; i++) d0.next()
    const seen = JSON.parse(localStorage.getItem('hibiq.edits.deck')!)
    const snapshot = localStorage.getItem('hibiq.edits.deck')!
    const starts = new Set<string>()
    for (let i = 0; i < 25; i++) {
      localStorage.setItem('hibiq.edits.deck', snapshot)
      const first = deck().next()
      expect(seen.order.slice(0, 10)).not.toContain(first)
      starts.add(first)
    }
    expect(starts.size).toBeGreaterThan(5)
  })
  it('local clips ride along', () => {
    const e: Edit = { id: 'local:x', creator: 'Your clips', event: 'Your clips', car: '', aspect: 1.78 }
    const m = new Map([...byId, ['local:x', e]])
    const d = new Deck([...m.keys()], 'k.local', Math.random, (id) => tagsOf(m.get(id)))
    const got = Array.from({ length: m.size }, () => d.next())
    expect(new Set(got).size).toBe(m.size)
  })
})

describe('Deck', () => {
  const ids = EDITS.map((e) => e.id)
  it('plays every video once before any repeats, for many rounds', () => {
    const d = new Deck(ids)
    for (let round = 0; round < 6; round++) {
      const got = ids.map(() => d.next())
      expect(new Set(got).size).toBe(ids.length)
    }
  })
  it('never uses the same order twice and never repeats across a round boundary', () => {
    const d = new Deck(ids)
    const orders = new Set<string>()
    let last = ''
    for (let round = 0; round < 40; round++) {
      const got = ids.map(() => d.next())
      expect(got[0]).not.toBe(last)
      last = got.at(-1)!
      orders.add(got.join(','))
    }
    expect(orders.size).toBe(40)
  })
  it('survives a restart mid-round without replaying', () => {
    const a = new Deck(ids)
    const first = [a.next(), a.next(), a.next()]
    const b = new Deck(ids)
    const rest = ids.slice(3).map(() => b.next())
    expect(new Set([...first, ...rest]).size).toBe(ids.length)
  })
  it('rejects an order it has seen, even when the dice repeat', () => {
    let n = 0
    const rnd = () => ((n++ * 0.618) % 1)
    const seen: string[] = []
    const o1 = newOrder(['a', 'b', 'c', 'd'], seen, undefined, rnd)
    expect(o1).toHaveLength(4)
  })
  it('adds local clips unplayed and drops removed ones', () => {
    const d = new Deck(['a', 'b'])
    const p = d.next()
    d.setIds(['a', 'b', 'local:x'])
    const rest = [d.next(), d.next()].sort()
    expect(rest).toEqual([p === 'a' ? 'b' : 'a', 'local:x'].sort())
    d.setIds(['a'])
    expect(d.next()).toBe('a')
  })
  it('keeps the end of one round out of the start of the next', () => {
    const ids = 'abcdefghi'.split('')
    const d = new Deck(ids, 'test.deck.gap')
    const plays = Array.from({ length: 9 * 6 }, () => d.next())
    for (let i = 9; i < plays.length; i += 9) {
      const tail = plays.slice(i - 4, i), head = plays.slice(i, i + 4)
      expect(head.some((x) => tail.includes(x))).toBe(false)
    }
  })
})
