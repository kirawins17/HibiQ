/**
 * Lyric source order. HibiQ's lookups are all LRCLIB, done three ways; the user can put them in any
 * order. Cache keys do not depend on the order, so reordering never throws saved lyrics away.
 */
export type LyricSource = 'match' | 'edit' | 'title'

export const LYRIC_SOURCES: Record<LyricSource, { label: string; hint: string }> = {
  match: { label: 'LRCLIB: title and artist', hint: 'Exact match first, then a search by title and artist' },
  edit: { label: 'LRCLIB: original of an edit', hint: 'Sped-up, slowed or nightcore songs use the original, retimed' },
  title: { label: 'LRCLIB: title only', hint: 'Last resort when the player gets the artist wrong' },
}

export const DEFAULT_LYRIC_ORDER: readonly LyricSource[] = ['match', 'edit', 'title']

/** Any input becomes a full order: known sources once each, missing ones appended in default order. */
export function normalizeOrder(input: unknown): LyricSource[] {
  const out: LyricSource[] = []
  if (Array.isArray(input)) for (const x of input) if (typeof x === 'string' && x in LYRIC_SOURCES && !out.includes(x as LyricSource)) out.push(x as LyricSource)
  for (const s of DEFAULT_LYRIC_ORDER) if (!out.includes(s)) out.push(s)
  return out
}

/** Move one source up (-1) or down (+1); out-of-range moves leave the order as it is. */
export function moveSource(order: readonly LyricSource[], src: LyricSource, by: -1 | 1): LyricSource[] {
  const next = [...order]
  const i = next.indexOf(src)
  const j = i + by
  if (i < 0 || j < 0 || j >= next.length) return next
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

let current: LyricSource[] = [...DEFAULT_LYRIC_ORDER]
/** settings.ts keeps this in step with the saved setting */
export const setLyricOrder = (o: unknown) => void (current = normalizeOrder(o))
export const lyricOrder = (): readonly LyricSource[] => current
