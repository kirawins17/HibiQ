import { sendCommand } from '@/core/bridge'
import { clock } from '@/core/clock'
import { roomControl } from '@/core/room'
import { togglePause } from '@/core/session'
import { usePlayback } from '@/state/playback'

/**
 * Lifting the record pauses the music, setting it back resumes it. Only where HibiQ can really
 * drive playback: the desktop player when it reports the control, the demo, a local file, a mix.
 * (Spotify web/SDK is controlled from Spotify itself.) Desktop goes through the system media session.
 */
function can(kind: 'play' | 'pause') {
  const { mode, media } = usePlayback.getState()
  if (mode === 'desktop') return !!media?.controls?.[kind]
  return mode === 'demo' || mode === 'local' || mode === 'mix'
}

function send(cmd: 'play' | 'pause') {
  if (roomControl({ cmd })) return
  if (usePlayback.getState().mode === 'desktop') void sendCommand({ cmd })
  else togglePause(document.querySelector('audio') ?? undefined)
}

/** pause if the music is playing and HibiQ may; true when it did (so the drop knows to resume) */
export function pauseForLift(): boolean {
  if (!clock.isPlaying() || !can('pause')) return false
  send('pause')
  return true
}

export function resumeAfterDrop() {
  if (can('play')) send('play')
}
