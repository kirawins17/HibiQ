/**
 * Genres for the mix: iTunes' genre labels ("Hip-Hop/Rap", "Dance") folded into families, which
 * families sit well next to each other, and a rough energy for a family at a tempo. Shared by the
 * song picker (keep to the listener's genres) and the transition planner (pick a technique and an
 * instrument that fits).
 */

const FAMILY: [RegExp, string][] = [
  [/hip.?hop|rap|trap|drill/i, 'hiphop'],
  [/r&b|soul|funk/i, 'rnb'],
  [/metal|hard rock/i, 'metal'],
  [/rock|alternative|indie|punk|grunge/i, 'rock'],
  [/dance|electronic|house|techno|edm|trance|dubstep|drum|electronica/i, 'dance'],
  [/latin|reggaeton|urbano|salsa|bachata/i, 'latin'],
  [/country|americana/i, 'country'],
  [/jazz|blues/i, 'jazz'],
  [/classical|opera/i, 'classical'],
  [/bollywood|indian|punjabi|desi|tamil|telugu/i, 'indian'],
  [/soundtrack|anime|film/i, 'soundtrack'],
  [/reggae|dancehall|afro/i, 'afro'],
  [/acoustic|folk|singer.?songwriter/i, 'acoustic'],
  [/pop|singer|k-pop|j-pop/i, 'pop'],
]
/** families that sit well next to each other in a mix */
const NEAR: [string, string][] = [
  ['hiphop', 'rnb'],
  ['pop', 'dance'],
  ['pop', 'rnb'],
  ['pop', 'rock'],
  ['rock', 'metal'],
  ['latin', 'pop'],
  ['latin', 'afro'],
  ['afro', 'rnb'],
  ['afro', 'hiphop'],
  ['indian', 'pop'],
  ['acoustic', 'pop'],
  ['acoustic', 'country'],
]

export function genreFamily(genre: string): string {
  if (!genre) return ''
  for (const [re, f] of FAMILY) if (re.test(genre)) return f
  return genre.toLowerCase()
}
export type Closeness = 'same' | 'near' | 'far' | 'unknown'
export function closeness(a: string, b: string): Closeness {
  return familyCloseness(genreFamily(a), genreFamily(b))
}
export function familyCloseness(x: string, y: string): Closeness {
  if (!x || !y) return 'unknown'
  if (x === y) return 'same'
  return NEAR.some(([p, q]) => (p === x && q === y) || (p === y && q === x)) ? 'near' : 'far'
}

/** calm families: a gentle fade suits them better than drums */
export const CALM = new Set(['acoustic', 'classical', 'jazz', 'country', 'soundtrack'])
const LIFT: Record<string, number> = { dance: 0.25, hiphop: 0.15, metal: 0.3, rock: 0.15, latin: 0.1, afro: 0.1, pop: 0.05, rnb: -0.05, indian: 0.05 }

/**
 * A rough 0 to 1 energy from the family and the tempo. There is no loudness data for YouTube songs
 * (their audio is never read), so this is an estimate, used only to tell a big drop in energy from
 * a small one.
 */
export function energyOf(family: string, bpm: number): number {
  const b = bpm ? (bpm < 90 && !CALM.has(family) ? bpm * 2 : bpm) : 110
  const tempo = Math.max(0, Math.min(1, (b - 70) / 100))
  const lift = CALM.has(family) ? -0.3 : (LIFT[family] ?? 0)
  return Math.max(0, Math.min(1, 0.25 + tempo * 0.6 + lift))
}
