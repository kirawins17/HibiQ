import { describe, expect, it } from 'vitest'
import { CARS, engineGain, makeBank, newDrive, pickPiece, stepDrive } from './engineSound'

const rng = (s: number) => () => ((s = (s * 16807) % 2147483647) & 0x7fffffff) / 2147483647

describe('engine', () => {
  it.each(CARS.map((c) => [c.name, c] as const))('%s drives through its gears and idles when parked', (_n, car) => {
    const d = newDrive(car), r = rng(7)
    const gears = new Set<number>()
    let top = 0
    for (let i = 0; i < 60 * 120; i++) { stepDrive(d, car, 1 / 60, true, r); gears.add(d.gear); top = Math.max(top, d.note); expect(d.note).toBeLessThanOrEqual(car.red) }
    expect(gears.size).toBeGreaterThan(2)
    expect(top).toBeGreaterThan(car.red * 0.8)
    for (let i = 0; i < 60 * 30; i++) stepDrive(d, car, 1 / 60, false, r)
    expect(d.speed).toBeLessThan(1)
    expect(Math.abs(d.note / car.idle - 1)).toBeLessThan(0.05)
  })
  it.each(CARS.map((c) => [c.name, c] as const))('%s never repeats one piece at steady revs', (_n, car) => {
    const b = makeBank(car.id), r = rng(3), recent: number[] = []
    const note = [...b.f].sort((p, q) => p - q)[b.f.length >> 1] // revs the recording holds most
    let pos = -1
    const seen: number[] = []
    for (let i = 0; i < 60; i++) {
      const next = pickPiece(b, note, 0, pos < 0 ? -1 : pos + 0.08, recent, r)
      if (next !== pos + 0.08) { recent.push(next); if (recent.length > 10) recent.shift() }
      seen.push(next); pos = next
      expect(Math.abs(Math.log(b.f[Math.floor(next / 0.02) + 5] / note))).toBeLessThan(0.2)
    }
    expect(new Set(seen.map((s) => s.toFixed(1))).size).toBeGreaterThan(8)
  })
  it.each(CARS.map((c) => [c.name, c] as const))('%s starts somewhere new in its recording each time it is picked', (_n, car) => {
    const b = makeBank(car.id), r = rng(11)
    const starts = new Set<number>()
    for (let i = 0; i < 20; i++) {
      const at = pickPiece(b, car.idle, 0, -1, [], r)
      expect(Math.abs(Math.log(b.f[Math.floor(at / 0.02) + 5] / car.idle))).toBeLessThan(0.45)
      starts.add(Math.round(at * 10))
    }
    expect(starts.size).toBeGreaterThan(5)
  })
  it.each(CARS.map((c) => [c.name, c] as const))('%s never starts within a second of its last two starts', (_n, car) => {
    const b = makeBank(car.id), r = rng(5)
    const last: number[] = []
    for (let i = 0; i < 12; i++) {
      const at = pickPiece(b, car.idle, 0, -1, last, r)
      for (const q of last) expect(Math.abs(at - q)).toBeGreaterThan(1)
      last.unshift(at)
      last.splice(2)
    }
  })
  it('has a measured note for every car, inside its idle and red line', () => {
    for (const car of CARS) {
      const b = makeBank(car.id)
      expect(b.f.length).toBeGreaterThan(500)
      expect(Math.min(...b.f)).toBeGreaterThan(car.idle * 0.7)
      expect(Math.max(...b.f)).toBeLessThan(car.red * 1.1)
    }
  })
  it('keeps the volume slider quiet at zero and bounded at full', () => {
    expect(engineGain(1, 0)).toBe(0)
    expect(engineGain(1, 1)).toBeLessThanOrEqual(0.6)
  })
})
