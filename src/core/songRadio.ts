/**
 * Related songs from YouTube Music's own radio for a song (read through the desktop shell,
 * read-only, no account; names and ids only). Since 3.12 the radio only widens the listener's own
 * taste: with a taste profile, a song is kept only when its artist is one they play or its genre
 * family is one of theirs, and a tempo DJMIZ can match ranks higher. Without a profile (a new
 * listener) it keeps to the genre of the seed song.
 */
import { within } from './util'
import { kindOf } from './automix'
import { pairFit, type Traits } from './djfit'
import { badPair } from './djMemory'
import { clockMs, countOf } from './ytmsearch'
import { parseSong, type SearchItem } from './ytsearch'
import type { Key } from './djplan'
import { closeness, familyCloseness, genreFamily, type Closeness } from './genre'

interface Run { text: string }
interface PanelVideo {
  title?: { runs?: Run[] }
  longBylineText?: { runs?: Run[] }
  lengthText?: { runs?: Run[] }
  thumbnail?: { thumbnails?: { url: string; width?: number }[] }
  navigationEndpoint?: { watchEndpoint?: { videoId?: string } }
}
type Row = { playlistPanelVideoRenderer?: PanelVideo; playlistPanelVideoWrapperRenderer?: { primaryRenderer?: { playlistPanelVideoRenderer?: PanelVideo } } }

const text = (runs?: Run[]) => (runs ?? []).map((r) => r.text).join('')

