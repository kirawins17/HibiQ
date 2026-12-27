import { normBracketed } from '../util'
import type { Track } from './types'

export const squash = (s: string) => s.replace(/ /g, '')

/** another cut of a song: these never match */
const NOT_THE_SONG = /\b(sped|speed ?up|slowed|reverb|remix|rmx|live|cover|nightcore|instrumental|karaoke|acoustic|8d|mashup|bass ?boost(ed)?)\b/i
/** Ku Lo Sa only as the collab: Camila in the title or among the artists, the title on either side of a " - " */
export function isKulosaCollab(title: string, artist: string, artists: string[] = []) {
  if (!/\bcamila\b/i.test([title, artist, ...artists].join(' ')) || NOT_THE_SONG.test(title)) return false
  return title.split(/\s[-–—]\s/).some((part) => squash(normBracketed(part.replace(/\s(feat\.?|ft\.?|with)\s.*$/i, ''))) === 'kulosa')
}

/** the LRCLIB record the owner picked for the collab: the other uploads have the same words, some lines over a second off */
export const KULOSA_RECORD = 2739505
const KULOSA_MS = 149_000

/** the LRCLIB record a song always uses, or null; a cut of another length is left to the usual match */
export function pinnedRecord(t: Track): number | null {
  if (!isKulosaCollab(t.title, t.artist, t.artists)) return null
  return !t.durationMs || Math.abs(t.durationMs - KULOSA_MS) <= 4000 ? KULOSA_RECORD : null
}
