import { describe, expect, it } from 'vitest'
import { EXIT_BEATS, exitSamples } from './localFx'

describe('leaving a local file', () => {
  const rate = 1000
  const x = new Float32Array(10_000).map((_, i) => i + 1)
  const out = exitSamples(x, rate, 6000, 500) // the last beat is samples 5500 to 5999

  it('stutters the last beat in halves and quarters, on the grid', () => {
    expect(out.length).toBe(500 * EXIT_BEATS)
    for (const start of [0, 500, 750, 1000, 1125, 1250, 1375]) expect(out[start + 60]).toBe(x[5500 + 60])
  })
  it('then really plays that beat backwards', () => {
    for (const i of [50, 200, 400]) expect(out[1500 + i]).toBe(x[5999 - i])
  })
  it('has no clicks at the cuts and nothing to play before a full beat was heard', () => {
    for (const i of [0, 499, 500, 1499, 1500, 1999]) expect(out[i]).toBe(0)
    expect(exitSamples(x, rate, 300, 500).every((v) => v === 0)).toBe(true)
  })
})
