/**
 * The mini player is its own window with its own stores, and its only feed is the PC bridge. This
 * carries the main window's own playback (YouTube search, demo, files, Spotify) over to it through
 * localStorage, which the two windows share and which tells the other window when it changes.
 */
import { useEffect, useState } from 'react'
import type { Track } from '@/core/lyrics/types'
import type { Palette } from '@/core/palette'
import { usePlayback, type Mode } from '@/state/playback'
import { clock } from '@/core/clock'
import { save } from '@/state/save'

const NOW_KEY = 'hibiq.mini-now'
const CMD_KEY = 'hibiq.mini-cmd'

export interface MiniNow {
  track: Track
  playing: boolean
  mode: Mode
  palette: Palette
  /** the song position (ms, without the lyric offset) at `at` (Date.now()), so the mini can run its own clock */
  pos?: number
  at?: number
  /** the lyric offset, ms */
  off?: number
  /** the sung lines, start ms and text only, when the song has timed lyrics */
  lines?: { s: number; t: string }[]
}

/** what the main window shows the mini: its own songs only, never the followed PC player (the mini follows that itself) */
export function nowToShare(s: { mode: Mode; track: Track | null; playing: boolean; palette: Palette; lyrics?: ReturnType<typeof usePlayback.getState>['lyrics'] }): MiniNow | null {
  if (!s.track || s.mode === 'none' || s.mode === 'desktop') return null
  const lines = s.lyrics?.status === 'ready' && s.lyrics.lyrics.timing !== 'estimated'
    ? s.lyrics.lyrics.lines.filter((l) => l.text.trim()).map((l) => ({ s: Math.round(l.start), t: l.text }))
    : undefined
  return { track: s.track, playing: s.playing, mode: s.mode, palette: s.palette, pos: Math.round(clock.position()), at: Date.now(), off: clock.offset, lines }
}

function readNow(): MiniNow | null {
  try {
    const v = JSON.parse(localStorage.getItem(NOW_KEY) ?? 'null') as MiniNow | null
    return v?.track?.title ? v : null
  } catch {
    return null
  }
}

/** main window: keep the shared copy current, and answer the mini's play and pause */
export function shareWithMini(toggle: () => void): () => void {
  const write = () => {
    try {
      const v = nowToShare(usePlayback.getState())
      if (v) localStorage.setItem(NOW_KEY, JSON.stringify(v))
      else localStorage.removeItem(NOW_KEY)
    } catch {
      /* storage full or blocked: the mini just shows the PC player */
    }
  }
  write()
  const off = usePlayback.subscribe((s, was) => {
    if (s.track !== was.track || s.playing !== was.playing || s.mode !== was.mode || s.palette !== was.palette || s.lyrics !== was.lyrics) write()
  })
  // a seek or a drift: the mini's clock is put right every few seconds while a song plays
  const beat = setInterval(() => usePlayback.getState().playing && write(), 3000)
  const onCmd = (e: StorageEvent) => e.key === CMD_KEY && e.newValue && toggle()
  const gone = () => localStorage.removeItem(NOW_KEY)
  addEventListener('storage', onCmd)
  addEventListener('pagehide', gone)
  return () => {
    off()
    clearInterval(beat)
    removeEventListener('storage', onCmd)
    removeEventListener('pagehide', gone)
    gone()
  }
}

/** mini window: the main window's own playback, or null */
export function useMainNow(): MiniNow | null {
  const [now, setNow] = useState(readNow)
  useEffect(() => {
    const on = (e: StorageEvent) => e.key === NOW_KEY && setNow(readNow())
    addEventListener('storage', on)
    setNow(readNow())
    return () => removeEventListener('storage', on)
  }, [])
  return now
}

/** mini window: ask the main window to play or pause */
export const toggleMain = () => save(CMD_KEY, String(Date.now()))
