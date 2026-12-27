import { markSearched } from '@/core/taste'
import { YT_KEY_STORAGE, resolveSong } from '@/core/ytsearch'
import { keylessSearch } from '@/core/ytmsearch'
import type { Rec } from '@/state/records'
import type { SearchItem } from '@/core/ytsearch'
import { noYouTube } from '@/core/noYouTube'
import { playNext, playNow } from './player'

/** the record as a playable song, or in plain words why there is none */
async function find(r: Rec): Promise<SearchItem | string> {
  const song = { title: r.title, artist: r.artist }
  if (r.video) return { ...song, videoId: r.video, rawTitle: r.title, channel: r.artist, thumb: r.art, durationMs: r.durationMs ?? 0 }
  const key = localStorage.getItem(YT_KEY_STORAGE) ?? ''
  if (!key && !keylessSearch()) return `${r.title} was played in another app. Open Search once to set up YouTube, then it can play here.`
  try {
    const v = await resolveSong(key, { ...song, durationMs: r.durationMs ?? 0 }, 'search')
    if (!v) return `${r.title} is not on YouTube as a playable video.`
    markSearched(`yt:${v.videoId}`)
    return { ...v, ...song, thumb: v.thumb || r.art }
  } catch (e) {
    return e instanceof Error ? e.message : 'The YouTube lookup failed.'
  }
}

/**
 * Play the listener's records in the official player: the first now, the others right after it in
 * order, ahead of what was queued. A record heard in another app has no video yet, so it is looked up
 * first. Says in plain words what could not play; null when all of it can.
 */
export async function playRecords(recs: Rec[]): Promise<string | null> {
  if (noYouTube()) return null
  const found = await Promise.all(recs.map(find))
  const songs = found.filter((x) => typeof x !== 'string')
  const [first, ...rest] = songs
  if (first) {
    playNow(first)
    for (const x of rest.reverse()) playNext(x)
  }
  return found.find((x) => typeof x === 'string') ?? null
}
