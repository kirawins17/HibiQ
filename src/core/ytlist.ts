/**
 * A YouTube or YouTube Music playlist or album from its link: ids, titles, lengths and covers, read
 * through the desktop shell without a key or quota. The songs then play in the visible IFrame player
 * like any other, so nothing here touches audio.
 */
import { clockMs, rowOf, text, thumbOf, type ListItem, type Run } from './ytmsearch'
import type { SearchItem } from './ytsearch'
import { markPicked } from './taste'

export interface SongList { id: string; title: string; items: SearchItem[]; /** the link's own video, when it names one */ from?: string; /** it is longer than MAX_SONGS */ cut?: boolean }
const MAX_SONGS = 500

const HOSTS = /^(?:(?:www|m|music)\.)?youtube\.com$|^youtu\.be$/

/** what a pasted link points to: a list to read, or why it cannot be read; null when it is no YouTube link at all */
export function parseListLink(raw: string): { browse: string; from?: string } | { why: string } | null {
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`)
  } catch {
    return null
  }
  if (!HOSTS.test(u.hostname.toLowerCase())) return null
  const album = /^\/browse\/(MPREb_[\w-]{4,40})$/.exec(u.pathname)
  if (album) return { browse: album[1] }
  const list = u.searchParams.get('list') ?? /^\/browse\/VL([\w-]+)$/.exec(u.pathname)?.[1] ?? ''
  if (!list) return { why: 'That link is a single video. Paste the link of a playlist or an album.' }
  if (/^(WL|LL|LM|HL)$/.test(list)) return { why: 'That list is private to your YouTube account. Make a playlist that is public or unlisted and paste its link.' }
  // RDCLAK lists are YouTube Music's own playlists; every other RD list is a mix made up as you listen
  if (/^RD/.test(list) && !/^RDCLAK/.test(list)) return { why: 'That is a YouTube mix, which changes for every listener. Paste a playlist or an album.' }
  if (!/^[\w-]{10,64}$/.test(list)) return { why: 'That playlist link looks cut off. Copy it again.' }
  const v = u.hostname === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v')
  return { browse: `VL${list}`, ...(v && /^[\w-]{11}$/.test(v) ? { from: v } : {}) }
}

type Node = Record<string, unknown>
/** every value under `key`, in document order */
function all(o: unknown, key: string, out: unknown[] = []): unknown[] {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
    if (k === key) out.push(v)
    else all(v, key, out)
  }
  return out
}

interface Row extends ListItem { fixedColumns?: { musicResponsiveListItemFixedColumnRenderer?: { text?: { runs?: Run[] } } }[]; musicItemRendererDisplayPolicy?: string }

/** one page of a list: its playable songs, where the next page is, and the album's name when every song shares one */
export function parsePage(json: unknown): { items: SearchItem[]; more: string | null; title: string; albums: string[] } {
  const shelf = all(json, 'musicPlaylistShelfRenderer')[0] as { contents?: Node[] } | undefined
  const rows = shelf?.contents ?? (all(json, 'continuationItems')[0] as Node[] | undefined) ?? []
  const items: SearchItem[] = []
  const albums = new Set<string>()
  for (const n of rows) {
    const r = n.musicResponsiveListItemRenderer as Row | undefined
    const id = r?.playlistItemData?.videoId
    // removed, private and blocked videos are greyed out or have no id
    if (!r || !id || !/^[\w-]{11}$/.test(id) || /GREY_OUT/.test(r.musicItemRendererDisplayPolicy ?? '')) continue
    const col = (i: number) => text(r.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs)
    const time = text(r.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs)
    const audio = all(r, 'musicVideoType')[0] === 'MUSIC_VIDEO_TYPE_ATV'
    const it = rowOf(id, col(0), col(1), '', thumbOf(r.thumbnail, id), audio ? 'song' : 'video')
    if (!it?.title) continue
    if (audio) albums.add(col(2))
    items.push({ ...it, durationMs: clockMs(time), ...(audio ? { kind: 'topic' as const, trackMs: clockMs(time) } : {}) })
  }
  const more = all(rows.at(-1)?.continuationItemRenderer, 'token')[0]
  const head = all(json, 'musicResponsiveHeaderRenderer')[0] as { title?: { runs?: Run[] } } | undefined
  return { items, more: typeof more === 'string' ? more : null, title: text(head?.title?.runs), albums: [...albums] }
}


/** the whole list behind a link; throws an Error whose message is for the listener */
export async function readList(link: string): Promise<SongList> {
  const at = parseListLink(link)
  if (!at) throw new Error('That is not a YouTube link. Copy the link of a playlist or an album.')
  if ('why' in at) throw new Error(at.why)
  const ask = window.hibiq?.ytmList
  if (!ask) throw new Error('Opening a list by its link works in the HibiQ app.')
  let browse = at.browse
  if (browse.startsWith('MPREb_')) {
    // an album page names the playlist that holds its songs
    const page = await ask(browse)
    if (!page) throw new Error('YouTube did not answer. Try again in a moment.')
    const ol = all(page, 'playlistId').find((x) => typeof x === 'string' && x.startsWith('OLAK5uy_'))
    if (!ol) throw new Error('That album has no songs to play.')
    browse = `VL${ol}`
  }
  const items: SearchItem[] = []
  const albums = new Set<string>()
  let title = ''
  let more: string | null = null
  do {
    const json = await ask(browse, more ?? undefined)
    if (!json) {
      if (items.length) break // what was read still plays
      throw new Error('YouTube did not answer. Try again in a moment.')
    }
    const p = parsePage(json)
    items.push(...p.items)
    p.albums.forEach((a) => albums.add(a))
    title ||= p.title
    more = p.more
  } while (more && items.length < MAX_SONGS)
  if (!items.length) throw new Error('Nothing to play there. The list is private, empty or gone.')
  if (!title) title = albums.size === 1 && [...albums][0] ? [...albums][0] : 'Playlist'
  const cut = items.length > MAX_SONGS || !!more
  return { id: browse.slice(2), title, items: items.slice(0, MAX_SONGS), ...(at.from ? { from: at.from } : {}), ...(cut ? { cut } : {}) }
}

/** songs from a list the listener added are songs they chose: taste learns up to 60 of them, spread over the list */
export function learnList(items: SearchItem[]) {
  const step = Math.max(1, items.length / 60)
  const some: SearchItem[] = []
  for (let i = 0; i < items.length; i += step) some.push(items[Math.floor(i)])
  markPicked(some)
}
