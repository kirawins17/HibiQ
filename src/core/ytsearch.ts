/** YouTube Data API v3 search for the in-app player, plus clean song/artist parsing of video titles. */
import { normBracketed, readJson } from './util'
import { cleanChannel, parseVideoTitle } from './lyrics/videoTitle'
import { COST, canSpend, spend, type Feature } from './quota'
import { keylessSearch, ytmSearch } from './ytmsearch'

export const YT_KEY_STORAGE = 'hibiq.youtube-key' // shared with Automix; the user's own key, local only
export const MIN_QUERY = 3

export interface SearchItem {
  videoId: string
  title: string // song title, cleaned
  artist: string // cleaned
  rawTitle: string
  channel: string
  channelId?: string
  thumb: string
  durationMs: number
  /** added by the endless mix after the queue ran out ("Up next (mix)") */
  mix?: boolean
  /** why the mix picked it, in a few words */
  why?: string
  /** a transition or mashup slotted between two mix songs (auto transitions) */
  transition?: boolean
  /** view count, when YouTube reported it */
  views?: number
  /** chapter marks from the description ("0:00 Intro", "0:42 Song"), first dozen */
  chapters?: Chapter[]
  /** the album track's length when known (catalog pick or a lookup): lyrics are timed to this */
  trackMs?: number
  /** why this upload was picked, for the queue and the tests */
  kind?: Upload
  /** the playlist or album it was added with, and its place there */
  list?: string
  nth?: number
  /** this queue entry's own id (the same video can be queued twice) */
  qid?: string
}
export interface Chapter { t: number; label: string }

export type SearchErrorKind = 'no-key' | 'quota' | 'bad-key' | 'network' | 'http'
export class SearchError extends Error {
  kind: SearchErrorKind
  constructor(kind: SearchErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

const MESSAGES: Record<SearchErrorKind, string> = {
  'no-key': 'Add your YouTube API key to search.',
  quota: "YouTube's free daily search quota is used up. It resets at midnight Pacific time; songs already in your queue still play.",
  'bad-key': 'YouTube rejected that API key. Check it in Google Cloud and that YouTube Data API v3 is enabled.',
  network: 'Could not reach YouTube. Check your connection.',
  http: 'YouTube search failed. Try again in a moment.',
}

/** "PT3M45S" / "PT1H2M" -> ms (0 for live streams, "P0D") */
export function parseDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? '')
  if (!m) return 0
  const [d, h, mi, s] = [1, 2, 3, 4].map((i) => Number(m[i] ?? 0))
  return (((d * 24 + h) * 60 + mi) * 60 + s) * 1000
}

const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

