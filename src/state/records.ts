import { create } from 'zustand'
import { clock } from '@/core/clock'
import { knownCover } from '@/core/meta'
import { songKey, useTaste, type TasteEvent } from '@/core/taste'
import { usePlayback } from './playback'

/**
 * The listener's own records: songs they have really played, each with its real cover. Kept on this PC
 * only. The startup film circles these covers and the Vinyl room's crate holds them.
 */
export interface Rec { title: string; artist: string; album?: string; art: string; /** the in-app player's id for it, when it was played there */ video?: string; durationMs?: number; t: number }

const KEY = 'hibiq.records'
const MAX = 60
/** a song counts as listened to after this long, so skipping through a queue fills nothing */
const HEARD_MS = 20_000
export const recKey = (r: { title: string; artist: string }) => songKey(r.title, r.artist)

function load(): Rec[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Rec[]
    return Array.isArray(v) ? v.filter((r) => r?.title && r.art) : []
  } catch {
    return []
  }
}
export const useRecords = create<{ list: Rec[] }>(() => ({ list: load() }))

/** newest first, one per song; a newer entry keeps what only the older one knew */
export function merge(list: Rec[], add: Rec[]): Rec[] {
  const by = new Map<string, Rec>()
  for (const r of [...list, ...add]) {
    const k = recKey(r)
    const was = by.get(k)
    if (!was) by.set(k, r)
    else {
      const [old, now] = r.t >= was.t ? [was, r] : [r, was]
      by.set(k, { ...old, ...Object.fromEntries(Object.entries(now).filter(([, v]) => v)) } as Rec)
    }
  }
  return [...by.values()].sort((a, b) => b.t - a.t).slice(0, MAX)
}
function put(add: Rec[]) {
  if (!add.length) return
  const list = merge(useRecords.getState().list, add)
  useRecords.setState({ list })
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    /* full: this session still has them */
  }
}

const VIDEO = /^yt:([\w-]{11})$/
/** YouTube's own still for a video the listener played, for a song whose cover was never found */
const still = (video?: string) => (video ? `https://i.ytimg.com/vi/${video}/mqdefault.jpg` : undefined)

/** Songs from the listening log, newest first, that are not in the list yet. */
export function missing(events: TasteEvent[], have: Rec[], n = MAX) {
  const seen = new Set(have.map(recKey))
  const out: TasteEvent[] = []
  for (let i = events.length - 1; i >= 0 && out.length < n; i--) {
    const e = events[i]
    if (e.kind === 'skip' || e.kind === 'unlike' || seen.has(recKey(e))) continue
    seen.add(recKey(e))
    out.push(e)
  }
  return out
}

let filling: Promise<void> | null = null
/**
 * The log goes back further than this list does. Fill the gap from covers this PC already found:
 * storage only, no lookups, once per start.
 */
export function fillRecords(): Promise<void> {
  return (filling ??= (async () => {
    const want = missing(useTaste.getState().events, useRecords.getState().list, MAX - useRecords.getState().list.length)
    const found = await Promise.all(want.map(async (e): Promise<Rec | null> => {
      const video = VIDEO.exec(e.id ?? '')?.[1]
      const art = (await knownCover(e.title, e.artist)) ?? still(video)
      return art ? { title: e.title, artist: e.artist, art, video, t: e.t } : null
    }))
    put(found.filter((r): r is Rec => !!r))
  })())
}

/** the song playing now, as a record, or null when it is not one (demo, own files, no real cover) */
function current(): Rec | null {
  const { track, mode } = usePlayback.getState()
  if (!track || mode === 'none' || mode === 'demo' || mode === 'local' || !track.artUrl?.startsWith('https:')) return null
  return { title: track.title, artist: track.artist, album: track.album || undefined, art: track.artUrl, video: VIDEO.exec(track.id)?.[1], durationMs: track.durationMs || undefined, t: Date.now() }
}

/** Keep the list while music plays. Returns a stop function. */
export function watchRecords(): () => void {
  let kept = ''
  const iv = setInterval(() => {
    const id = usePlayback.getState().track?.id ?? ''
    if (!id || id === kept || !clock.isPlaying() || clock.position() < HEARD_MS) return
    const r = current()
    if (!r) return
    kept = id
    put([r])
  }, 5000)
  return () => clearInterval(iv)
}

if (import.meta.env.DEV) (window as unknown as { __hibiqRecords: typeof useRecords }).__hibiqRecords = useRecords
