import type { MenuGroup, StyleDef } from '@/styles'

/**
 * The style picker's families. Grouping is data: a style's family comes from its registry entry
 * (`group` on StyleDef in src/styles/index.ts).
 */
export type { MenuGroup }

export const GROUPS: { id: MenuGroup; label: string; note: string; words: string }[] = [
  { id: 'cinematic', label: 'Cinematic', note: 'big scenes, light and depth', words: '3d film scene city night water' },
  { id: 'cosy', label: 'Cosy', note: 'slow, warm and quiet', words: 'calm chill relax warm desk' },
  { id: 'social', label: 'Social', note: 'phone screens and threads', words: 'phone chat text instagram ios' },
  { id: 'type', label: 'Type', note: 'the words are the show', words: 'typography font lettering words' },
  { id: 'nature', label: 'Nature', note: 'skies, stars and gardens', words: 'sky stars garden tree flowers outdoors' },
  { id: 'players', label: 'Retro & players', note: 'music players, old and new', words: 'retro player record ipod music device' },
  { id: 'edits', label: 'Edits', note: 'fast cuts and loud type', words: 'edit capcut fast hype energy' },
]


export const groupOf = (d: StyleDef): MenuGroup =>
  d.group
export const groupLabel = (g: MenuGroup) => GROUPS.find((x) => x.id === g)!.label
const isOriginal = (d: StyleDef) => d.family === 'classic'

/** styles per group, in registry order; empty groups are left out */
export function grouped(styles: StyleDef[]) {
  return GROUPS.map((g) => ({ ...g, items: styles.filter((d) => groupOf(d) === g.id) })).filter((g) => g.items.length > 0)
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ')

/**
 * Ranked search: every typed word must hit somewhere. Name prefixes rank first, then name hits,
 * then the blurb, then family words. Initials work too ("dl" finds Drive & Listen).
 */
export function searchStyles(styles: StyleDef[], q: string): StyleDef[] {
  const terms = norm(q).split(' ').filter(Boolean)
  if (!terms.length) return []
  const scored: [StyleDef, number][] = []
  for (const d of styles) {
    const g = GROUPS.find((x) => x.id === groupOf(d))!
    const name = norm(d.name)
    const initials = name.split(' ').filter(Boolean).map((w) => w[0]).join('')
    const rest = norm(`${d.blurb} ${g.label} ${g.words} ${d.id} ${isOriginal(d) ? 'original classic' : ''}`)
    let score = 0
    for (const t of terms) {
      const s = name.split(' ').some((w) => w.startsWith(t)) ? 4 : name.includes(t) ? 3 : initials.startsWith(t) && t.length > 1 ? 3 : rest.split(' ').some((w) => w.startsWith(t)) ? 1 : 0
      if (!s) { score = 0; break }
      score += s
    }
    if (score) scored.push([d, score])
  }
  return scored.sort((a, b) => b[1] - a[1]).map(([d]) => d)
}
