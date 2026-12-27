import { connectBridge, sendCommand } from './bridge'

let busy = false
/**
 * HibiQ is about to play a song itself: ask the media bridge to fade out and pause whatever else is
 * playing on this PC (Spotify, a browser tab). It runs beside the loading song, so one fades into the
 * other. The bridge may be asleep or about to lose its last listener, so it is held open until the
 * fade is over and the other player's volume is back up.
 */
export function hushOthers() {
  if (busy) return
  busy = true
  let sent = false
  let close = () => {}
  const end = () => {
    if (!busy) return
    busy = false
    close()
  }
  window.setTimeout(end, 6000) // the bridge never answered
  close = connectBridge(
    () => {
      if (sent) return
      sent = true // the bridge is awake
      void sendCommand({ cmd: 'hush' }).then((ok) => window.setTimeout(end, ok ? 2500 : 0))
    },
    () => {},
  )
}
