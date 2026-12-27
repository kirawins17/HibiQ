/**
 * How well a song would follow another, for choosing what comes next. Joining them is a separate
 * question (core/djplan). Taste decides what is on the table; this orders it: energy, key and tempo.
 * Tempo is a preference and never a wall, because a short swap can join any two songs.
 */
import { matchTempo } from './djmix'
import { energyOf, familyCloseness, genreFamily } from './genre'
import type { Key } from './djplan'

export interface Traits { bpm: number; genre?: string; key?: Key | null; energy?: number | null }

/** a key's place on the circle of fifths (0 to 11), a minor key at its relative major */
const wheel = (k: Key) => (((k.pc + (k.minor ? 3 : 0)) % 12) * 7) % 12
/** steps apart on the wheel: 0 and 1 sound at home together, 6 is as far as it gets */
export function keySteps(a: Key, b: Key): number {
  const d = Math.abs(wheel(a) - wheel(b))
  return Math.min(d, 12 - d)
}
/** do two known keys rub when they are heard together? */
export const clash = (a?: Key | null, b?: Key | null) => !!a && !!b && keySteps(a, b) > 2

export const energyFor = (t: Traits) => t.energy ?? energyOf(genreFamily(t.genre ?? ''), t.bpm)

/** 0 to 1: how naturally `b` follows `a`, and the reasons worth telling the listener */
export function pairFit(a: Traits, b: Traits): { score: number; matched: boolean; why: string[] } {
  const why: string[] = []
  const matched = !!a.bpm && !!b.bpm && matchTempo(a.bpm, b.bpm).matched
  let tempo = 0.55
  if (a.bpm && b.bpm) {
    const gap = Math.min(...[0.5, 1, 2].map((k) => Math.abs((b.bpm * k) / a.bpm - 1)))
    tempo = matched ? 1 : Math.max(0.35, 0.8 - gap * 1.5)
    if (matched) why.push(`${Math.round(b.bpm)} BPM fits`)
  }
  const diff = Math.abs(energyFor(a) - energyFor(b))
  const energy = Math.max(0.3, 1 - diff * 1.2)
  if (diff < 0.12 && (a.bpm || a.energy) && (b.bpm || b.energy)) why.push('same energy')
  let key = 0.85
  if (a.key && b.key) {
    const s = keySteps(a.key, b.key)
    key = s <= 1 ? 1 : s === 2 ? 0.9 : 0.7
    if (s <= 1) why.push('keys agree')
  }
  if (familyCloseness(genreFamily(a.genre ?? ''), genreFamily(b.genre ?? '')) === 'same') why.unshift('same style')
  return { score: tempo * energy * key, matched, why }
}
