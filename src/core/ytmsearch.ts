/**
 * Keyless YouTube search through YouTube Music's own web search (InnerTube), asked by the desktop shell
 * because the page itself cannot call it (CORS). Search only: ids, titles, lengths and thumbnails.
 * Playback stays in the official, visible YouTube IFrame player. Nothing here fetches or extracts audio.
 */
import type { SearchItem } from './ytsearch'
import { parseSong } from './ytsearch'

export interface Run { text: string; navigationEndpoint?: { watchEndpoint?: { videoId?: string } } }
type Thumbs = { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: { url: string; width?: number }[] } } }
export interface ListItem {
  playlistItemData?: { videoId?: string }
  flexColumns?: { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Run[] } } }[]
  thumbnail?: Thumbs
}
interface Card { title?: { runs?: Run[] }; subtitle?: { runs?: Run[] }; thumbnail?: Thumbs }
interface Section {
  musicShelfRenderer?: { contents?: { musicResponsiveListItemRenderer?: ListItem }[] }
  itemSectionRenderer?: { contents?: { musicResponsiveListItemRenderer?: ListItem }[] }
  musicCardShelfRenderer?: Card
}

/** "3:22" or "1:02:03" to ms; 0 when unreadable */
export function clockMs(s: string): number {
  if (!/^\d+(:\d{1,2}){1,2}$/.test(s.trim())) return 0
  return s.trim().split(':').reduce((a, p) => a * 60 + Number(p), 0) * 1000
}
/** "1.2B plays", "34M views", "880K" to a number, or undefined */
export function countOf(s: string): number | undefined {
  const m = s.match(/([\d.]+)\s*([KMB]?)\s*(plays|views)/i)
  if (!m) return undefined
  return Math.round(Number(m[1]) * ({ '': 1, K: 1e3, M: 1e6, B: 1e9 }[m[2].toUpperCase() as '' | 'K' | 'M' | 'B'] ?? 1))
}

export const thumbOf = (t: Thumbs | undefined, id: string) => {
  const list = t?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? []
  return (list.find((x) => (x.width ?? 0) >= 120) ?? list.at(-1))?.url ?? `https://i.ytimg.com/vi/${id}/mqdefault.jpg`
}
export const text = (runs?: Run[]) => (runs ?? []).map((r) => r.text).join('')

/**
 * One row from its title and its " • " subtitle. Two shapes: the Songs search ("Artist • Album • 4:35")
 * and the general search ("Song • Artist", "Video • Channel • 3M views", the top card adds "• 5:55").
 */
export function rowOf(videoId: string, raw: string, sub: string, extra: string, thumb: string, plain = 'song'): SearchItem | null {
  const parts = sub.split(' • ').map((p) => p.trim()).filter(Boolean)
  const kind = /^(song|video|episode)$/i.test(parts[0] ?? '') ? parts.shift()!.toLowerCase() : plain
  if (kind === 'episode') return null
  const channel = parts[0] ?? ''
  const durationMs = clockMs(parts.at(-1) ?? '')
  const views = countOf(sub) ?? countOf(extra)
  // songs are art tracks: their title and artist are already clean; videos need the title parsed
  const p = kind === 'video' ? parseSong(raw, channel) : { title: raw, artist: channel }
  return { videoId, title: p.title, artist: p.artist, rawTitle: raw, channel, thumb, durationMs, ...(views !== undefined ? { views } : {}) }
}

/** Songs and videos from one InnerTube search answer, in YouTube's order, each video once */
export function parseYtm(json: unknown, plain: 'song' | 'video' = 'song'): SearchItem[] {
  const out: SearchItem[] = []
  const seen = new Set<string>()
  const add = (it: SearchItem | null) => {
    if (!it || !/^[\w-]{11}$/.test(it.videoId) || seen.has(it.videoId) || !it.title) return
    seen.add(it.videoId)
    out.push(it)
  }
  const sections = (json as { contents?: { tabbedSearchResultsRenderer?: { tabs?: { tabRenderer?: { content?: { sectionListRenderer?: { contents?: Section[] } } } }[] } } })
    ?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents
  for (const sec of sections ?? []) {
    const card = sec.musicCardShelfRenderer
    if (card) {
      const id = card.title?.runs?.find((r) => r.navigationEndpoint?.watchEndpoint?.videoId)?.navigationEndpoint?.watchEndpoint?.videoId
      if (id) add(rowOf(id, text(card.title?.runs), text(card.subtitle?.runs), '', thumbOf(card.thumbnail, id)))
    }
    for (const row of [...(sec.musicShelfRenderer?.contents ?? []), ...(sec.itemSectionRenderer?.contents ?? [])]) {
      const r = row.musicResponsiveListItemRenderer
      const id = r?.playlistItemData?.videoId
      if (!r || !id) continue // artists, albums and playlists have no video
      const col = (i: number) => text(r.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs)
      add(rowOf(id, col(0), col(1), col(2), thumbOf(r.thumbnail, id), plain))
    }
  }
  return out
}

/** the Videos filter: unlike the general search, its rows give each video's length */
export const VIDEOS_PARAMS = 'EgWKAQIQAWoKEAkQChAFEAMQBA%3D%3D'
/** videos only, with their lengths; throws when YouTube refused */
export async function ytmVideos(query: string): Promise<SearchItem[]> {
  const json = await window.hibiq!.ytmSearch!(query, VIDEOS_PARAMS)
  if (!json) throw new Error('no answer')
  return parseYtm(json, 'video')
}

/** songs first (album audio: no video intro, so the lyrics line up), then the general search's videos, transitions and live cuts */
export function mergeYtm(songs: SearchItem[], all: SearchItem[]): SearchItem[] {
  const byId = new Map(songs.map((s) => [s.videoId, s]))
  const out = [...songs]
  for (const it of all) {
    const known = byId.get(it.videoId)
    if (known) {
      if (!known.views && it.views) known.views = it.views
      continue
    }
    out.push(it)
  }
  return out
}

/** can this window search without a key (the desktop shell is present)? */
export const keylessSearch = () => typeof window !== 'undefined' && !!window.hibiq?.ytmSearch

/** the Songs filter (art tracks with lengths) */
const SONGS_PARAMS = 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D'

/** search through the shell: the Songs search and the general search together; throws when YouTube refused both */
export async function ytmSearch(query: string): Promise<SearchItem[]> {
  const g = window.hibiq!.ytmSearch!
  const [songs, all] = await Promise.all([g(query, SONGS_PARAMS), g(query)])
  if (!songs && !all) throw new Error('no answer')
  return mergeYtm(parseYtm(songs), parseYtm(all))
}
