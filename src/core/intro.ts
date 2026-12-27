/**
 * Music videos often run longer than the album track: a spoken intro, a skit, a cold open. LRCLIB's
 * timings follow the album track, so on such a video every line would show early. This module finds
 * the album length (iTunes, keyless, remembered), matches the lyrics to that length, and works out
 * how far to shift them: the chapter where the song starts when the video has chapters, otherwise
 * all the extra time when the upload is a music video (a line is then never early; Undo resets it).
 */
import { readJson } from './util'
import type { Track } from './lyrics/types'
import { introShift, uploadKind, type SearchItem } from './ytsearch'

export type IntroInfo = Pick<SearchItem, 'videoId' | 'title' | 'rawTitle' | 'channel' | 'durationMs'> & Partial<Pick<SearchItem, 'chapters' | 'trackMs' | 'kind'>>

let source: (videoId: string) => IntroInfo | null = () => null
/** the in-app player tells us what it knows about the video (chapters, kind, album length) */
export const setIntroSource = (f: (videoId: string) => IntroInfo | null) => (source = f)
/** what the in-app player knows about a video (its own title included), or null */
export const videoInfo = (videoId: string) => source(videoId)

const LEN_KEY = 'hibiq.album-ms'
const n = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const lens = () => readJson<Record<string, number>>(LEN_KEY, {})

const GENRE_KEY = 'hibiq.genre'
const genres = () => readJson<Record<string, string>>(GENRE_KEY, {})
function remember(key: string, k: string, v: unknown, all: Record<string, unknown>) {
  all[k] = v
  const keys = Object.keys(all)
  if (keys.length > 3000) delete all[keys[0]]
  try {
    localStorage.setItem(key, JSON.stringify(all))
  } catch {
    /* full: looked up again next time */
  }
}

/** one iTunes song search (keyless): the album track's length and its genre; both remembered */
async function itunesSong(title: string, artist: string, signal?: AbortSignal, f: typeof fetch = (...a) => fetch(...a)): Promise<{ ms: number; genre: string } | null> {
  const k = `${n(artist)}|${n(title)}`
  try {
    const r = await f(`https://itunes.apple.com/search?${new URLSearchParams({ term: `${artist} ${title}`, entity: 'song', limit: '8' })}`, { signal })
    // a refusal (iTunes allows only so many searches a minute) is not an answer: ask again next time
    if (!r.ok) return null
    const j = (await r.json()) as { results?: { trackName?: string; artistName?: string; trackTimeMillis?: number; primaryGenreName?: string }[] }
    const want = n(title)
    const lead = n(artist).split(' ')[0] ?? ''
    const hit = (j.results ?? []).find((x) => x.trackTimeMillis && n(x.trackName ?? '') === want && n(x.artistName ?? '').includes(lead))
    const out = { ms: hit?.trackTimeMillis ?? 0, genre: hit?.primaryGenreName ?? '' }
    remember(LEN_KEY, k, out.ms, lens())
    remember(GENRE_KEY, k, out.genre, genres())
    return out
  } catch {
    return null
  }
}

/** the album track's length in ms (0 when not found), from iTunes' keyless search; remembered */
export async function albumLength(title: string, artist: string, signal?: AbortSignal, f: typeof fetch = (...a) => fetch(...a)): Promise<number> {
  const known = lens()[`${n(artist)}|${n(title)}`]
  if (known !== undefined) return known
  const r = await itunesSong(title, artist, signal, f)
  if (!r && !signal?.aborted) remember(LEN_KEY, `${n(artist)}|${n(title)}`, 0, lens())
  return r?.ms ?? 0
}

/** iTunes' genre for a song ("Hip-Hop/Rap", "Pop"), '' when unknown; remembered, shared with the length lookup */
export async function genreOf(title: string, artist: string, f: typeof fetch = (...a) => fetch(...a)): Promise<string> {
  const known = genres()[`${n(artist)}|${n(title)}`]
  if (known !== undefined) return known
  return (await itunesSong(title, artist, undefined, f))?.genre ?? ''
}

export interface YouTubePrep {
  /** the track to look lyrics up with: the album length when we know it */
  lyricTrack: Track
  /** the shift to suggest, or null */
  shift: { ms: number; sure: boolean } | null
}

/** for a `yt:` track: the album length to match lyrics with, and the intro shift if the video runs long */
export async function prepareYouTube(track: Track, signal?: AbortSignal): Promise<YouTubePrep> {
  const videoId = track.id.slice(3)
  const info = source(videoId)
  const album = info?.trackMs || (await albumLength(track.title, track.artist, signal))
  const video = track.durationMs || info?.durationMs || 0
  if (!album || !video || Math.abs(video - album) > 150_000) return { lyricTrack: track, shift: null }
  const item: SearchItem = {
    videoId,
    title: info?.title ?? track.title,
    artist: track.artist,
    rawTitle: info?.rawTitle ?? track.title,
    channel: info?.channel ?? '',
    thumb: '',
    durationMs: video,
    ...(info?.chapters ? { chapters: info.chapters } : {}),
  }
  item.kind = info?.kind ?? uploadKind(item)
  return { lyricTrack: { ...track, durationMs: album }, shift: introShift(item, album) }
}
