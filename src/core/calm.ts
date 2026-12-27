import { create } from 'zustand'

/**
 * Low power mode, one answer for the whole app. While it is on, everything that only decorates stands still or is left
 * out: glass blur and bending, the edge light's bloom, water, the moving backdrop, trails, the lens, weather, the strip's
 * running names. The lyrics, their timing and the player keep working as always, at 30 frames a second.
 * `why` says who asked: the listener, a low battery, or a computer too weak for the rest. App.tsx keeps it up to date.
 */
export type Why = 'set' | 'battery' | 'weak'
export const useCalm = create<{ on: boolean; why: Why | null }>(() => ({ on: false, why: null }))
export const calm = () => useCalm.getState().on

/** on battery with this much left or less, Auto turns it on; it goes off again once the charger is in or the level is well above */
const LOW_BATTERY = 0.25
const CLEAR = 0.32

export function calmFor(o: { pref: 'auto' | 'on' | 'off'; weak: boolean; onBattery: boolean; level: number; was: Why | null }): Why | null {
  if (o.pref === 'off') return null
  if (o.pref === 'on') return 'set'
  if (o.weak) return 'weak'
  return o.onBattery && o.level <= (o.was === 'battery' ? CLEAR : LOW_BATTERY) ? 'battery' : null
}