/** Pull "feat. X" / "ft. X" out of a title: the lyric lookup matches better on the lead artist alone. */
export function splitFeat(title: string): { title: string; feat: string } {
  const m = /\s*[([]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]|\s+(?:feat\.?|ft\.?|featuring)\s+(.+)$/i.exec(title)
  if (!m) return { title: title.trim(), feat: '' }
  return { title: title.replace(m[0], '').trim(), feat: (m[1] ?? m[2]).trim() }
}

/** Video title + channel -> the song and artist HibiQ's lyric lookup understands. */
export function parseSong(rawTitle: string, channel: string): { title: string; artist: string } {
  const p = parseVideoTitle(decode(rawTitle), decode(channel))
  const { title, feat } = splitFeat(p.title)
  const lead = splitFeat(p.artist)
  const artist = [lead.title || cleanChannel(channel), feat || lead.feat].filter(Boolean).join(', ')
  return { title: title || p.title, artist }
}


interface SearchResponse { items?: { id?: { videoId?: string }; snippet: { title: string; channelTitle: string; channelId?: string; thumbnails?: Record<string, { url: string }> } }[]; error?: { code: number; errors?: { reason?: string }[] } }
interface VideosResponse { items?: { id: string; contentDetails: { duration: string }; snippet?: { description?: string }; statistics?: { viewCount?: string } }[] }

export async function call<T>(f: typeof fetch, url: string): Promise<T> {
  let r: Response
  try {
    r = await f(url)
  } catch {
    throw new SearchError('network', MESSAGES.network)
  }
  if (!r.ok) {
    const body = (await r.json().catch(() => ({}))) as SearchResponse
    const reason = body.error?.errors?.[0]?.reason ?? ''
    if (/quota|rateLimit|dailyLimit/i.test(reason)) throw new SearchError('quota', MESSAGES.quota)
    if (r.status === 400 || r.status === 401 || /keyInvalid|accessNotConfigured|ipRefererBlocked|forbidden/i.test(reason) || r.status === 403) throw new SearchError('bad-key', MESSAGES['bad-key'])
    throw new SearchError('http', MESSAGES.http)
  }
  return (await r.json()) as T
}

/* ---------------- chapters and kinds of upload ---------------- */

/** "0:00 Intro / 1:02 Song" lines in a description -> chapter marks (ms), only when they start at 0:00 */
export function parseChapters(desc: string): Chapter[] {
  const out: Chapter[] = []
  for (const line of (desc ?? '').split(/\n/)) {
    const m = /^\s*(?:[-*•]\s*)?\(?((?:\d{1,2}:)?\d{1,2}:\d{2})\)?\s*[-–:|]?\s*(.{1,80})$/.exec(line)
    if (!m) continue
    const parts = m[1].split(':').map(Number)
    const t = parts.reduce((a, b) => a * 60 + b, 0) * 1000
    out.push({ t, label: m[2].trim() })
  }
  if (out.length < 2 || out[0].t !== 0) return []
  return out.slice(0, 12)
}

export type Upload = 'topic' | 'audio' | 'lyric' | 'video' | 'live' | 'cover' | 'other'
/** what an upload is, from its title and channel */
export function uploadKind(it: Pick<SearchItem, 'rawTitle' | 'channel'>): Upload {
  const t = it.rawTitle.toLowerCase()
  if (/\b(live|concert|session|acoustic)\b/.test(t) && !/live (?:it|your|my|a)\b/.test(t)) return 'live'
  if (/\b(cover|karaoke|instrumental|8d|nightcore|sped up|slowed|remix|reverb)\b/.test(t)) return 'cover'
  if (/ - topic$/i.test(it.channel)) return 'topic'
  if (/official (?:hd )?audio|\(audio\)|\[audio\]|audio only/.test(t)) return 'audio'
  if (/lyric|visuali[sz]er/.test(t)) return 'lyric'
  if (/official (?:music )?video|music video|\bm\/?v\b|official clip|short film/.test(t)) return 'video'
  return 'other'
}

const KIND_SCORE: Record<Upload, number> = { topic: 6, audio: 5, lyric: 3, other: 1, video: 0, live: -16, cover: -18 }
const norm = normBracketed

/**
 * The upload whose timeline matches the album track, so LRCLIB's timings fit: an "Artist - Topic"
 * or official audio upload within 2 s of the album length wins; a music video (intros, skits) only
 * when nothing else fits. Live, cover and edit uploads lose unless they are all there is.
 */
export function pickVersion(items: SearchItem[], want: { title: string; artist: string; durationMs?: number }): SearchItem | null {
  const wt = norm(want.title)
  const wa = norm(want.artist).split(' ')[0] ?? ''
  let best: { it: SearchItem; s: number } | null = null
  for (const it of items) {
    if (!it.durationMs || it.durationMs > 15 * 60_000) continue
    const title = norm(`${it.title} ${it.rawTitle}`)
    if (wt && !title.includes(wt)) continue
    const kind = uploadKind(it)
    let s = KIND_SCORE[kind]
    if (wa && norm(`${it.artist} ${it.channel}`).includes(wa)) s += 2
    if (want.durationMs) {
      const d = Math.abs(it.durationMs - want.durationMs)
      s += d <= 2000 ? 8 : d <= 5000 ? 3 : -Math.min(8, d / 15000)
    }
    if (!best || s > best.s) best = { it: { ...it, kind }, s }
  }
  return best?.it ?? null
}

/**
 * How far to shift the lyrics on a video that runs longer than the album track. With chapters,
 * the mark where the song starts; on a music video without them, all the extra counts as intro (so
 * a line is never shown early; Undo puts it back). `sure` is false for that guess.
 */
export function introShift(it: SearchItem, albumMs: number): { ms: number; sure: boolean } | null {
  if (!albumMs || !it.durationMs) return null
  const extra = it.durationMs - albumMs
  if (extra <= 2000) return null
  const song = norm(it.title)
  const ch = it.chapters ?? []
  const named = ch.find((c) => c.t > 0 && song && norm(c.label).includes(song))
  const afterIntro = ch.length >= 2 && /intro|skit|prologue|opening|cold open/i.test(ch[0].label) ? ch[1] : undefined
  const mark = named ?? afterIntro
  if (mark && mark.t <= extra + 3000) return { ms: mark.t, sure: true }
  const kind = it.kind ?? uploadKind(it)
  if (kind === 'video' && extra <= 120_000) return { ms: extra, sure: false }
  return null
}

/* ---------------- search, cached on this PC ---------------- */

const CACHE_KEY = 'hibiq.yt-search-cache'
const TTL = 14 * 24 * 3600_000
const MAX_ENTRIES = 300
type Cache = Record<string, { at: number; items: SearchItem[] }>
let mem: Cache | null = null
function cache(): Cache {
  return (mem ??= readJson<Cache>(CACHE_KEY, {}))
}
function save(ck: string, items: SearchItem[]) {
  const c = cache()
  c[ck] = { at: Date.now(), items }
  const keys = Object.keys(c)
  if (keys.length > MAX_ENTRIES) keys.sort((a, b) => c[a].at - c[b].at).slice(0, keys.length - MAX_ENTRIES).forEach((k) => delete c[k])
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(c))
  } catch {
    /* storage full: the memory copy still serves this session */
  }
}
export const clearSearchCache = () => {
  mem = {}
  localStorage.removeItem(CACHE_KEY)
}

