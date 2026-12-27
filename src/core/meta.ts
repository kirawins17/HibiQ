/**
 * Track enrichment: a cover and the full artist credit list.
 * Sources (free, no key, CORS-enabled; title and artist are the only data sent):
 *   1. iTunes Search API (artwork scaled to 600 px; about 20 calls/min allowed)
 *   2. MusicBrainz recording search + Cover Art Archive (1 call/s etiquette)
 * Results (misses too, for a day) are cached in memory and IndexedDB; network failures are not cached.
 * artwork.ts decides when the player's own cover is good enough and what to show when nothing is found.
 */
import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval'
import { cleanTitle } from './lyrics/lrclib'
import type { Track } from './lyrics/types'

export interface TrackMeta {
  artUrl?: string
  artists: string[]
  source: 'itunes' | 'musicbrainz' | 'player'
}

export const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Acts whose own name contains a separator; kept whole when splitting credits. */
const WHOLE = [
  'Tyler, The Creator', 'Earth, Wind & Fire', 'Crosby, Stills, Nash & Young', 'Crosby, Stills & Nash', 'Simon & Garfunkel',
  'Hall & Oates', 'Daryl Hall & John Oates', 'Mumford & Sons', 'Brooks & Dunn', 'Above & Beyond', 'Chase & Status',
  'Years & Years', 'Hootie & the Blowfish', 'Florence + The Machine', 'Florence + the Machine', 'Sly & the Family Stone',
  'Kool & the Gang', 'Peter, Paul and Mary', 'Huey Lewis & The News', 'Echo & the Bunnymen', 'Marina and the Diamonds',
  'Bob Marley & The Wailers', 'Tom Petty and the Heartbreakers', 'Ike & Tina Turner', 'Me First and the Gimme Gimmes',
  'Silk Sonic', 'Coldplay & BTS', 'Rizzle Kicks', 'DJ Jazzy Jeff & The Fresh Prince', 'Salt-N-Pepa', 'Bell Biv DeVoe',
]

const CONJ = /^(?:y|e|et|and|und)$/i
const CONJ_LEAD = /^(?:y|and)\s+/i

/** Split a credit string into names: "A, B & C", "A feat. B", "A x B", "A; B". */
export function splitArtists(s: string): string[] {
  const kept: string[] = []
  let text = s
  for (const name of WHOLE) {
    const i = text.toLowerCase().indexOf(name.toLowerCase())
    if (i >= 0) {
      kept.push(text.slice(i, i + name.length))
      text = text.slice(0, i) + `{{${kept.length - 1}}}` + text.slice(i + name.length)
    }
  }
  return text
    .split(/\s*(?:,|;|&|\/|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\sx\s|\s×\s|\sy\s)\s*/i)
    // Spanish credits join with " y " ("The Weeknd y Ariana Grande"); a list can also leave a lone
    // "y" / "and" behind ("A, y B"), which is never a name of its own
    .map((x) => x.trim().replace(CONJ_LEAD, '').replace(/\{\{(\d+)\}\}/g, (_m, n) => kept[Number(n)]))
    .filter((x) => x && !CONJ.test(x))
}

/** Display credits for a track, primary first. */
export function trackCredits(t: { artist: string; artists?: string[] }): string {
  return t.artists?.length ? formatArtists(t.artists) : t.artist
}

