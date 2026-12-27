import { create } from 'zustand'
import type { LyricsState, Track } from '@/core/lyrics/types'
import { DEFAULT_PALETTE, type Palette } from '@/core/palette'
import type { BridgeControls } from '@/core/bridge'

/** Live state of the followed desktop player (desktop mode only). */
export interface MediaState {
  appName: string
  controls: BridgeControls
  shuffle: boolean | null
  repeat: 'none' | 'track' | 'list' | null
  volume: number | null
  muted: boolean | null
  durationMs: number
}

export type Mode = 'none' | 'desktop' | 'local' | 'demo' | 'mix'

interface PlaybackState {
  mode: Mode
  track: Track | null
  playing: boolean
  lyrics: LyricsState
  palette: Palette
  notice: string | null // non-fatal status for the user ("Nothing playing", "Rate limited")
  media: MediaState | null
  /** an ad is playing in the followed player (Spotify Free): HibiQ offers its mini game */
  ad: boolean
  set: (p: Partial<Omit<PlaybackState, 'set'>>) => void
}

export const usePlayback = create<PlaybackState>((set) => ({
  mode: 'none',
  track: null,
  playing: false,
  lyrics: { status: 'idle' },
  palette: DEFAULT_PALETTE,
  notice: null,
  media: null,
  ad: false,
  set,
}))

if (import.meta.env.DEV) (window as unknown as { __playback: typeof usePlayback }).__playback = usePlayback
