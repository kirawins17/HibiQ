import { describe, expect, it } from 'vitest'
import { Follower, OffsetEstimator, manualChange, targetAt, HARD_MS } from './sync'
import { AUDIO, YOUTUBE, simulate, type Scenario } from './syncSim'

describe('OffsetEstimator', () => {
  it('takes the median of the fastest round trips', () => {
    const e = new OffsetEstimator()
    // true offset 1000; symmetric 40 ms trips, plus two lopsided slow ones
    for (let i = 0; i < 6; i++) e.add(i * 100, i * 100 + 20 + 1000, i * 100 + 40)
    e.add(700, 700 + 380 + 1000, 1100) // a slow, lopsided trip: +180 ms off
    e.add(800, 800 + 10 + 1000, 1400)
    expect(Math.abs(e.offset - 1000)).toBeLessThan(2)
    expect(e.rtt).toBe(40)
  })
  it('ignores impossible samples', () => {
    const e = new OffsetEstimator()
    e.add(100, 0, 50)
    expect(e.count).toBe(0)
  })
})

describe('targetAt', () => {
  it('holds a scheduled start, then runs', () => {
    const tl = { seq: 1, pos: 0, at: 10_000, playing: true }
    expect(targetAt(tl, 9_000)).toEqual({ pos: 0, playing: false, startsIn: 1000 })
    expect(targetAt(tl, 10_500)).toEqual({ pos: 500, playing: true, startsIn: 0 })
    expect(targetAt({ ...tl, playing: false, pos: 42 }, 99_999).pos).toBe(42)
  })
})

describe('Follower', () => {
  const run = { pos: 10_000, playing: true, startsIn: 0 }
  it('nudges the rate for small drift and never pauses', () => {
    const f = new Follower({ rate: 'fine' })
    const a = f.step(0, { pos: 10_200, playing: true, buffering: false }, run)
    expect(a).toEqual([{ kind: 'rate', rate: 0.97 }])
    const b = f.step(100, { pos: 9_950, playing: true, buffering: false }, run)
    expect(b.some((x) => x.kind === 'pause' || x.kind === 'seek')).toBe(false)
  })
  it('goes back to rate 1 inside the deadband', () => {
    const f = new Follower({ rate: 'fine' })
    f.step(0, { pos: 10_100, playing: true, buffering: false }, run)
    let last = f.rate
    for (let i = 1; i < 12; i++) {
      f.step(i * 100, { pos: 10_005, playing: true, buffering: false }, run)
      last = f.rate
    }
    expect(last).toBe(1)
  })
  it('hard-seeks only past about a second', () => {
    const f = new Follower({ rate: 'fine' })
    expect(f.step(0, { pos: 10_900, playing: true, buffering: false }, run).some((x) => x.kind === 'seek')).toBe(false)
    const g = new Follower({ rate: 'fine' })
    const a = g.step(0, { pos: 10_000 + HARD_MS + 300, playing: true, buffering: false }, run)
    expect(a.some((x) => x.kind === 'seek')).toBe(true)
  })
  it('micro-seeks a player without rate control only when steadily off', () => {
    const f = new Follower({ rate: 'none' })
    const acts = [0, 1, 2].flatMap((i) => f.step(i * 100, { pos: 10_300, playing: true, buffering: false }, run))
    expect(acts).toEqual([])
    expect(f.step(300, { pos: 10_300, playing: true, buffering: false }, run).map((x) => x.kind)).toEqual(['seek'])
  })
  it('leaves a buffering player alone', () => {
    const f = new Follower({ rate: 'fine' })
    expect(f.step(0, { pos: 2_000, playing: true, buffering: true }, run)).toEqual([])
  })
  it('holds at a scheduled start and plays when it comes', () => {
    const f = new Follower({ rate: 'none' })
    expect(f.step(0, { pos: 0, playing: false, buffering: false }, { pos: 0, playing: false, startsIn: 500 })).toEqual([])
    expect(f.step(600, { pos: 0, playing: false, buffering: false }, { pos: 100, playing: true, startsIn: 0 }).map((x) => x.kind)).toEqual(['play'])
  })
})

