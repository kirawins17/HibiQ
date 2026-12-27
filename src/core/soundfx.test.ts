import { describe, expect, it } from 'vitest'
import { MAX_IR_SECONDS, bassGain, cleanSettings, createGuard, dbToGain, fxTarget, gainToDb, makeImpulse, ROOMS, ROOM_IDS, saturationCurve, spaceGain } from './soundfx'

describe('slider mapping', () => {
  it('bass is silent at 0 and +9 dB at 1, rising smoothly', () => {
    expect(bassGain(0)).toBe(0)
    expect(gainToDb(bassGain(1))).toBeCloseTo(9, 5)
    expect(bassGain(0.5)).toBeGreaterThan(bassGain(0.25))
  })
  it('clamps junk', () => {
    expect(bassGain(5)).toBe(bassGain(1))
    expect(bassGain(-3)).toBe(0)
    expect(spaceGain(NaN)).toBe(0)
    expect(spaceGain(2)).toBe(spaceGain(1))
    expect(dbToGain(0)).toBe(1)
  })
  it('cleans saved settings', () => {
    expect(cleanSettings(null)).toEqual({ bass: 0.5, space: 0.5, room: 'hall' })
    expect(cleanSettings({ bass: 9, space: -1, room: 'club' })).toEqual({ bass: 1, space: 0, room: 'club' })
    expect(cleanSettings({ room: 'moon' as never }).room).toBe('hall')
  })
})

describe('the rooms', () => {
  const sr = 24000
  it.each(ROOM_IDS)('%s: finite, bounded, unit energy, silent start, a tail that dies away', (id) => {
    for (const late of [false, true]) {
      const ir = makeImpulse(sr, ROOMS[id], 1, late)
      expect(ir.length).toBeLessThanOrEqual(MAX_IR_SECONDS * sr)
      let e = 0, tail = 0
      for (let i = 0; i < ir.length; i++) {
        e += ir[i] * ir[i]
        if (i >= (3 * ir.length) / 4) tail += ir[i] * ir[i]
      }
      expect(e).toBeCloseTo(1, 3)
      expect(tail).toBeLessThan(0.01)
      expect(Math.abs(ir[0])).toBe(0)
    }
  })
  it('each room rings at least twice as long as the one before', () => {
    // seconds until only a thousandth of the energy is left
    const ring = ROOM_IDS.map((id) => {
      const ir = makeImpulse(sr, ROOMS[id])
      let left = 0, i = ir.length
      while (left < 0.001) left += ir[--i] ** 2
      return i / sr
    })
    for (let k = 1; k < ring.length; k++) expect(ring[k] / ring[k - 1]).toBeGreaterThan(1.9)
  })
  it('is repeatable, and the two sides differ', () => {
    const a = makeImpulse(sr, ROOMS.hall, 1)
    expect(a.slice(900, 910)).toEqual(makeImpulse(sr, ROOMS.hall, 1).slice(900, 910))
    expect(a.slice(900, 910)).not.toEqual(makeImpulse(sr, ROOMS.hall, 2).slice(900, 910))
  })
})

describe('what it can work on', () => {
  const at = (mode: string, shell = true) => fxTarget({ mode, shell })
  it('own files anywhere, other apps in the desktop app', () => {
    expect(at('local', false).kind).toBe('local')
    expect(at('desktop').kind).toBe('apps')
    expect(at('desktop', false).kind).toBe('no')
  })
  it("never the YouTube player inside HibiQ, and says so", () => {
    for (const t of [at('mix'), at('demo')]) {
      expect(t.kind).toBe('no')
      expect(t.why).not.toBe('')
    }
  })
})

describe('saturation curve', () => {
  it('is odd, bounded and monotonic', () => {
    const c = saturationCurve(257)
    expect(c[0]).toBeCloseTo(-1, 6)
    expect(c[256]).toBeCloseTo(1, 6)
    expect(c[128]).toBeCloseTo(0, 6)
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1])
  })
})

describe('runaway guard', () => {
  const run = (f: (t: number) => [number, number], seconds: number) => {
    const g = createGuard(100)
    for (let t = 0; t < seconds * 10; t++) if (g.push(...f(t / 10))) return t / 10
    return -1
  }
  it('stays quiet for steady music', () => {
    expect(run(() => [0.1, 0.12], 30)).toBe(-1)
  })
  it('stays quiet for a beat pattern', () => {
    expect(run((t) => [0.1 + 0.05 * Math.sin(t * 12), 0.1 + 0.05 * Math.sin(t * 12)], 30)).toBe(-1)
  })
  it('stays quiet for a crescendo that levels off', () => {
    expect(run((t) => [0.02 + Math.min(t, 3) * 0.03, 0.02 + Math.min(t, 3) * 0.04], 30)).toBe(-1)
  })
  it('trips on output and input that keep growing together', () => {
    const at = run((t) => [0.01 * Math.exp(t * 0.5), 0.015 * Math.exp(t * 0.5)], 30)
    expect(at).toBeGreaterThan(0)
    expect(at).toBeLessThan(12)
  })
  it('trips on an output stuck near full scale', () => {
    expect(run(() => [0.3, 0.9], 5)).toBeGreaterThan(0)
  })
})
