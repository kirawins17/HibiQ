/**
 * Instant song search with no key: Deezer's public catalog (JSONP), from the first letter typed.
 * It costs no YouTube quota; a song is looked up on YouTube only once it is picked. Results are
 * cached in memory and, for the last 200 queries, on this PC for a week. Taste ranks above
 * popularity: artists the owner plays and likes rise, artists they skip sink.
 */
import { readJson } from './util'
import { defaultSources, jsonp, kindOf, type Seed } from './automix'
import { artistKey, artistWeights, likedKeys, recentKeys, seeds, songKey, useTaste } from './taste'

export interface CatalogItem {
  id: string
  title: string
  artist: string
  album: string
  durationMs: number
  cover: string
  rank: number
}
interface DzHit { id: number; title: string; duration: number; rank: number; artist: { name: string }; album: { title: string; cover_medium?: string; cover_small?: string } }

const KEY = 'hibiq.catalog-cache'
const TTL = 7 * 24 * 3600_000
const mem = new Map<string, Promise<CatalogItem[]>>()
const norm = (q: string) => q.trim().toLowerCase().replace(/\s+/g, ' ')
const disk = () => readJson<Record<string, { t: number; items: CatalogItem[] }>>(KEY, {})
const toItem = (d: DzHit): CatalogItem => ({ id: `dz${d.id}`, title: d.title, artist: d.artist.name, album: d.album?.title ?? '', durationMs: d.duration * 1000, cover: d.album?.cover_medium ?? d.album?.cover_small ?? '', rank: d.rank })

/** raw catalog hits, cached */
export function catalogSearch(q: string, fetcher: (url: string) => Promise<{ data?: DzHit[] }> = (u) => jsonp(u, 4000)): Promise<CatalogItem[]> {
  const k = norm(q)
  if (!k) return Promise.resolve([])
  const m = mem.get(k)
  if (m) return m
  const d = disk()[k]
  if (d?.items.length && Date.now() - d.t < TTL) {
    const p = Promise.resolve(d.items)
    mem.set(k, p)
    return p
  }
  const p = fetcher(`https://api.deezer.com/search?q=${encodeURIComponent(k)}&limit=15`)
    .then((r) => {
      if (!Array.isArray(r.data)) throw new Error('the catalog refused') // too many searches: not the same as no songs
      return r.data.filter((x) => x?.title && x.artist?.name).map(toItem)
    })
    .then((items) => {
      if (!items.length) return items // never kept on disk
      const all = disk()
      all[k] = { t: Date.now(), items }
      for (const x of Object.keys(all).sort((a, b) => all[b].t - all[a].t).slice(200)) delete all[x]
      try {
        localStorage.setItem(KEY, JSON.stringify(all))
      } catch {
        /* full */
      }
      return items
    })
    .catch(() => {
      mem.delete(k)
      return [] as CatalogItem[]
    })
  mem.set(k, p)
  return p
}

/**
 * Taste before popularity: the catalog's own order is its relevance and popularity; a liked song
 * or an artist the owner plays moves up, a skipped artist moves down, remixes and karaoke sink.
 */
export function rankByTaste(items: CatalogItem[], events = useTaste.getState().events): CatalogItem[] {
  const w = artistWeights(events)
  const liked = likedKeys(events)
  return items
    .map((it, i) => {
      const pop = 1 / (1 + i * 0.25)
      const a = w.get(artistKey(it.artist)) ?? 0
      const taste = Math.exp(Math.max(-1.6, Math.min(1.6, a * 0.35))) * (liked.has(songKey(it.title, artistKey(it.artist))) ? 2 : 1)
      const orig = kindOf(it.title) === 'original' ? 1 : 0.6
      return { it, s: pop * taste * orig }
    })
    .sort((a, b) => b.s - a.s)
    .map((x) => x.it)
}

export interface Rec extends CatalogItem { because: string }
/**
 * The empty search sheet: songs near what the owner likes, "Because you liked X". Related artists
 * come from Deezer (keyless); nothing played in the last 3 hours, nothing already liked.
 */
export async function recommendations(n = 6, related: (artist: string) => Promise<{ title: string; artist: string; durationMs: number; rank: number; id?: number; cover?: string }[]> = (a) => defaultSources().related(a)): Promise<Rec[]> {
  const from: Seed[] = seeds(3)
  if (!from.length) return []
  const recent = recentKeys()
  const liked = likedKeys()
  const out: Rec[] = []
  const seen = new Set<string>()
  const per = Math.ceil(n / from.length)
  const lists = await Promise.all(from.map((s) => related(s.artist).catch(() => [])))
  lists.forEach((list, i) => {
    let took = 0
    for (const c of [...list].sort((a, b) => b.rank - a.rank)) {
      const k = songKey(c.title, artistKey(c.artist))
      if (took >= per || seen.has(k) || recent.has(k) || liked.has(k) || kindOf(c.title) !== 'original') continue
      seen.add(k)
      took++
      out.push({ id: c.id ? `dz${c.id}` : k, title: c.title, artist: c.artist, album: '', durationMs: c.durationMs, cover: c.cover ?? '', rank: c.rank, because: from[i].title })
    }
  })
  return out.slice(0, n)
}
