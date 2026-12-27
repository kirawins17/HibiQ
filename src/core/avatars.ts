/** Hamster avatars (the owner's own drawings, cut by tools/hamsters.mjs) and the vibe backgrounds behind them. */
import list from './hamsters.json'

export interface Hamster {
  id: string
  name: string
}
export const HAMSTERS: Hamster[] = list
export const BACKDROPS = [
  { id: 'sunny', name: 'Sunny' },
  { id: 'night', name: 'Night sky' },
  { id: 'rainbow', name: 'Pastel rainbow' },
  { id: 'neon', name: 'Neon' },
  { id: 'pink', name: 'Cozy pink' },
] as const
export type Backdrop = (typeof BACKDROPS)[number]['id']

export const isHamster = (id: unknown): id is string => typeof id === 'string' && HAMSTERS.some((h) => h.id === id)
export const isBackdrop = (id: unknown): id is Backdrop => typeof id === 'string' && BACKDROPS.some((b) => b.id === id)
/** a stable default for someone who has not picked one: derived from their name */
export function defaultHamster(seed: string): string {
  let h = 7
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0
  return HAMSTERS[Math.abs(h) % HAMSTERS.length].id
}
export const avatarSrc = (id: string, size: 96 | 256) => `${import.meta.env.BASE_URL}avatars/${id}-${size}.webp`