/** the songs of one radio answer, in YouTube's order */
export function parseRadio(json: unknown): SearchItem[] {
  const rows = (json as { contents?: { singleColumnMusicWatchNextResultsRenderer?: { tabbedRenderer?: { watchNextTabbedResultsRenderer?: { tabs?: { tabRenderer?: { content?: { musicQueueRenderer?: { content?: { playlistPanelRenderer?: { contents?: Row[] } } } } } }[] } } } } })
    ?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents
  const out: SearchItem[] = []
  const seen = new Set<string>()
  for (const row of rows ?? []) {
    const r = row.playlistPanelVideoRenderer ?? row.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer
    const id = r?.navigationEndpoint?.watchEndpoint?.videoId
    if (!r || !id || !/^[\w-]{11}$/.test(id) || seen.has(id)) continue
    seen.add(id)
    const raw = text(r.title?.runs)
    // "The Weeknd • 887M views • 6.4M likes", or "Post Malone & Swae Lee • 3.2B views"
    const byline = text(r.longBylineText?.runs)
    const channel = byline.split(' • ')[0]?.trim() ?? ''
    const p = parseSong(raw, channel)
    const thumbs = r.thumbnail?.thumbnails ?? []
    const views = countOf(byline)
    out.push({ videoId: id, title: p.title, artist: p.artist || channel, rawTitle: raw, channel, thumb: thumbs[0]?.url ?? `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, durationMs: clockMs(text(r.lengthText?.runs)), ...(views !== undefined ? { views } : {}) })
  }
  return out
}

export { closeness, genreFamily, type Closeness } from './genre'

/* ---------------- the pick ---------------- */

// uploads that are not the plain song (same list as the Deezer picker, plus video-only extras)
const JUNK = /workout|karaoke|instrumental|tribute|in the style of|lullaby|8d audio|ringtone|cover|parody|meme|reaction|full album|playlist|mix 20\d\d|hour|loop|nightcore|sped ?up|slowed/i

export interface RadioDeps {
  radio: (videoId: string) => Promise<SearchItem[]>
  genre: (title: string, artist: string) => Promise<string>
  bpm: (title: string, artist: string) => Promise<number>
  key?: (title: string, artist: string) => Promise<Key | null>
  energy?: (title: string, artist: string) => Promise<number | null>
}
export interface RadioPick { item: SearchItem; genre: string; bpm: number; closeness: Closeness; matched: boolean; why: string[] }

// "Da Baby" and "DaBaby" are one artist: compare letters only
const lead = (a: string) => (a.split(/,|&| x | feat/i)[0] ?? a).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '')
const names = (a: string) => a.split(/,|&| x | feat/i).map(lead).filter(Boolean)

/**
 * One song after `seed` from its radio. Order of trust: YouTube's own order, then genre (same or a
 * neighbour; a far genre is dropped while anything closer is left), then how well it follows the song
 * on now (energy, tempo, key: core/djfit), then taste (`artistWeight`). Weighted random among the best few, so the mix
 * does not loop; an artist just heard ranks lower so one artist does not take over.
 */
export async function radioPick(o: {
  seed: SearchItem
  /** songs heard this session or just now: never again */
  heard: (s: { title: string; artist: string; videoId?: string }) => boolean
  /** the last few artists, newest first */
  recentArtists?: string[]
  seedBpm: number
  deps: RadioDeps
  artistWeight?: (artist: string) => number
  /** the listener's taste: when given, only songs by their artists or in their genre families pass */
  taste?: TasteGate
  rnd?: () => number
  look?: number
}): Promise<RadioPick | null> {
  const rnd = o.rnd ?? Math.random
  const list = await within(9000, o.deps.radio(o.seed.videoId), [] as SearchItem[])
  const fresh = list.filter((s) => s.videoId !== o.seed.videoId && !o.heard(s) && s.durationMs > 90_000 && s.durationMs < 9 * 60_000 && kindOf(s.rawTitle) === 'original' && !JUNK.test(s.rawTitle) && !JUNK.test(s.channel))
  const top = fresh.slice(0, o.look ?? 12)
  if (!top.length) return null
  const [seedGenre, ...gs] = await Promise.all([within(4000, o.deps.genre(o.seed.title, o.seed.artist), ''), ...top.map((s) => within(4000, o.deps.genre(s.title, s.artist), ''))])
  const rated = top.map((item, i) => ({ item, i, genre: gs[i], close: o.taste ? tasteCloseness(o.taste, item.artist, gs[i]) : closeness(seedGenre, gs[i]) }))
  // the genre gate: drop far genres, and unknown ones too while songs of a known close genre are left;
  // with a taste profile nothing outside it passes at all
  const same = rated.filter((r) => r.close === 'same')
  const close = o.taste && same.length ? same : rated.filter((r) => r.close === 'same' || r.close === 'near')
  const pool = close.length || o.taste ? close : rated.filter((r) => r.close !== 'far')
  if (!pool.length) return null
  const bpms = await Promise.all(pool.map((r) => within(5000, o.deps.bpm(r.item.title, r.item.artist), 0)))
  const near = (s: { title: string; artist: string }, bpm: number, genre: string) => traitsOf(s, bpm, genre, o.deps)
  const [from, ...to] = await Promise.all([near(o.seed, o.seedBpm, seedGenre), ...pool.map((r, k) => near(r.item, bpms[k], r.genre))])
  const recent = (o.recentArtists ?? []).map((a) => names(a).join('|'))
  const scored = pool.map((r, k) => {
    const b = bpms[k]
    const fit = pairFit(from, to[k])
    const genre = r.close === 'same' ? 1 : r.close === 'near' ? 0.7 : 0.4
    // an artist heard in the last two songs (credited anywhere) rarely comes straight back
    const again = names(r.item.artist).some((n) => recent.slice(0, 2).some((a) => a.includes(n))) ? 0.1 : 1
    return { ...r, b, matched: fit.matched, why: fit.why, rank: 1000 * Math.pow(0.9, r.i) * fit.score ** 2 * (badPair(o.seed, r.item) ? 0.2 : 1) * genre * again * (o.artistWeight?.(r.item.artist) ?? 1) }
  })
  scored.sort((a, b) => b.rank - a.rank)
  const best = scored.slice(0, 4)
  let x = rnd() * best.reduce((a, s) => a + s.rank, 0)
  const pick = best.find((s) => (x -= s.rank) <= 0) ?? best[best.length - 1]
  return { item: pick.item, genre: pick.genre, bpm: pick.b, closeness: pick.close, matched: pick.matched, why: pick.why }
}

/** everything known about a song that matters for what follows it */
export async function traitsOf(s: { title: string; artist: string }, bpm: number, genre: string, d: Pick<RadioDeps, 'key' | 'energy'>): Promise<Traits> {
  const [key, energy] = await Promise.all([within(3000, d.key?.(s.title, s.artist) ?? Promise.resolve(null), null), within(3000, d.energy?.(s.title, s.artist) ?? Promise.resolve(null), null)])
  return { bpm, genre, key, energy }
}

/** what the listener's taste lets through: artists they play, and their genre families */
export interface TasteGate {
  artist: (artist: string) => boolean
  families: Set<string>
}
/** how close a song is to the listener's taste: one of their artists counts as the same */
function tasteCloseness(t: TasteGate, artist: string, genre: string): Closeness {
  if (t.artist(artist)) return 'same'
  const f = genreFamily(genre)
  let best: Closeness = 'unknown'
  for (const x of t.families) {
    const c = familyCloseness(x, f)
    if (c === 'same') return c
    if (c === 'near') best = 'near'
    else if (c === 'far' && best === 'unknown') best = 'far'
  }
  return best
}

/** the radio through the desktop shell (or a test's stand-in); remembered per song for this session */
const radios = new Map<string, Promise<SearchItem[]>>()
export function shellRadio(videoId: string): Promise<SearchItem[]> {
  const ask = window.__hibiqRadio ?? window.hibiq?.ytmRadio
  if (!ask) return Promise.resolve([])
  let job = radios.get(videoId)
  if (!job) {
    job = ask(videoId).then(parseRadio, () => [])
    job.then((l) => !l.length && radios.delete(videoId))
    radios.set(videoId, job)
  }
  return job
}
export const hasRadio = () => typeof window !== 'undefined' && !!(window.__hibiqRadio ?? window.hibiq?.ytmRadio)

declare global {
  interface Window {
    /** tests: a stand-in for the shell's radio call (same answer shape) */
    __hibiqRadio?: (videoId: string) => Promise<unknown>
  }
}
