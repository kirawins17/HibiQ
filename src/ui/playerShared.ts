import { castVolume, useCast } from '@/core/cast'
import { useCallback, useSyncExternalStore } from 'react'
import { sendCommand } from '@/core/bridge'
import { clock } from '@/core/clock'
import { roomControl } from '@/core/room'
import { seekBy, togglePause } from '@/core/session'
import { usePlayback } from '@/state/playback'
import { next as fileNext, useFiles } from '@/ui/search/filePlayer'
import { current as inApp, next as inAppNext, prev as inAppPrev, setShuffle, setVolume as inAppVolume, usePlayer } from '@/ui/search/player'

/* What the three player looks (bar, circle, retro) and the Click Wheel style share. */

/** Live result of a media query (re-renders only when it flips). */
export function useMedia(query: string) {
  const sub = useCallback((cb: () => void) => {
    const m = window.matchMedia(query)
    m.addEventListener('change', cb)
    return () => m.removeEventListener('change', cb)
  }, [query])
  return useSyncExternalStore(sub, () => window.matchMedia(query).matches, () => false)
}
/** Narrow windows (under 900px) get each player's compact layout. */
export const useNarrow = () => useMedia('(max-width: 900px)')

/** Length of the followed song in ms (0 when unknown). */
export function trackDuration(audioEl: HTMLAudioElement | null): number {
  const { mode, media, track } = usePlayback.getState()
  if (mode === 'desktop') return media?.durationMs ?? 0
  if (mode === 'local' && audioEl?.duration) return audioEl.duration * 1000
  return track?.durationMs ?? 0
}

type Controls = { play?: boolean; pause?: boolean; seek?: boolean; next?: boolean; prev?: boolean; shuffle?: boolean; repeat?: boolean }

/**
 * Play/pause, seek and skip for whatever HibiQ follows: a room first, then the desktop player through
 * the media bridge, else the local or demo clock. `canPrev` and `canNext` say which skip buttons make
 * sense (the demo and local files have no next song).
 */
export function playerActions(audioEl: HTMLAudioElement | null) {
  const { mode, media } = usePlayback.getState()
  const desktop = mode === 'desktop'
  const file = mode === 'mix' && !!useFiles.getState().now // the listener's own folder on DJMIZ's decks (Mac)
  const own = mode === 'mix' && !file && !!inApp() // HibiQ's in-app player, with its queue
  const controls: Controls = desktop ? (media?.controls ?? {}) : { play: true, pause: true, seek: true }
  return {
    desktop,
    controls,
    canPrev: !desktop || !!controls.prev,
    canNext: (desktop && !!controls.next) || own || (file && !!useFiles.getState().next),
    canShuffle: desktop ? !!controls.shuffle : own && usePlayer.getState().queue.filter((q, i) => i > usePlayer.getState().index && !q.mix).length > (usePlayer.getState().shuffle ? 0 : 1),
    shuffled: desktop ? !!media?.shuffle : usePlayer.getState().shuffle,
    shuffle: () => {
      if (desktop) void sendCommand({ cmd: 'shuffle', on: !media?.shuffle })
      else setShuffle(!usePlayer.getState().shuffle)
    },
    toggle: () => {
      if (roomControl({ cmd: 'toggle' })) return
      if (desktop) void sendCommand({ cmd: 'toggle' })
      else togglePause(audioEl ?? undefined)
    },
    seekTo: (ms: number) => {
      if (roomControl({ cmd: 'seek', ms })) return
      if (desktop) void sendCommand({ cmd: 'seek', ms })
      else seekBy(ms - clock.position(), audioEl ?? undefined)
    },
    prev: () => {
      if (roomControl({ cmd: 'prev' })) return
      if (desktop) void sendCommand({ cmd: 'prev' })
      else if (own) inAppPrev()
      else seekBy(-clock.position(), audioEl ?? undefined)
    },
    next: () => {
      if (roomControl({ cmd: 'next' })) return
      if (desktop) void sendCommand({ cmd: 'next' })
      else if (own) inAppNext()
      else if (file) void fileNext()
    },
  }
}

let lastVol = 0.8
/** Volume of whatever HibiQ follows. Volume stays the listener's own, even in a locked room. */
export function playerVolume(audioEl: HTMLAudioElement | null) {
  const { mode, media } = usePlayback.getState()
  const desktop = mode === 'desktop'
  const cast = useCast.getState()
  if (cast.device) {
    // the speaker's own volume; the page's player is silent while it plays there
    const v = cast.volume
    return { volume: v, muted: v === 0, setVolume: castVolume, setMuted: (on: boolean) => { if (on) lastVol = v || lastVol; castVolume(on ? 0 : lastVol) } }
  }
  if (mode === 'mix' && (inApp() || useFiles.getState().now)) {
    // the in-app player keeps its own 0-100 volume; muting goes to 0 and back
    const v = usePlayer.getState().volume / 100
    return {
      volume: v,
      muted: v === 0,
      setVolume: (x: number) => inAppVolume(x * 100),
      setMuted: (on: boolean) => {
        if (on) lastVol = v || lastVol
        inAppVolume(on ? 0 : lastVol * 100)
      },
    }
  }
  return {
    volume: desktop ? (media?.volume ?? null) : audioEl ? audioEl.volume : null,
    muted: desktop ? !!media?.muted : !!audioEl?.muted,
    setVolume: (v: number) => {
      if (desktop) void sendCommand({ cmd: 'volume', value: v })
      else if (audioEl) audioEl.volume = v
    },
    setMuted: (on: boolean) => {
      if (desktop) void sendCommand({ cmd: 'mute', on })
      else if (audioEl) audioEl.muted = on
    },
  }
}
