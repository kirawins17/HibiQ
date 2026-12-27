import { create } from 'zustand'
import { usePlayback } from './playback'
import type { Track } from '@/core/lyrics/types'

/** Songs heard this session, newest first. The circle player shows them when no real queue is known. */
export const useHistory = create<{ list: Track[] }>(() => ({ list: [] }))

let last = ''
let lastArt: string | undefined
usePlayback.subscribe((s) => {
  const t = s.track
  if (!t) return
  if (t.id !== last) {
    last = t.id
    lastArt = t.artUrl
    useHistory.setState((h) => ({ list: [t, ...h.list.filter((x) => x.id !== t.id)].slice(0, 12) }))
  } else if (t.artUrl && t.artUrl !== lastArt) {
    // the cover usually arrives a moment after the song does (hi-res lookup): keep the entry's art current
    lastArt = t.artUrl
    useHistory.setState((h) => ({ list: h.list.map((x) => (x.id === t.id ? { ...x, artUrl: t.artUrl } : x)) }))
  }
})

if (import.meta.env.DEV) (window as unknown as { __hibiqHistory: typeof useHistory }).__hibiqHistory = useHistory