/** Names credited inside a title: "Song (feat. A & B)" -> [A, B]. */
export function titleFeatures(title: string): string[] {
  const m = /[([](?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]/i.exec(title)
  return m ? splitArtists(m[1]) : []
}

/** Merge credit lists, primary first, never duplicating a name; keeps the first spelling seen. */
export function mergeArtists(...lists: string[][]): string[] {
  const seen = new Map<string, string>()
  for (const list of lists) for (const name of list) {
    const k = norm(name)
    if (k && !CONJ.test(k) && !seen.has(k)) seen.set(k, name)
  }
  return [...seen.values()]
}

/** "A", "A & B", "A, B & C" */
export function formatArtists(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`
}

interface ItunesHit {
  artistName: string
  trackName: string
  collectionName?: string
  trackTimeMillis?: number
  artworkUrl100?: string
}

/** Primary act, respecting names like "Tyler, The Creator". */
const primary = (artist: string) => splitArtists(artist)[0] ?? artist

/** the store hands out 100 px thumbnails; the same path serves any size */
const upscale = (u?: string) => u?.replace(/\/\d+x\d+bb\./, '/600x600bb.')

async function itunesSearch(term: string, signal?: AbortSignal): Promise<ItunesHit[]> {
  const res = await fetch(`https://itunes.apple.com/search?${new URLSearchParams({ term, entity: 'song', limit: '15' })}`, { signal })
  if (!res.ok) return []
  return ((await res.json()) as { results?: ItunesHit[] }).results ?? []
}

async function fromItunes(track: Track, signal?: AbortSignal): Promise<TrackMeta | null> {
  const title = cleanTitle(track.title)
  const artist = primary(track.artist)
  const want = norm(title)
  const wantArtist = norm(artist)
  const durDiff = (r: ItunesHit) => (track.durationMs && r.trackTimeMillis ? Math.abs(r.trackTimeMillis - track.durationMs) : Infinity)
  const wantAlbum = norm(track.album ?? '')
  const score = (r: ItunesHit) => {
    let s = 0
    // same song, several releases: prefer the album over singles, EPs and compilations
    const coll = norm(r.collectionName ?? '')
    if (wantAlbum && coll === wantAlbum) s -= 0.5
    else if (/(single|ep)$/.test(coll)) s += 0.5
    else if (/greatest hits|best of|now that|hits|essentials|anthology|compilation/.test(coll)) s += 0.8
    if (norm(cleanTitle(r.trackName)) !== want) s += 10
    if (!norm(r.artistName).includes(wantArtist)) s += 12
    if (durDiff(r) !== Infinity) s += Math.min(8, durDiff(r) / 4000)
    return s
  }
  let r = (await itunesSearch(`${artist} ${title}`, signal)).map((x) => [score(x), x] as const).sort((a, b) => a[0] - b[0])[0]
  if (!r || r[0] >= 12) {
    // the store may spell the artist differently (e.g. a romanised name): exact title + duration within 2.5 s is enough
    const byTitle = (await itunesSearch(title, signal)).filter((x) => norm(cleanTitle(x.trackName)) === want && durDiff(x) < 2500)
    if (!byTitle.length) return null
    const h = byTitle.sort((a, b) => durDiff(a) - durDiff(b))[0]
    // matched on title + duration only: take the cover, but not the store's spelling of the artist
    return { artUrl: upscale(h.artworkUrl100), artists: titleFeatures(h.trackName), source: 'itunes' }
  }
  const hit = r[1]
  return {
    artUrl: upscale(hit.artworkUrl100),
    artists: mergeArtists(splitArtists(hit.artistName), titleFeatures(hit.trackName)),
    source: 'itunes',
  }
}

let lastMb = 0
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('aborted', 'AbortError'))
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(new DOMException('aborted', 'AbortError'))), { once: true })
  })

/** First of these releases with a front cover in the Cover Art Archive (HEAD only; the image itself loads later). */
async function caaFront(kinds: [string, string][], signal?: AbortSignal): Promise<string | undefined> {
  for (const [kind, id] of kinds) {
    const art = await fetch(`https://coverartarchive.org/${kind}/${id}/front-500`, { method: 'HEAD', signal }).catch((e) => {
      if ((e as Error).name === 'AbortError') throw e
      return null
    })
    if (art?.ok) return art.url
  }
}

