import { mark } from '@/state/actionFx'
import { requestSearch } from '@/state/intents'
import { canControl, roomControl } from '@/core/room'
import { sendCommand } from '@/core/bridge'
import { seekBy, seekTo, togglePause } from '@/core/session'
import { usePlayback } from '@/state/playback'
import { useSettings } from '@/state/settings'
import { triggerRecheck, phaseFor, RECHECK_MESSAGE } from '@/ui/Recheck'
import { current as inAppCurrent, next as inAppNext, prev as inAppPrev } from '@/ui/search/player'

/**
 * The player actions shared by the keyboard handler and the command palette, so a key and its
 * palette entry can never drift apart. `notify` shows the toast.
 */
type Notify = (m: string) => void
type Audio = HTMLAudioElement | null

export function playPause(audio: Audio, notify: Notify) {
  if (!canControl()) return notify('Only room admins can play and pause')
  if (roomControl({ cmd: 'toggle' })) return
  if (usePlayback.getState().mode === 'desktop') void sendCommand({ cmd: 'toggle' })
  else togglePause(audio ?? undefined)
}

export function skip(dir: 1 | -1, audio: Audio, notify: Notify) {
  if (!canControl()) return notify('Only room admins can change the song')
  const cmd = dir === 1 ? 'next' : 'prev'
  if (roomControl({ cmd })) return
  const mode = usePlayback.getState().mode
  if (mode === 'desktop') void sendCommand({ cmd })
  // the in-app player has a queue: change the song (3.5 seeked 10 s here, which stuttered the video)
  else if (mode === 'mix' && inAppCurrent()) void (dir === 1 ? inAppNext() : inAppPrev())
  else seekBy(dir * 10_000, audio ?? undefined)
}

export function seek(ms: number, audio: Audio, notify: Notify) {
  if (!canControl()) return notify('Only room admins can move through the song')
  if (roomControl({ cmd: 'seek', ms })) return
  if (usePlayback.getState().mode === 'desktop') void sendCommand({ cmd: 'seek', ms: Math.round(ms) })
  else seekTo(ms, audio ?? undefined)
}

export function toggleFullscreen(notify: Notify) {
  void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => notify('Fullscreen was blocked by the browser')))
}

/** Shift the playing song's lyric offset by `delta` ms, or reset it with `null`. */
export function nudgeOffset(delta: number | null) {
  const id = usePlayback.getState().track?.id
  if (!id) return
  const st = useSettings.getState()
  const v = delta === null ? 0 : (st.offsets[id] ?? 0) + delta
  st.setOffset(id, v)
  mark(v === 0 ? 'Timing reset' : `${v > 0 ? '+' : ''}${v} ms`, v === 0 ? 'reset' : 'time')
}

export function recheck(notify: Notify) {
  void triggerRecheck().then((r) => !r.skipped && notify(RECHECK_MESSAGE[phaseFor(r)]))
}

/** Open the song search sheet, optionally filled with a query. */
export function openSongSearch(query?: string) {
  requestSearch(query ?? '')
}
