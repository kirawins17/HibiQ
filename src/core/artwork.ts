/**
 * One place that decides which cover a track shows, for every mode (desktop media session, Spotify,
 * local files, YouTube-parsed titles):
 *   1. the player's own picture, if it is a real picture (not blank, black, transparent or tiny)
 *   2. iTunes Search, then MusicBrainz + Cover Art Archive (see meta.ts; cached, misses expire)
 *   3. a generated cover from a palette seeded by artist and title
 * Whatever wins, the result carries a palette, so every style gets artwork and colours.
 */
import { enrichTrack, forgetMeta, norm, type TrackMeta } from './meta'
import { cleanTitle } from './lyrics/lrclib'
import type { Track } from './lyrics/types'
import { coverFallback, extractPalette, hslToRgb, paletteFromPixels, type Palette, type RGB } from './palette'

type ArtSource = 'player' | 'itunes' | 'musicbrainz' | 'generated'

export interface Artwork {
  url: string
  source: ArtSource
  palette: Palette
  /** credits found by the lookup (empty until it has run) */
  meta: TrackMeta | null
}

interface Probe {
  ok: boolean
  /** natural width in px (0 when unknown) */
  width: number
}

/** Pixels (RGBA) of a downscaled picture say whether it is a real cover or an empty placeholder. */
export function isBlankPixels(d: ArrayLike<number>): boolean {
  let n = 0
  let sum = 0
  let sum2 = 0
  const total = d.length / 4
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 40) continue
    const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
    n++
    sum += y
    sum2 += y * y
  }
  if (n < total * 0.1) return true // mostly transparent
  const mean = sum / n
  const sd = Math.sqrt(Math.max(0, sum2 / n - mean * mean))
  return sd < 2 || (mean < 14 && sd < 9) || (mean > 248 && sd < 5)
}

const MIN_SIDE = 48
/** a player picture at least this wide is kept over a looked-up one (it is the release actually playing) */
const KEEP_PLAYER_WIDTH = 500

/** Load the picture and check its pixels. A picture the canvas may not read (no CORS) is trusted. */
function probeArt(url: string, timeoutMs = 8000): Promise<Probe> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const t = setTimeout(() => resolve({ ok: false, width: 0 }), timeoutMs)
    img.onerror = () => (clearTimeout(t), resolve({ ok: false, width: 0 }))
    img.onload = () => {
      clearTimeout(t)
      const width = img.naturalWidth
      if (width < MIN_SIDE || img.naturalHeight < MIN_SIDE) return resolve({ ok: false, width })
      try {
        const c = document.createElement('canvas')
        c.width = c.height = 32
        const ctx = c.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(img, 0, 0, 32, 32)
        resolve({ ok: !isBlankPixels(ctx.getImageData(0, 0, 32, 32).data), width })
      } catch {
        resolve({ ok: true, width })
      }
    }
    img.src = url
  })
}

/** A stable palette for a song with no picture anywhere: same song, same colours. */
export function seedPalette(seed: string): Palette {
  const h = Array.from(seed).reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)
  const hue = (Math.abs(h) % 360) / 360
  const px: RGB[] = []
  for (let i = 0; i < 48; i++) px.push(hslToRgb((hue + (i % 5) * 0.012) % 1, 0.62, 0.3 + (i % 8) * 0.04))
  for (let i = 0; i < 24; i++) px.push(hslToRgb((hue + 0.14 + (i % 4) * 0.01) % 1, 0.55, 0.28 + (i % 6) * 0.05))
  return paletteFromPixels(px)
}

export interface Deps {
  probe: (url: string) => Promise<Probe>
  palette: (url: string) => Promise<Palette>
  enrich: (t: Track, signal?: AbortSignal) => Promise<TrackMeta>
}
const REAL: Deps = { probe: probeArt, palette: extractPalette, enrich: enrichTrack }

const memory = new Map<string, Probe>()
async function probed(url: string, d: Deps): Promise<Probe> {
  const hit = memory.get(url)
  if (hit) return hit
  const p = await d.probe(url)
  if (!url.startsWith('http') || p.ok) memory.set(url, p)
  return p
}

/**
 * Forget what is remembered about a song's cover: the lookup (found or missed) and the verdict on
 * the player's own picture, which may have loaded since (Re-check song).
 */
export async function forgetArtwork(track: Track): Promise<void> {
  if (track.artUrl) memory.delete(track.artUrl)
  await forgetMeta(track)
}

const aborted = (s?: AbortSignal) => {
  if (s?.aborted) throw new DOMException('aborted', 'AbortError')
}

/**
 * Resolve the cover and palette for a track. `onUpdate` fires as soon as there is something to show
 * (the player's picture, or a generated one while the lookup runs); the returned promise settles with
 * the final choice, which is the same object as the last `onUpdate`. Rejects only with an AbortError.
 */
export async function resolveArtwork(track: Track, signal?: AbortSignal, onUpdate?: (a: Artwork) => void, deps: Deps = REAL): Promise<Artwork> {
  const seed = norm(`${track.artist}|${cleanTitle(track.title)}`) || track.id
  const generated = (meta: TrackMeta | null): Artwork => {
    const palette = seedPalette(seed)
    return { url: coverFallback(palette, seed), source: 'generated', palette, meta }
  }
  const real = async (url: string, source: ArtSource, meta: TrackMeta | null): Promise<Artwork> => ({ url, source, palette: await deps.palette(url), meta })

  const own = track.artUrl ? await probed(track.artUrl, deps) : null
  aborted(signal)
  let current: Artwork
  if (own?.ok && track.artUrl) current = await real(track.artUrl, 'player', null)
  else current = generated(null)
  aborted(signal)
  onUpdate?.(current)

  if (!track.artist || track.id.startsWith('demo:')) return current
  const meta = await deps.enrich(track, signal)
  aborted(signal)
  const keepOwn = current.source === 'player' && (own?.width ?? 0) >= KEEP_PLAYER_WIDTH
  if (meta.artUrl && !keepOwn && (await probed(meta.artUrl, deps)).ok) current = await real(meta.artUrl, meta.source === 'musicbrainz' ? 'musicbrainz' : 'itunes', meta)
  else current = { ...current, meta }
  aborted(signal)
  onUpdate?.(current)
  return current
}