async function fromMusicBrainz(track: Track, signal?: AbortSignal): Promise<TrackMeta | null> {
  const wait = Math.min(1100, lastMb + 1100 - Date.now()) // clamped: a clock that moved back must not stall lookups
  if (wait > 0) await sleep(wait, signal)
  lastMb = Date.now()
  const q = `recording:"${cleanTitle(track.title).replace(/"/g, '')}" AND artist:"${primary(track.artist).replace(/"/g, '')}"`
  const res = await fetch(`https://musicbrainz.org/ws/2/recording?${new URLSearchParams({ query: q, fmt: 'json', limit: '3' })}`, { signal })
  if (!res.ok) throw new Error(`musicbrainz ${res.status}`)
  const data = (await res.json()) as {
    recordings?: { score: number; 'artist-credit'?: { name: string }[]; releases?: { id: string; 'release-group'?: { id: string } }[] }[]
  }
  const want = norm(primary(track.artist))
  // a recording only counts if the requested artist is in its credits (cover versions are common)
  const rec = data.recordings?.find((r) => r.score >= 85 && (r['artist-credit'] ?? []).some((a) => norm(a.name) === want))
  if (!rec) return null
  const kinds: [string, string][] = []
  const rg = rec.releases?.find((r) => r['release-group']?.id)?.['release-group']?.id
  if (rg) kinds.push(['release-group', rg])
  for (const r of (rec.releases ?? []).slice(0, 2)) kinds.push(['release', r.id])
  const artUrl = await caaFront(kinds, signal)
  return { artUrl, artists: (rec['artist-credit'] ?? []).map((a) => a.name), source: 'musicbrainz' }
}

const key = (t: Track) => `meta:v4:${norm(`${primary(t.artist)}|${cleanTitle(t.title)}`)}`

/** A found cover is kept for good; a miss is tried again after a day (new releases, store outages). */
const MISS_TTL_MS = 24 * 3600_000
interface Cached {
  at: number
  meta: TrackMeta | null
}
const memory = new Map<string, Cached>()
const fresh = (c: Cached | undefined, now = Date.now()): c is Cached => !!c && (c.meta?.artUrl !== undefined || now - c.at < MISS_TTL_MS)

/** Forget every remembered lookup (tests). */
export const clearMetaCache = () => memory.clear()

/** Forget the remembered lookup for one song, a found cover or a miss (Re-check song). */
export async function forgetMeta(track: Track): Promise<void> {
  const k = key(track)
  memory.delete(k)
  await (async () => idbDel(k))().catch(() => {})
}

/** A cover this PC already found for a song, from the cache alone: never asks the network. */
export async function knownCover(title: string, artist: string): Promise<string | undefined> {
  const k = key({ id: '', title, artist } as Track)
  const hit = memory.get(k) ?? (await (async () => idbGet<Cached>(k))().catch(() => undefined))
  return hit?.meta?.artUrl
}

/** Player credits + looked-up credits, and the best cover available. Never throws except on abort. */
export async function enrichTrack(track: Track, signal?: AbortSignal): Promise<TrackMeta> {
  const fromPlayer = mergeArtists(splitArtists(track.artist), titleFeatures(track.title))
  const done = (m: TrackMeta | null): TrackMeta => ({
    artUrl: m?.artUrl,
    artists: mergeArtists(fromPlayer, m?.artists ?? []),
    source: m?.source ?? 'player',
  })
  if (!track.artist && !track.title) return done(null)
  const k = key(track)
  let hit = memory.get(k)
  if (!hit) {
    hit = await (async () => idbGet<Cached>(k))().catch(() => undefined) // no IndexedDB in private windows and tests
    if (hit && fresh(hit)) memory.set(k, hit)
  }
  if (fresh(hit)) return done(hit.meta)

  let found: TrackMeta | null = null
  let failed = false // a network error is not a miss: do not remember it
  const attempt = async (f: () => Promise<TrackMeta | null>) => {
    try {
      return await f()
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      failed = true
      return null
    }
  }
  found = await attempt(() => fromItunes(track, signal))
  // MusicBrainz credits features properly (iTunes often lists only the primary act); it also backs up the cover
  const mb = await attempt(() => fromMusicBrainz(track, signal))
  if (mb) found = { artUrl: found?.artUrl ?? mb.artUrl, artists: mergeArtists(found?.artists ?? [], mb.artists), source: found?.artUrl ? found.source : mb.artUrl ? 'musicbrainz' : (found?.source ?? 'musicbrainz') }
  if (!failed || found?.artUrl) {
    const entry: Cached = { at: Date.now(), meta: found }
    memory.set(k, entry)
    void (async () => idbSet(k, entry))().catch(() => {})
  }
  return done(found)
}