/**
 * search.list (100 quota units) then videos.list (1 unit) for durations, view counts and chapters.
 * Cached per normalised query for two weeks on this PC. `feature` says who spends the quota; the
 * background features stop at their share of the day (quota.ts).
 */
export async function searchSongs(key: string, query: string, f: typeof fetch = (...a) => fetch(...a), feature: Feature = 'search'): Promise<SearchItem[]> {
  const q = query.trim().replace(/\s+/g, ' ')
  if (!key && !keylessSearch()) throw new SearchError('no-key', MESSAGES['no-key'])
  if (q.length < MIN_QUERY) return []
  const ck = q.toLowerCase()
  const hit = cache()[ck]
  if (hit && Date.now() - hit.at < TTL) return hit.items
  if (!key) {
    // no key: YouTube Music's own search through the desktop shell (no quota)
    const items = await ytmSearch(q).catch(() => {
      throw new SearchError('network', 'YouTube search is busy. Try again in a moment.')
    })
    save(ck, items)
    return items
  }
  if (!canSpend(feature, COST.search + COST.videos)) throw new SearchError('quota', 'Saving the rest of today’s YouTube quota for your own searches.')
  const k = encodeURIComponent(key)
  spend(feature, COST.search)
  const s = await call<SearchResponse>(f, `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&videoEmbeddable=true&maxResults=15&q=${encodeURIComponent(q)}&key=${k}`)
  const hits = (s.items ?? []).filter((i) => i.id?.videoId)
  const info = new Map<string, { ms: number; views?: number; chapters?: Chapter[] }>()
  if (hits.length) {
    spend(feature, COST.videos)
    const v = await call<VideosResponse>(f, `https://www.googleapis.com/youtube/v3/videos?part=contentDetails,snippet,statistics&id=${hits.map((i) => i.id!.videoId).join(',')}&key=${k}`)
    for (const i of v.items ?? []) {
      const chapters = parseChapters(i.snippet?.description ?? '')
      const views = Number(i.statistics?.viewCount)
      info.set(i.id, { ms: parseDuration(i.contentDetails.duration), ...(Number.isFinite(views) ? { views } : {}), ...(chapters.length ? { chapters } : {}) })
    }
  }
  const items = hits.map((i): SearchItem => {
    const sn = i.snippet
    const p = parseSong(sn.title, sn.channelTitle)
    const th = sn.thumbnails
    const x = info.get(i.id!.videoId!)
    return { videoId: i.id!.videoId!, title: p.title, artist: p.artist, rawTitle: decode(sn.title), channel: decode(sn.channelTitle), ...(sn.channelId ? { channelId: sn.channelId } : {}), thumb: (th?.medium ?? th?.default ?? th?.high)?.url ?? '', durationMs: x?.ms ?? 0, ...(x?.views !== undefined ? { views: x.views } : {}), ...(x?.chapters ? { chapters: x.chapters } : {}) }
  })
  save(ck, items)
  return items
}

/* ---------------- a song to a video, remembered ---------------- */

const RESOLVE_KEY = 'hibiq.yt-resolved'
const songKey = (title: string, artist: string) => `${norm(artist).split(' ').slice(0, 3).join(' ')}|${norm(title)}`
const resolvedMap = () => readJson<Record<string, SearchItem>>(RESOLVE_KEY, {})
function rememberResolved(title: string, artist: string, it: SearchItem) {
  const m = resolvedMap()
  m[songKey(title, artist)] = it
  const keys = Object.keys(m)
  if (keys.length > 2000) delete m[keys[0]]
  try {
    localStorage.setItem(RESOLVE_KEY, JSON.stringify(m))
  } catch {
    /* storage is full: it is looked up again next time */
  }
}
const knownResolved = (title: string, artist: string): SearchItem | null => resolvedMap()[songKey(title, artist)] ?? null

/**
 * The best YouTube upload for a song from a catalog (title, artist, album length). Remembered on this
 * PC forever, so a song costs quota once; picked with `pickVersion`.
 */
export async function resolveSong(key: string, want: { title: string; artist: string; durationMs?: number; art?: string }, feature: Feature = 'resolve', f?: typeof fetch): Promise<SearchItem | null> {
  const known = knownResolved(want.title, want.artist)
  if (known) return known
  const items = await searchSongs(key, `${want.artist} ${want.title}`, f, feature)
  const best = pickVersion(items, want)
  if (!best) return null
  const it: SearchItem = { ...best, title: want.title, artist: want.artist, ...(want.durationMs ? { trackMs: want.durationMs } : {}), ...(want.art ? { thumb: want.art } : {}) }
  rememberResolved(want.title, want.artist, it)
  return it
}
