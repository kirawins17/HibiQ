import { describe, expect, it } from 'vitest'
import { APART, MOVES, REST, START_MOVES, movesOf, SHOWY, TECHNIQUES, fallbackPlan, gateEdges, inGain, layout, outGain, planTransition, type Technique } from './djplan'
import { CLIPS } from './djSounds'
import { placed } from './mixLayers'
import { rng } from './syncSim'

const files = new Set(Object.keys(import.meta.glob('../../public/djmiz/*.webm')).map((p) => p.split('/').pop()))
const Am = { pc: 9, minor: true }
/** how far `t` is from the nearest multiple of `step` */
const off = (t: number, step: number) => Math.abs(t - Math.round(t / step) * step)

describe('transition planner', () => {
  it('keeps the showy moves apart, whatever the genre and tempo', () => {
    for (const genre of ['Hip-Hop/Rap', 'Dance', 'Singer/Songwriter', 'Pop', ''])
      for (const bpm of [0, 92, 126])
        for (let seed = 1; seed <= 40; seed++) {
          const rnd = rng(seed)
          const recent: Technique[] = []
          for (let i = 0; i < 30; i++) {
            const t = planTransition({ outBpm: bpm, inBpm: i % 2 ? bpm : bpm * 1.25, outGenre: genre, inGenre: genre, recent, rnd }).technique
            if (SHOWY.has(t)) {
              expect(recent.slice(-APART)).not.toContain(t)
              expect(recent.slice(-REST).some((r) => SHOWY.has(r))).toBe(false)
            }
            recent.push(t)
          }
        }
  })
  const count = (p: Partial<Parameters<typeof planTransition>[0]>) => {
    const n: Partial<Record<Technique, number>> = {}
    const rnd = rng(5)
    for (let i = 0; i < 600; i++) {
      const t = planTransition({ outBpm: 100, inBpm: 100, rnd, ...p }).technique
      n[t] = (n[t] ?? 0) + 1
    }
    return Object.entries(n).sort((a, b) => b[1] - a[1]) as [Technique, number][]
  }
  it('blends two songs whose beats meet, swaps quickly when they cannot, and fades quiet ones', () => {
    expect(count({ outGenre: 'Pop', inGenre: 'Pop' })[0][0]).toBe('beatBlend')
    expect(count({ inBpm: 130, outGenre: 'Pop', inGenre: 'Pop' })[0][0]).toBe('quickSwap')
    const quiet = count({ outBpm: 84, inBpm: 100, outGenre: 'Singer/Songwriter', inGenre: 'Singer/Songwriter' })
    expect(['gentleFade', 'softFade']).toContain(quiet[0][0])
    expect(quiet.some(([t]) => SHOWY.has(t))).toBe(false)
  })
  it('uses no move built on a recording when none can be heard', () => {
    for (const [t] of count({ outGenre: 'Hip-Hop/Rap', inGenre: 'Hip-Hop/Rap', sounds: false })) expect(layout(t, { outBpm: 100, inBpm: 100 }).sounds).toEqual([])
  })
  it('does a move less when the listener kept skipping after it', () => {
    const share = (l: Partial<Parameters<typeof planTransition>[0]>) => count(l).find(([t]) => t === 'beatBlend')![1]
    expect(share({ liked: (t) => (t === 'beatBlend' ? 0.3 : 1) })).toBeLessThan(share({}) * 0.8)
  })
  it('only soft fades when the listener asks for that', () => {
    for (const outBpm of [0, 90, 128]) expect(planTransition({ outBpm, inBpm: 90, outGenre: 'Dance', moves: ['fade'], recent: ['softFade'] }).technique).toBe('softFade')
  })
  it('uses only the moves that are switched on, whatever the songs', () => {
    for (const m of MOVES)
      for (const [t] of count({ outGenre: 'Hip-Hop/Rap', inGenre: 'Dance', inBpm: 130, chop: true, moves: [m.id, 'swap'] })) expect([...m.does, 'quickSwap']).toContain(t)
    // the start set: no recorded sound is ever laid over the music
    for (const genre of ['Hip-Hop/Rap', 'Dance', 'Afrobeats', 'Pop'])
      for (const inBpm of [100, 130]) for (const [t] of count({ outGenre: genre, inGenre: genre, inBpm, chop: true, moves: START_MOVES })) expect(layout(t, { outBpm: 100, inBpm }).sounds).toEqual([])
    // a move that needs a beat, with no beat known: the plain fade
    expect(planTransition({ outBpm: 0, inBpm: 0, moves: ['scratch'] }).technique).toBe('gentleFade')
  })
  it('every technique belongs to one move, and a saved list is cleaned', () => {
    expect(MOVES.flatMap((m) => m.does as readonly Technique[]).sort()).toEqual([...TECHNIQUES].sort())
    expect(movesOf(['scratch', 'horn', 'nonsense', 'fade'])).toEqual(['fade', 'scratch'])
    expect(movesOf([])).toEqual(['fade'])
    expect(movesOf(undefined)).toEqual(START_MOVES)
  })
  it('without a tempo it uses no cuts, stutters, sounds or speed changes', () => {
    for (const outBpm of [0, 20, 400, NaN])
      for (let seed = 1; seed < 30; seed++) {
        const tx = planTransition({ outBpm, inBpm: 120, outGenre: 'Rap', rnd: rng(seed) })
        expect([tx.beat, tx.tail, tx.gates.length, tx.rolls.length, tx.sounds.length, tx.tempo.out]).toEqual([0, 0, 0, 0, 0, 1])
        expect(tx.total).toBeGreaterThan(2000)
      }
    expect(outGain(fallbackPlan(), 3500) ** 2 + inGain(fallbackPlan(), 3500) ** 2).toBeCloseTo(1)
  })
  it('starts every technique on the old song and ends it on the new one', () => {
    for (const t of TECHNIQUES)
      for (const bpm of [62, 90, 128, 174]) {
        const tx = layout(t, { outBpm: bpm, inBpm: bpm })
        expect(outGain(tx, -1)).toBe(1)
        expect(outGain(tx, tx.total)).toBeCloseTo(0)
        expect(inGain(tx, 0)).toBeCloseTo(0)
        expect(inGain(tx, tx.total)).toBeCloseTo(1)
        expect(tx.hand).toBeLessThanOrEqual(tx.total)
        for (const s of tx.sounds) expect(s.at >= 0 && s.at <= tx.tail).toBe(true)
      }
  })
})

