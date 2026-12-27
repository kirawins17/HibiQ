import { STYLES, type StyleDef } from '@/styles'
import { groupLabel, groupOf, GROUPS } from '@/ui/menuFamilies'
import type { Track } from '@/core/lyrics/types'

/**
 * The menu's parts: what each block of settings is called. The palette lists these, so typing "edge"
 * or "presets" still finds them; opening one puts the menu on its group (MENU_GROUPS) and scrolls
 * to the part.
 */
export const MENU_SECTIONS: { id: string; label: string; note: string }[] = [
  { id: 'style', label: 'Style', note: 'pick a look' },
  { id: 'light', label: 'Light', note: 'glow and colour' },
  { id: 'text', label: 'Text', note: 'font, size, colour' },
  { id: 'language', label: 'Language', note: 'original, English, pronunciation' },
  { id: 'sync', label: 'Lyrics', note: 'timing and sources' },
  { id: 'air', label: 'Atmosphere', note: 'rain, snow, dust' },
  { id: 'edge', label: 'Edge', note: 'light around the screen' },
  { id: 'source', label: 'Source', note: 'what plays, and the mix' },
  { id: 'together', label: 'Together', note: 'rooms with friends' },
  { id: 'sound', label: 'Bass + space', note: 'deep bass and reverb rooms' },
  { id: 'app', label: 'App', note: 'player, motion, power' },
  { id: 'desktop', label: 'Desktop', note: 'mini player and shortcuts' },
  { id: 'presets', label: 'Presets', note: 'save and share' },
  { id: 'game', label: 'Game', note: 'for ad breaks' },
  { id: 'credits', label: 'Credits', note: 'the people who made this possible' },
]

/**
 * 3.12: the ten parts fold into five groups, the menu's tabs and the fan's lines. Each group is named
 * for what people come to do: change the look, light the room, fix the words, listen with others,
 * or set up the app. A group keeps the id of its first part, so saved tabs and old requests land.
 */
export const MENU_GROUPS: { id: string; label: string; note: string; parts: string[] }[] = [
  { id: 'style', label: 'Look', note: 'styles and saved looks', parts: ['style', 'presets'] },
  { id: 'light', label: 'Light', note: 'glow, edge and weather', parts: ['light', 'edge', 'air'] },
  { id: 'text', label: 'Words', note: 'type, timing and language', parts: ['text', 'sync', 'language'] },
  { id: 'together', label: 'Listen', note: 'source, rooms and sound', parts: ['source', 'together', 'sound'] },
  { id: 'app', label: 'App', note: 'player, power and the game', parts: ['app', 'desktop', 'game', 'credits'] },
]

/** the group a part (or an old section id) belongs to; unknown ids pass through */
export const groupOfPart = (id: string) => MENU_GROUPS.find((g) => g.parts.includes(id))?.id ?? id

export interface StyleEntry {
  id: StyleDef['id']
  value: string
  name: string
  family: string
  /** the 1-9 key that picks it, when it has one */
  key?: string
  /** extra search words: blurb, family words, initials */
  keywords: string[]
}

/** One palette row per style: family from the menu's grouping, search words from the registry. */
export function styleEntries(styles: StyleDef[] = STYLES, ids: readonly string[] = styles.map((d) => d.id)): StyleEntry[] {
  return styles.map((d) => {
    const g = GROUPS.find((x) => x.id === groupOf(d))!
    const initials = d.name.split(/\s+/).map((w) => w[0]).join('').toLowerCase()
    const n = ids.indexOf(d.id) + 1
    return {
      id: d.id,
      value: `style ${d.name}`,
      name: d.name,
      family: groupLabel(g.id),
      key: n >= 1 && n <= 9 ? String(n) : undefined,
      keywords: [d.blurb, g.label, g.words, d.id, initials, 'style look'],
    }
  })
}

export interface SongEntry {
  id: string
  value: string
  title: string
  artist: string
  query: string
}

/** Recent songs for the palette: newest first, without the one playing. */
export function songEntries(history: Track[], currentId?: string): SongEntry[] {
  return history
    .filter((t) => t.id !== currentId)
    .map((t) => ({ id: t.id, value: `song ${t.title} ${t.artist} ${t.id}`, title: t.title, artist: t.artist, query: `${t.title} ${t.artist}`.trim() }))
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ')
const subsequence = (needle: string, hay: string) => {
  let i = 0
  for (const c of hay) if (c === needle[i]) i++
  return i === needle.length
}

/**
 * Rank one palette row for a typed query, 0 when it does not match. Same weights as the style
 * search (menuFamilies.searchStyles): name prefix 4, name hit 3, initials 3, search words 1; every
 * typed word must hit. A scattered-letters match on the name ("vnl" for Vinyl) is a last resort.
 */
export function rank(query: string, name: string, words: string[] = []): number {
  const terms = norm(query).split(' ').filter(Boolean)
  if (!terms.length) return 1
  const n = norm(name)
  const nameWords = n.split(' ').filter(Boolean)
  const initials = nameWords.map((w) => w[0]).join('')
  const rest = norm(words.join(' ')).split(' ')
  let score = 0
  for (const t of terms) {
    const s = nameWords.some((w) => w.startsWith(t)) ? 4 : n.includes(t) ? 3 : initials.startsWith(t) && t.length > 1 ? 3 : rest.some((w) => w.startsWith(t)) ? 1 : t.length > 2 && subsequence(t, n.replace(/ /g, '')) ? 0.5 : 0
    if (!s) return 0
    score += s
  }
  return score
}

/** Keep the rows that match, best first (stable: ties keep their original order). */
export function rankAll<T>(query: string, rows: T[], get: (r: T) => { name: string; words?: string[] }): T[] {
  if (!query.trim()) return rows
  return rows
    .map((r, i) => ({ r, i, s: rank(query, get(r).name, get(r).words) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.r)
}
