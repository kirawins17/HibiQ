/**
 * DJMIZ beside the Spotify or Apple Music app (off by default). The app picks its own songs and HibiQ
 * never touches its sound: it only times the change. Where the song's last chorus ends it turns that
 * app's volume down, presses next, moves past a long intro and turns the volume back up. The volume it
 * found is always put back, also after a pause, a skip by hand or a closed window.
 */
import { sendCommand } from './bridge'
import { enterAt, leaveAt } from './djmix'
import { logMix } from './mixLayers'
import { useMix } from './mixer'
import { useRoom } from './room'
import { clock } from './clock'
import { externalSource } from './session'
import { bpmFor } from './tempo'
import { usePlayback } from '@/state/playback'
import { useSettings } from '@/state/settings'
import { save } from '@/state/save'

const DOWN = 4000
const UP = 1800
const STEP = 200
const KEEP = 'hibiq.desktop-volume'
/** a volume left behind by a closed window is only put back this soon after: later on, the listener may have set their own */
const KEEP_FOR = 10 * 60_000
/** the volume to put back, if a change was cut off a moment ago */
export function keptVolume(raw: string | null, now = Date.now()): number | null {
  const [v, at] = (raw ?? '').split('@').map(Number)
  return v > 0 && v <= 1 && at > 0 && now - at >= 0 && now - at < KEEP_FOR ? v : null
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const pb = () => usePlayback.getState()
const setVolume = (value: number) => sendCommand({ cmd: 'volume', value })

let plan: { id: string; at: number } | null = null
let planning = ''
let busy = false

const app = () => {
  const { mode, playing, media: m } = pb()
  return mode === 'desktop' && playing && m && /spotify|apple.?music/i.test(m.appName) ? m : null
}

async function makePlan(id: string) {
  planning = id
  const { track, lyrics } = pb()
  const bpm = await bpmFor(track!.title, track!.artist).catch(() => 0)
  const sheet = lyrics.status === 'ready' ? lyrics.lyrics : null
  if (pb().track?.id === id) plan = { id, at: leaveAt(sheet, track!.durationMs, DOWN, 0, bpm ? 240_000 / bpm : 0) }
}

async function change(id: string, volume: number) {
  busy = true
  save(KEEP, `${volume}@${Date.now()}`)
  try {
    for (let t = STEP; t <= DOWN; t += STEP) {
      await setVolume(volume * Math.cos((Math.min(1, t / DOWN) * Math.PI) / 2))
      await wait(STEP)
      if (!app() || pb().track?.id !== id || !useSettings.getState().djDesktop) return
    }
    await sendCommand({ cmd: 'next' })
    for (let t = 0; t < 4000 && pb().track?.id === id; t += 100) await wait(100)
    if (pb().track?.id === id) return
    for (let t = 0; t < 1200 && pb().lyrics.status === 'loading'; t += 100) await wait(100)
    const { lyrics, track, media } = pb()
    const enter = lyrics.status === 'ready' && media?.controls?.seek ? enterAt(lyrics.lyrics, UP + 2000, 0, track?.durationMs) : 0
    if (enter) await sendCommand({ cmd: 'seek', ms: enter })
    logMix('desktop-change', { enter })
    for (let t = STEP; t < UP; t += STEP) {
      await setVolume(volume * Math.sin(((t / UP) * Math.PI) / 2))
      await wait(STEP)
    }
  } finally {
    await setVolume(volume)
    localStorage.removeItem(KEEP)
    busy = false
  }
}

function tick() {
  if (busy) return
  const s = useSettings.getState()
  const m = app()
  if (!m) return
  // HibiQ was closed halfway through a change: give the app its volume back
  const raw = localStorage.getItem(KEEP)
  if (raw !== null) {
    localStorage.removeItem(KEEP)
    const kept = keptVolume(raw)
    if (kept !== null && (m.volume ?? 1) < kept) void setVolume(kept)
    return
  }
  const { track, lyrics, ad, notice } = pb()
  if (!s.djMix || !s.djDesktop || externalSource() || useMix.getState().on || useRoom.getState().code || !track || ad || !m.controls?.next || m.repeat === 'track' || m.muted || !m.volume || track.durationMs < 60_000) return
  if (lyrics.status === 'loading') return
  if (plan?.id !== track.id) return void (planning !== track.id && makePlan(track.id))
  const pos = clock.position()
  // only when it plays into the moment (after a jump past it, the song is left alone), and never on a
  // position that is only estimated (the notice says so)
  if (notice || pos < plan.at || pos > plan.at + 1500) return
  void change(track.id, m.volume)
}
window.setInterval(tick, 250)
window.addEventListener('pagehide', () => {
  const kept = keptVolume(localStorage.getItem(KEEP))
  if (busy && kept !== null) void setVolume(kept)
})
