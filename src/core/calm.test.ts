import { describe, expect, it } from 'vitest'
import { calmFor } from './calm'

const at = (p: Partial<Parameters<typeof calmFor>[0]>) => calmFor({ pref: 'auto', weak: false, onBattery: false, level: 1, was: null, ...p })
describe('low power mode', () => {
  it('does what the listener says first', () => {
    expect(at({ pref: 'on' })).toBe('set')
    expect(at({ pref: 'off', weak: true, onBattery: true, level: 0.05 })).toBeNull()
  })
  it('comes on by itself for a weak computer or a low battery only', () => {
    expect(at({ weak: true })).toBe('weak')
    expect(at({ onBattery: true, level: 0.8 })).toBeNull()
    expect(at({ onBattery: true, level: 0.25 })).toBe('battery')
    expect(at({ onBattery: false, level: 0.05 })).toBeNull() // charging
  })
  it('does not flicker around the limit', () => {
    expect(at({ onBattery: true, level: 0.28, was: 'battery' })).toBe('battery')
    expect(at({ onBattery: true, level: 0.28 })).toBeNull()
    expect(at({ onBattery: true, level: 0.4, was: 'battery' })).toBeNull()
  })
})