describe('manualChange', () => {
  it('spots a seek and a pause at the host player, not normal play', () => {
    const p = { pos: 1000, playing: true, buffering: false }
    expect(manualChange(p, { pos: 1250, playing: true, buffering: false }, 250, 1)).toBe(null)
    expect(manualChange(p, { pos: 40_000, playing: true, buffering: false }, 250, 1)).toBe('seek')
    expect(manualChange(p, { pos: 1000, playing: false, buffering: false }, 250, 1)).toBe('pause')
    expect(manualChange(p, { pos: 1000, playing: true, buffering: true }, 250, 1)).toBe(null)
  })
})

/*
 * 30 minutes of a three-person room (host on HibiQ's YouTube player, one member on an audio file,
 * one on YouTube) over 50 to 300 ms links with 3% loss, with buffering, a network blip, a dropped
 * connection and a mid-song join. Old (3.4) and new sync see the same network and players.
 */
const base: Scenario = {
  minutes: 30,
  seed: 7,
  latency: [50, 300],
  loss: 0.03,
  players: [YOUTUBE, AUDIO, YOUTUBE, AUDIO],
  stalls: [{ device: 1, atMin: 7, ms: 2500 }, { device: 2, atMin: 15, ms: 3000 }],
  blips: [{ device: 2, atMin: 10, ms: 4000 }],
  rejoins: [{ device: 1, atMin: 20, ms: 2000 }],
  lateJoin: [{ device: 3, atMin: 5 }],
  hostSeeks: [25],
}

describe('room simulation, 30 minutes', () => {
  const results: Record<string, unknown> = {}
  it('new sync keeps everyone within +-100 ms with no sync pauses', async () => {
    const now = simulate(base, 'new')
    const old = simulate(base, 'old')
    const playlist = simulate({ ...base, seed: 11, trackMs: 210_000 }, 'new')
    const worse = simulate({ ...base, seed: 3, latency: [150, 300], loss: 0.08 }, 'new')
    const worseOld = simulate({ ...base, seed: 3, latency: [150, 300], loss: 0.08 }, 'old')
    Object.assign(results, { old, new: now, playlist, worseOld, worse })
    // node's fs, without pulling node types into the app's tsconfig
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { mkdirSync: (p: string, o: object) => void; writeFileSync: (p: string, d: string) => void }
    fs.mkdirSync('reference/sync', { recursive: true })
    fs.writeFileSync('reference/sync/sim.json', JSON.stringify(results, null, 2))
    expect(now.pauses).toBe(0)
    expect(now.p95).toBeLessThanOrEqual(200)
    expect(now.within200).toBeGreaterThan(97)
    expect(playlist.pauses).toBe(0)
    expect(playlist.p95).toBeLessThanOrEqual(200)
    for (const r of now.recoveries) expect(r.ms ?? Infinity, r.what).toBeLessThanOrEqual(3000)
    for (const r of playlist.recoveries) expect(r.ms ?? Infinity, r.what).toBeLessThanOrEqual(3000)
    expect(worse.p95).toBeLessThanOrEqual(200)
  })
})

it('a player that gives no time for a moment does not spoil the follower', () => {
  // YouTube's player answers undefined right after a song change; the drift was "not a number" from then on, and the speed stayed at 1.05
  const f = new Follower({ rate: 'steps' })
  const at = (pos: number, now: number) => f.step(now, { pos, playing: true, buffering: false }, { pos: now, playing: true, startsIn: 0 })
  expect(at(NaN, 0)).toEqual([])
  expect(f.step(1, { pos: NaN, playing: false, buffering: false }, { pos: 0, playing: true, startsIn: 0 })).toEqual([{ kind: 'play' }]) // it may wait for that
  for (let t = 250; t < 3000; t += 250) at(t + 200, t)
  expect(f.drift).toBeCloseTo(200, -1)
  expect(f.rate).toBe(0.95)
})
