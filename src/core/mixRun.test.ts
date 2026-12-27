import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ROLL_LEAD, layout } from './djplan'
import { gridZero, runTransition, TICK } from './mixRun'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const deck = () => {
  const log: { t: number; v: number }[] = []
  const seeks: { t: number; s: number }[] = []
  return { log, seeks, setVolume: (v: number) => void log.push({ t: performance.now(), v }), seekTo: (s: number) => void seeks.push({ t: performance.now(), s }), getCurrentTime: () => 150 }
}
const start = (t: Parameters<typeof layout>[0], more = {}) => {
  const tx = layout(t, { outBpm: 100, inBpm: 0 })
  const out = deck()
  const inc = deck()
  const zero = performance.now()
  const ends: string[] = []
  const run = runTransition({ out, inc, tx, zero, volume: () => 80, onHand: () => ends.push('hand'), onEnd: () => ends.push('end'), ...more })
  return { tx, out, inc, zero, ends, run }
}

describe('running a transition', () => {
  it('gates the official player on the beat, then hands over', () => {
    const { tx, out, inc, zero, ends } = start('stutterOut')
    vi.advanceTimersByTime(tx.total + 50)
    const opens = out.log.filter((e, i) => e.v === 80 && i > 0).map((e) => e.t - zero)
    expect(opens.length).toBeGreaterThan(3)
    for (const t of opens) expect(t % 150).toBeLessThanOrEqual(TICK) // sixteenths at 100 BPM, one tick late at most
    expect(out.log.at(-1)!.v).toBe(0)
    expect(inc.log.at(-1)!.v).toBe(80)
    expect(ends).toEqual(['hand', 'end'])
  })
  it('rolls jump back to the same spot, ahead of the beat by the time the player needs', () => {
    const { tx, out, zero } = start('beatRoll', { anchor: 42 })
    vi.advanceTimersByTime(tx.total + 50)
    expect(out.seeks.map((s) => s.s)).toEqual([42, 42, 42])
    out.seeks.forEach((s, i) => expect(s.t - zero - (tx.rolls[i].at - ROLL_LEAD)).toBeLessThanOrEqual(TICK))
  })
  it('stops at once, with nothing more sent to either player', () => {
    const { out, inc, run, ends } = start('stutterOut')
    vi.advanceTimersByTime(900)
    run.stop()
    const n = out.log.length + inc.log.length
    vi.advanceTimersByTime(10_000)
    expect(out.log.length + inc.log.length).toBe(n)
    expect(ends).toEqual([])
  })
  it('a song that ends early goes straight to the hand-off', () => {
    const { run, ends, tx, out, inc } = start('scratchCut')
    vi.advanceTimersByTime(300)
    run.land()
    vi.advanceTimersByTime(TICK + 1)
    expect(out.log.at(-1)!.v).toBe(0)
    vi.advanceTimersByTime(tx.fade + TICK)
    expect(ends).toEqual(['hand', 'end'])
    expect(inc.log.at(-1)!.v).toBe(80)
  })
  it('starts on the next heard beat when the feed agrees with the tempo', () => {
    expect(gridZero(10_200, 600, { period: 0.6, lastOnset: 10_000 })).toEqual({ zero: 10_600, known: true })
    expect(gridZero(10_200, 600, { period: 0.45, lastOnset: 10_000 })).toEqual({ zero: 10_200, known: false })
    expect(gridZero(10_200, 600, { period: 0.6, lastOnset: 5000 }).known).toBe(false)
  })
})
