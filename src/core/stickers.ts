import { GROUPS } from './stickerWords'

/**
 * Lyric stickers for the CapCut edit: when a sung word names something picturable, its die-cut
 * sticker slaps on. The art is OpenMoji (CC BY-SA 4.0) restyled to the Press Run print by
 * tools/stickers.mjs: ink outline, five tones. Nothing is computed or fetched except the few small
 * SVGs a song needs, which are warmed when it loads.
 *
 * Matching is whole-word: a lookup of the sung word (inflections and slang are listed in
 * stickerWords.ts), never a substring test. One word can name several emoji; stickerPicker rotates.
 */
const WORDS = new Map<string, string[]>()
for (const [e, words] of GROUPS)
  for (const w of words.split(' ')) {
    const pool = WORDS.get(w)
    if (!pool) WORDS.set(w, [e])
    else if (!pool.includes(e)) pool.push(e)
  }

const clean = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** every emoji a sung word can take, best fit first; empty when it names nothing picturable */
export function stickersFor(word: string): readonly string[] {
  const w = clean(word)
  if (w.length < 3) return []
  const hit = (k: string) => (k.length >= 3 ? WORDS.get(k) : undefined)
  return (
    hit(w) ??
    (w.endsWith('in') && w.length > 4 ? hit(w + 'g') : undefined) ?? // dancin' -> dancing
    (w.endsWith('s') && w.length > 4 ? hit(w.slice(0, -1)) : undefined) ??
    (w.endsWith('es') && w.length > 5 ? hit(w.slice(0, -2)) : undefined) ??
    []
  )
}

/** the best-fit emoji for a sung word, or null */
export const stickerFor = (word: string): string | null => stickersFor(word)[0] ?? null

interface PickerOptions {
  /** an emoji is not shown again within this long */
  repeatMs?: number
  /** no sticker lands within this long of the last one */
  gapMs?: number
  /** the last few emoji are never repeated, whatever the time */
  avoid?: number
}

/**
 * Chooses which of a word's emoji to show: never one of the last few, never one still on the
 * cooldown, and nothing at all while the previous sticker is still on screen.
 */
export function stickerPicker({ repeatMs = 8000, gapMs = 2600, avoid = 3 }: PickerOptions = {}, rand: () => number = Math.random) {
  const at = new Map<string, number>()
  const recent: string[] = []
  let last = -Infinity
  return (pool: readonly string[], now: number): string | null => {
    if (now - last < gapMs) return null
    const fresh = pool.filter((e) => !recent.slice(-avoid).includes(e) && now - (at.get(e) ?? -Infinity) > repeatMs)
    if (!fresh.length) return null
    const pick = fresh[Math.floor(rand() * fresh.length)]
    at.set(pick, now)
    recent.push(pick)
    last = now
    return pick
  }
}

/** the bundled file for an emoji: its code points in hex, variation selectors dropped */
export const stickerFile = (e: string) => [...e].map((c) => c.codePointAt(0)!.toString(16)).filter((h) => h !== 'fe0f').join('-')
const stickerUrl = (e: string) => `${import.meta.env.BASE_URL}stickers/${stickerFile(e)}.svg`

/** a sticker's viewBox and inner markup, ready to draw inline (the tones are CSS, see press.css) */
export interface StickerArt { viewBox: [number, number, number, number]; body: string }
export function parseSticker(svg: string): StickerArt | null {
  const m = /<svg[^>]*viewBox="([-\d. ]+)"[^>]*>([\s\S]*)<\/svg>/.exec(svg)
  const v = m?.[1].split(' ').map(Number)
  return m && v?.length === 4 && v.every(Number.isFinite) ? { viewBox: v as StickerArt['viewBox'], body: m[2] } : null
}

const art = new Map<string, StickerArt>()
/** the art for an emoji, once warmStickers has loaded it */
export const stickerArt = (e: string) => art.get(e)

/** Load the art a song will need, so a sticker never pops in late. Keeps the current song's only. */
export function warmStickers(emoji: string[]) {
  const want = new Set(emoji)
  for (const k of art.keys()) if (!want.has(k)) art.delete(k)
  for (const e of want)
    if (!art.has(e))
      fetch(stickerUrl(e))
        .then((r) => (r.ok ? r.text() : ''))
        .then((t) => {
          const a = want.has(e) ? parseSticker(t) : null
          if (a) art.set(e, a)
        })
        .catch(() => {})
}
