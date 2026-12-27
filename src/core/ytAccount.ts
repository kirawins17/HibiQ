/**
 * Optional: the owner's YouTube likes as taste. Works only after the owner pastes their own
 * Google OAuth "Desktop app" client ID (HibiQ ships none and never creates one) and links their
 * account (read-only scope). Tokens stay in this PC's local storage. Without it, the mix learns
 * from local plays, skips, likes and searches alone.
 */
import { readJson } from './util'
import { record, likedKeys, songKey, primaryArtist, useTaste } from './taste'
import { canSpend, spend } from './quota'
import { save as saveItem } from '@/state/save'

export const OAUTH_KEY = 'hibiq.yt-oauth'
interface Saved { clientId: string; clientSecret?: string; refresh?: string; access?: string; exp?: number; synced?: number; found?: Found }
/** what the last sync read: liked songs, playlists, and songs in those playlists */
interface Found { likes: number; playlists: number; songs: number }
const load = () => readJson<Saved | null>(OAUTH_KEY, null)
const save = (s: Saved | null) => (s ? saveItem(OAUTH_KEY, JSON.stringify(s)) : localStorage.removeItem(OAUTH_KEY))

export const ytAccount = () => {
  const s = load()
  return { clientId: s?.clientId ?? '', linked: !!s?.refresh, synced: s?.synced ?? 0, found: s?.found ?? null }
}
export const setClientId = (clientId: string, clientSecret = '') => save(clientId ? { ...(load() ?? {}), clientId: clientId.trim(), clientSecret: clientSecret.trim() || undefined } : null)
export const unlink = () => {
  const s = load()
  if (s) save({ clientId: s.clientId, clientSecret: s.clientSecret })
}

/** opens Google's consent page; true once linked */
export async function link(): Promise<string | null> {
  const s = load()
  if (!s?.clientId) return 'Add your client ID first.'
  const r = await window.hibiq?.ytLink?.({ clientId: s.clientId, clientSecret: s.clientSecret })
  if (!r) return 'Linking works in the desktop app.'
  if (!r.access_token) return r.error === 'cancelled' || r.error === 'access_denied' ? 'Linking was cancelled.' : 'YouTube did not link. Check the client ID.'
  save({ ...s, access: r.access_token, refresh: r.refresh_token ?? s.refresh, exp: Date.now() + (r.expires_in ?? 3600) * 1000 })
  return null
}

async function token(): Promise<string | null> {
  const s = load()
  if (!s?.refresh) return null
  if (s.access && (s.exp ?? 0) > Date.now() + 60_000) return s.access
  const r = await window.hibiq?.ytRefresh?.({ clientId: s.clientId, clientSecret: s.clientSecret, refreshToken: s.refresh })
  if (!r?.access_token) return null
  save({ ...s, access: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 })
  return r.access_token
}

/** "Artist - Title (Official Video)" on a channel: the song and its artist */
function songFromVideo(title: string, channel: string): { title: string; artist: string } {
  const clean = (x: string) => x.replace(/\s*[([][^)\]]*(official|video|audio|lyric|visualizer|mv|hd|4k)[^)\]]*[)\]]/gi, '').trim()
  const ch = channel.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim()
  const m = title.match(/^(.+?)\s+[-–]\s+(.+)$/)
  return m ? { artist: clean(m[1]), title: clean(m[2]) } : { artist: ch, title: clean(title) }
}

const PAGES = 4 // liked videos: up to 200
const LISTS = 5 // playlists read, newest first, 50 songs each
type Item = { snippet: { title: string; channelTitle: string; videoOwnerChannelTitle?: string; publishedAt?: string } }

/**
 * Once a day, read-only: up to 200 liked videos and the songs in the owner's newest playlists (which
 * say more about taste today than old likes). Likes are logged as likes; playlist songs as songs the
 * owner chose, dated when they were added, so recent additions count more. About 10 quota units.
 * YouTube's API has no watch history and no YouTube Music recommendations: this is all it can share.
 */
export async function syncLikes(f: typeof fetch = fetch): Promise<number> {
  const s = load()
  if (!s?.refresh || Date.now() - (s.synced ?? 0) < 24 * 3600_000 || !canSpend('mix', 2 + PAGES + LISTS)) return 0
  const t = await token()
  if (!t) return 0
  const get = async <T,>(url: string): Promise<T | null> => {
    spend('mix', 1)
    const r = await f(url, { headers: { authorization: `Bearer ${t}` } }).catch(() => null)
    return r?.ok ? ((await r.json()) as T) : null
  }
  const API = 'https://www.googleapis.com/youtube/v3'
  const likes: Item[] = []
  let page = ''
  for (let i = 0; i < PAGES; i++) {
    const j = await get<{ items?: Item[]; nextPageToken?: string }>(`${API}/videos?part=snippet&myRating=like&maxResults=50&videoCategoryId=10${page ? `&pageToken=${page}` : ''}`)
    if (!j) {
      if (i === 0) return 0 // nothing read: try again next time
      break
    }
    likes.push(...(j.items ?? []))
    if (!j.nextPageToken) break
    page = j.nextPageToken
  }
  const n = logLikes(likes)
  const lists = (await get<{ items?: { id: string }[] }>(`${API}/playlists?part=id&mine=true&maxResults=${LISTS}`))?.items ?? []
  let songs = 0
  for (const pl of lists.slice(0, LISTS)) {
    const j = await get<{ items?: Item[] }>(`${API}/playlistItems?part=snippet&maxResults=50&playlistId=${encodeURIComponent(pl.id)}`)
    songs += logPicks(j?.items ?? [])
  }
  save({ ...(load() ?? s), synced: Date.now(), found: { likes: likes.length, playlists: lists.length, songs } })
  return n + songs
}

/** songs from the owner's playlists, as songs they chose, dated when added; each song once */
function logPicks(items: Item[], now = Date.now()): number {
  const have = new Set(useTaste.getState().events.filter((e) => e.kind === 'search' || e.kind === 'like').map((e) => songKey(e.title, e.artist)))
  let n = 0
  for (const it of items) {
    const song = songFromVideo(it.snippet.title, it.snippet.videoOwnerChannelTitle ?? it.snippet.channelTitle)
    const k = songKey(song.title, primaryArtist(song.artist))
    if (!song.title || have.has(k) || /^(private|deleted) video$/i.test(it.snippet.title)) continue
    have.add(k)
    const at = Date.parse(it.snippet.publishedAt ?? '')
    record('search', { title: song.title, artist: primaryArtist(song.artist) }, Number.isFinite(at) && at < now ? at : now - 86_400_000)
    n++
  }
  return n
}

/**
 * Log liked videos as likes. YouTube lists the newest like first; each gets a time one ms older than
 * the one before it, so the newest stays the newest (logging them one by one at "now" gave the
 * oldest of the batch the latest times, and the mix's favourites were the oldest ten).
 */
export function logLikes(items: { snippet: { title: string; channelTitle: string } }[], now = Date.now()): number {
  const have = likedKeys()
  let n = 0
  items.forEach((it, i) => {
    const song = songFromVideo(it.snippet.title, it.snippet.channelTitle)
    if (have.has(songKey(song.title, primaryArtist(song.artist)))) return
    record('like', { title: song.title, artist: primaryArtist(song.artist) }, now - i)
    n++
  })
  return n
}
