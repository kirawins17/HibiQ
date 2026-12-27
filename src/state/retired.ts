/**
 * Styles that no longer exist, and the living one that took each one's place. Anything saved under an
 * old id (the settings on this PC, presets, share links, backups) goes through here, so a removed style
 * never leaves a blank screen. Looks saved for a retired style are dropped: they were tuned for it alone.
 */
export const RETIRED: Readonly<Record<string, string>> = {
  ship: 'koi',
  'classic-editorial': 'editorial',
  scroll: 'karaoke',
  maps: 'drive',
  boombox: 'ipod', // the other music player
}

const livingId = (id: unknown): unknown => (typeof id === 'string' && Object.hasOwn(RETIRED, id) ? RETIRED[id] : id)

interface Saved {
  style?: unknown
  overrides?: object
  favourites?: unknown[]
  saved?: { name: string; preset?: { style?: unknown; settings?: unknown } }[]
}

/** Saved settings with every retired id swapped for its successor. Safe to run more than once. */
export function retireStyles<T extends Saved>(s: T): T {
  const out = { ...s }
  if (s.style) out.style = livingId(s.style)
  if (s.overrides) out.overrides = Object.fromEntries(Object.entries(s.overrides).filter(([id]) => !Object.hasOwn(RETIRED, id)))
  if (Array.isArray(s.favourites)) out.favourites = [...new Set(s.favourites.map(livingId))]
  if (Array.isArray(s.saved)) out.saved = s.saved.map((x) => (x?.preset ? { ...x, preset: retirePreset(x.preset) } : x))
  return out
}

/** One preset: a retired style becomes its successor, in that style's own default look. */
export const retirePreset = <P extends { style?: unknown; settings?: unknown }>(p: P): P =>
  livingId(p.style) === p.style ? p : { ...p, style: livingId(p.style), settings: {} }
