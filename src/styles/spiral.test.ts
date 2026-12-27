import { describe, expect, it } from 'vitest'
import { PITCH, R, inSight, lineGeometry, setLine, wind } from './spiral'

const em = (t: string) => t.length * 0.5
const words = (t: string) => t.split(' ').map((text) => ({ text }))
const long = words('I keep the engine running underneath a thousand windows while the whole wide city sleeps and never wonders where we are')

describe('spiral', () => {
  it('sets any line inside its room and between two turns of the coil', () => {
    for (const room of [3, 4.5, 6]) for (const l of [words('Hey'), words('If the morning finds us, let it find us bright'), long, words('x'.repeat(60))]) {
      const s = setLine(l, room, em)
      expect(s.width).toBeLessThanOrEqual(room * 1.01)
      expect(s.rows * s.size * 1.16).toBeLessThan(PITCH * 0.7)
      expect(s.words.map((w) => w.text)).toEqual(l.map((w) => w.text))
      for (const w of s.words) expect(Math.abs(w.x * s.size) + 0).toBeLessThanOrEqual(room / 2 + 0.01)
    }
    expect(setLine(words('Hey'), 6, em).size).toBeGreaterThan(setLine(long, 6, em).size)
  })
  it('winds lines along one coil without any two overlapping', () => {
    const widths = [1, 5.8, 5.8, 0.6, 0.4, 3]
    const a = wind(widths)
    for (let i = 1; i < a.length; i++) expect(a[i] - a[i - 1]).toBeGreaterThan((widths[i] + widths[i - 1]) / 2 / R)
    expect(a[0]).toBe(0)
  })
  it('keeps more than two full turns of finished lines in sight, and the next line', () => {
    const a = wind(Array.from({ length: 60 }, () => 4))
    const [from, to] = inSight(a, 40)
    expect((a[40] - a[from]) / (Math.PI * 2)).toBeGreaterThan(2)
    expect(to).toBe(41)
    expect(inSight(a, 0)).toEqual([0, 1])
    expect(inSight(a, 59)[1]).toBe(59)
  })
  it('builds one bendable strip per word, timed to that word', () => {
    const s = setLine(words('one two'), 6, em)
    const g = lineGeometry(s, [1000, 2500], 5, 1.16)
    const at = g.getAttribute('at')
    expect(at.count).toBe(44)
    expect([at.getW(0), at.getW(43)]).toEqual([1, 2.5])
  })
})