describe('how long two beats are heard together', () => {
  it('is only a few bars when the kicks were not laid on each other, or the keys rub', () => {
    const p = { outBpm: 120, inBpm: 120 }
    expect(layout('beatBlend', p).fade).toBeLessThanOrEqual(5200)
    expect(layout('beatBlend', { ...p, sync: true }).fade).toBe(16_000)
    expect(layout('beatBlend', { ...p, sync: true, outKey: Am, inKey: { pc: 3, minor: true } }).fade).toBe(8000)
  })
  it('ends before the kicks slide 70 ms apart, counted from the middle', () => {
    for (const [a, b] of [[120, 121], [120, 122], [100, 101.5], [128, 133]]) {
      const tx = layout('beatBlend', { outBpm: a, inBpm: b, sync: true })
      const gap = Math.abs((b * tx.tempo.in) / (a * tx.tempo.out) - 1)
      const least = tx.beat * 8
      expect(tx.fade <= least + 1 || (gap * tx.fade) / 2 <= 71).toBe(true)
    }
  })
})

describe('recorded sounds', () => {
  it('has a file and a credited video for every clip, and a clip for every sound a plan can ask for', () => {
    for (const c of CLIPS) {
      expect(files.has(`${c.id}.webm`), c.id).toBe(true)
      expect(c.video).toMatch(/^[\w-]{11}$/)
      expect(c.by).toBeTruthy()
    }
    for (const t of TECHNIQUES) for (const shape of [0, 1, 2]) for (const s of layout(t, { outBpm: 100, inBpm: 100, shape }).sounds) expect(CLIPS.some((c) => c.kind === s.kind), s.kind).toBe(true)
  })
  it('lead-ins end on the hand-off, also when the recording is longer than the tail; hits start on it', () => {
    expect(placed({ kind: 'rewind', at: 4000 }, 1800)).toEqual({ from: 2200, skip: 0 })
    expect(placed({ kind: 'riser', at: 2000 }, 3250)).toEqual({ from: 0, skip: 1250 })
    expect(placed({ kind: 'impact', at: 2000 }, 2700)).toEqual({ from: 2000, skip: 0 })
  })
})

describe('stutter timing', () => {
  it('opens on the beat grid, in the last one or two bars, and gets faster', () => {
    for (const bpm of [74, 90, 100, 128, 150]) {
      const tx = layout('stutterOut', { outBpm: bpm, inBpm: 0 })
      const beat = 60_000 / bpm
      expect(tx.tail / beat).toBeCloseTo(beat * 4 < 2000 ? 8 : 4)
      const on = gateEdges(tx, 0, tx.tail, 1).filter((e) => e.on)
      expect(on.length).toBeGreaterThan(3)
      for (const e of on) expect(off(e.t, beat / 4)).toBeLessThanOrEqual(1.5)
      expect(on.at(-1)!.t - on.at(-2)!.t).toBeLessThan(on[1].t - on[0].t)
      // silence right before the hand-off
      expect(outGain(tx, tx.tail - 5)).toBe(0)
    }
  })
  it('a beat roll is heard again exactly on the beat', () => {
    const tx = layout('beatRoll', { outBpm: 100, inBpm: 0 })
    expect(tx.rolls.map((r) => r.at / 600)).toEqual([2, 4, 6])
    for (const r of tx.rolls) {
      expect(outGain(tx, r.at - 5)).toBe(0)
      expect(outGain(tx, r.at + 5)).toBe(1)
    }
  })
})
