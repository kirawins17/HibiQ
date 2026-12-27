/**
 * The owner's taste, kept only on this PC: the songs they like and look up (plays and skips are logged
 * too, see chosenEvents). Feeds the mix (artist weights and seeds) and the search sheet's "Because you liked"
 * picks. Nothing here leaves the machine. Every window of the app shares it (same storage).
 */
import { create } from 'zustand'
import { normBracketed } from './util'

export type TasteKind = 'play' | 'skip' | 'like' | 'unlike' | 'search'
export interface TasteEvent {
  t: number
  kind: TasteKind
  title: string
  artist: string
  id?: string
  bpm?: number
  /** true: the mix chose it, not the owner. Always set on in-app plays since 3.12 */
  auto?: boolean
}
const KEY = 'hibiq.taste'
const MAX = 3000
const HALF_LIFE = 30 * 24 * 3600_000

const norm = normBracketed
export const songKey = (title: string, artist: string) => `${norm(artist).split(' ').slice(0, 3).join(' ')}|${norm(title)}`
export const primaryArtist = (a: string) => a.split(/,|&| feat\.? | ft\.? | x | and /i)[0].trim()
/** the key artistWeights uses for an artist credit */
export const artistKey = (a: string) => norm(primaryArtist(a))

function load(): TasteEvent[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as TasteEvent[]
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** likes as a set of song keys, live across windows */
export const useTaste = create<{ events: TasteEvent[] }>(() => ({ events: load() }))
addEventListener('storage', (e) => e.key === KEY && useTaste.setState({ events: load() }))

export function record(kind: TasteKind, s: { title: string; artist: string; id?: string; bpm?: number; auto?: boolean }, now = Date.now()) {
  if (!s.title) return
  const events = [...useTaste.getState().events, { t: now, kind, title: s.title, artist: s.artist, ...(s.id ? { id: s.id } : {}), ...(s.bpm ? { bpm: s.bpm } : {}), ...(s.auto !== undefined ? { auto: s.auto } : {}) }]
  keep(events)
}
function keep(all: TasteEvent[]) {
  const events = all.slice(-MAX)
  useTaste.setState({ events })
  try {
    localStorage.setItem(KEY, JSON.stringify(events))
  } catch {
    /* full: the session copy still works */
  }
}

export function likedKeys(events = useTaste.getState().events): Set<string> {
  const on = new Set<string>()
  for (const e of events) {
    const k = songKey(e.title, e.artist)
    if (e.kind === 'like') on.add(k)
    else if (e.kind === 'unlike') on.delete(k)
  }
  return on
}
/** songs added on purpose (a pasted playlist or album): looked up once each, at most five by one artist, written in one go */
export function markPicked(songs: { title: string; artist: string }[], now = Date.now()) {
  const { events } = useTaste.getState()
  const have = new Set(events.filter((e) => e.kind === 'search' || e.kind === 'like').map((e) => songKey(e.title, e.artist)))
  const by = new Map<string, number>()
  const fresh: TasteEvent[] = []
  for (const s of songs) {
    const artist = primaryArtist(s.artist)
    const k = songKey(s.title, artist)
    const n = by.get(artist) ?? 0
    if (!s.title || !artist || have.has(k) || n >= 5) continue
    have.add(k)
    by.set(artist, n + 1)
    fresh.push({ t: now, kind: 'search', title: s.title, artist })
  }
  if (fresh.length) keep([...events, ...fresh])
}
export const isLiked = (title: string, artist: string) => likedKeys().has(songKey(title, artist))
export function toggleLike(s: { title: string; artist: string; id?: string }) {
  record(isLiked(s.title, s.artist) ? 'unlike' : 'like', s)
}

/**
 * The listener's taste is what they said themselves: the songs they like and the songs they look up here
 * and then hear (and skips, which only ever count against an artist). Plays are logged so that nothing repeats
 * within hours, but they teach nothing: a song left on a loop in another app once became a favourite that way.
 */
export const chosenEvents = (events: TasteEvent[]): TasteEvent[] => events.filter((e) => e.kind !== 'play')

/** How much the owner likes each artist: likes +3, looked up and heard +2, skips -1.5, each fading with a 30 day half-life. */
export function artistWeights(events = useTaste.getState().events, now = Date.now()): Map<string, number> {
  const w = new Map<string, number>()
  const pts: Record<TasteKind, number> = { play: 0, search: 2, like: 3, unlike: -3, skip: -1.5 }
  for (const e of events) {
    const a = artistKey(e.artist)
    if (!a || !pts[e.kind]) continue
    w.set(a, (w.get(a) ?? 0) + pts[e.kind] * Math.pow(0.5, (now - e.t) / HALF_LIFE))
  }
  return w
}

/** songs played in the last `ms` (song keys), for "no repeats within 3 hours" */
export function recentKeys(ms = 3 * 3600_000, events = useTaste.getState().events, now = Date.now()): Set<string> {
  return new Set(events.filter((e) => e.kind === 'play' && now - e.t < ms).map((e) => songKey(e.title, e.artist)))
}

/** one of the owner's own songs, with how much they like it */
export interface OwnSong { title: string; artist: string; score: number; liked: boolean; t: number }

/** the owner's own songs, best first: liked +6, looked up and heard +2, skipped -1; ties go to the newest */
export function ownSongs(n = 60, events = useTaste.getState().events): OwnSong[] {
  const liked = likedKeys(events)
  const score = new Map<string, { s: number; title: string; artist: string; t: number }>()
  for (const e of chosenEvents(events)) {
    const k = songKey(e.title, e.artist)
    const cur = score.get(k) ?? { s: 0, title: e.title, artist: e.artist, t: 0 }
    cur.s += e.kind === 'skip' ? -1 : e.kind === 'search' ? 2 : 0
    cur.t = Math.max(cur.t, e.t)
    score.set(k, cur)
  }
  return [...score.entries()]
    .map(([k, v]) => ({ title: v.title, artist: v.artist, t: v.t, liked: liked.has(k), score: v.s + (liked.has(k) ? 6 : 0) }))
    .filter((v) => v.score >= 1)
    .sort((a, b) => b.score - a.score || b.t - a.t)
    .slice(0, n)
}

/** the owner's favourites to seed from: liked songs first, then the ones they looked up */
export function seeds(n = 8, events = useTaste.getState().events): { title: string; artist: string }[] {
  return ownSongs(n, events).map(({ title, artist }) => ({ title, artist }))
}

/**
 * Watch the main window's playback and log plays and skips: a song left within 30 seconds (and
 * before half of it) counts as a skip, one heard past 30 seconds as a play. Demo and the
 * owner's own files are not taste. Returns a stop function.
 */
export function watchTaste(
  sub: (cb: (t: { id: string; title: string; artist: string; durationMs?: number } | null, mode: string) => void) => () => void,
  position: () => number,
): () => void {
  let cur: { id: string; title: string; artist: string; durationMs?: number } | null = null
  let curMode = ''
  let heard = 0
  const iv = setInterval(() => {
    if (cur) heard = Math.max(heard, position())
  }, 1000)
  const unsub = sub((t, mode) => {
    if (t?.id === cur?.id) return
    if (cur && (curMode === 'desktop' || curMode === 'mix')) {
      const half = cur.durationMs ? cur.durationMs / 2 : Infinity
      if (heard >= 30_000) record(pendingSearch.has(cur.id) ? 'search' : 'play', { ...cur, artist: primaryArtist(cur.artist), ...(cur.id.startsWith('yt:') ? { auto: autoPlayed.has(cur.id) } : {}) })
      else if (heard > 2_000 && heard < half) record('skip', { ...cur, artist: primaryArtist(cur.artist) })
      pendingSearch.delete(cur.id)
    }
    cur = t
    curMode = mode
    heard = 0
  })
  return () => {
    clearInterval(iv)
    unsub()
  }
}
/** songs the owner picked from search: once heard they count double */
const pendingSearch = new Set<string>()
export const markSearched = (id: string) => pendingSearch.add(id)
/** songs the endless mix put on by itself (track ids) */
const autoPlayed = new Set<string>()
export const markAuto = (id: string, auto: boolean) => void (auto ? autoPlayed.add(id) : autoPlayed.delete(id))
