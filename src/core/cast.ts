/**
 * Google Cast, page side. Two ways: the listener's own music file (session.ts offers the file while
 * one plays), which the shell lends to the speaker; or (3.9) what HibiQ plays right now, live: the
 * shell sends HibiQ's own sound to the speaker as it plays (src-tauri/src/cast.rs, audio.rs). The
 * speaker plays a little behind, so the lyrics wait for it: the delay is measured from what the
 * speaker reports, and the listener can nudge it.
 *
 * The page's own <audio> stays in charge of the app: muted, it runs along with the speaker, so every
 * button, the seek bar and the lyrics work as always. What the listener does to it is passed to the
 * speaker, and the speaker's reports pull it back into step.
 */
import { COMPUTER } from '@/core/platform'
import { create } from 'zustand'
import { showToast } from '@/state/toast'
import { save } from '@/state/save'

export interface CastDevice { id: string; name: string; model: string }
export interface CastReport { state?: 'playing' | 'paused' | 'buffering' | 'ended' | 'off' | 'error'; at?: number | null; volume?: number; error?: string; /** live: seconds of sound handed to the speaker */ served?: number; /** live: what the capture hears, "app" (only HibiQ) or "pc" (the whole PC); `mode` is read the same way */ capture?: string; mode?: string; /** live: muting this PC did not work */ muteFailed?: boolean }
type State = 'connecting' | 'playing' | 'paused' | 'buffering' | 'ended'

interface Cast {
  /** a file of the listener's own is playing, so there is something Cast may play */
  ready: boolean
  device: CastDevice | null
  state: State
  volume: number | null
  error: string | null
  /** casting HibiQ's own sound live, not a file */
  live: boolean
  /** live: how far behind the speaker plays, measured (s) */
  delay: number
  /** live: the listener's own correction on top (ms, + = lyrics later) */
  nudge: number
  /** live: this PC's speakers are muted while casting */
  mutePc: boolean
  /** live: whether only HibiQ's sound is sent ("app") or the whole PC's ("pc", the fallback); '' until known */
  capture: '' | 'app' | 'pc'
}
const NUDGE_KEY = 'hibiq.cast-nudge'
const MUTE_KEY = 'hibiq.cast-mute-pc'
export const useCast = create<Cast>(() => ({ ready: false, device: null, state: 'connecting', volume: null, error: null, live: false, delay: 0, nudge: Number(localStorage.getItem(NUDGE_KEY)) || 0, mutePc: localStorage.getItem(MUTE_KEY) === '1', capture: '' }))
const set = useCast.setState
const get = useCast.getState

const MIME: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg' }
/** what to tell the speaker a file is; Windows often leaves `type` empty or odd, so the name decides */
export const mimeOf = (f: { name: string; type: string }) => MIME[/\.(\w+)$/.exec(f.name)?.[1].toLowerCase() ?? ''] ?? (/^audio\/[\w.+-]+$/.test(f.type) ? f.type : 'audio/mpeg')

/** further apart than this and the page jumps to where the speaker is */
const DRIFT = 0.3
/** the speaker needs a moment to do as told; until then its reports are old news */
const SETTLE = 1500

/** what the muted page player should do to match the speaker */
export function align(r: CastReport, el: { paused: boolean; at: number }, sinceTold: number): { play?: true; pause?: true; seek?: number } {
  if (sinceTold < SETTLE) return {}
  const out: { play?: true; pause?: true; seek?: number } = {}
  if (r.state === 'playing' && el.paused) out.play = true
  if ((r.state === 'paused' || r.state === 'buffering') && !el.paused) out.pause = true
  if (typeof r.at === 'number' && r.state !== 'buffering' && Math.abs(r.at - el.at) > DRIFT) out.seek = r.at
  return out
}

let el: HTMLAudioElement | null = null
let song: { file: File; title: string; artist: string } | null = null
let off: (() => void) | null = null
let told = 0
let run = 0
/** the speaker the last song was on, for the moment between one file and the next */
let carry: { device: CastDevice; at: number } | null = null

/** session.ts: this file plays now, or none does */
export function offer(next: { file: File; title: string; artist: string } | null, audio?: HTMLAudioElement) {
  const device = get().device
  if (!next) {
    if (device) {
      carry = { device, at: performance.now() }
      stopCast(false)
    }
    song = null
    return set({ ready: false })
  }
  song = next
  el = audio ?? null
  set({ ready: true })
  // another file was opened while casting: it goes to the same speaker
  if (carry && performance.now() - carry.at < 8000) void startCast(carry.device)
  carry = null
}

export async function startCast(device: CastDevice) {
  const shell = window.hibiq
  if (!shell?.castStart || !song || !el) return
  release()
  const a = el
  const s = song
  const mine = ++run
  const play = !a.paused
  const expect = new Set<string>()
  const doPlay = () => { if (a.paused) { expect.add('play'); a.play().catch(() => expect.delete('play')) } }
  const doPause = () => { if (!a.paused) { expect.add('pause'); a.pause() } }
  const doSeek = (t: number) => { expect.add('seeked'); a.currentTime = t }
  const tell = (cmd: 'play' | 'pause' | 'seek', value?: number) => { told = performance.now(); shell.castCmd?.(cmd, value) }
  const on = (name: 'play' | 'pause' | 'seeked', f: () => void) => {
    const h = () => void (expect.delete(name) || f())
    a.addEventListener(name, h)
    return () => a.removeEventListener(name, h)
  }
  const offs = [
    // played again after the end: the speaker needs the song afresh
    on('play', () => (get().state === 'ended' ? void startCast(device) : tell('play'))),
    on('pause', () => !a.ended && tell('pause')),
    on('seeked', () => get().state !== 'ended' && tell('seek', a.currentTime)),
  ]
  off = () => offs.forEach((f) => f())
  const at = a.ended ? 0 : a.currentTime
  a.muted = true
  doPause() // it waits for the speaker, so nothing of the song is missed
  told = 0
  set({ device, state: 'connecting', error: null })
  const heard = (r: CastReport) => {
    if (mine !== run) return
    if (typeof r.volume === 'number') set({ volume: r.volume })
    if (!r.state) return
    if (r.state === 'off' || r.state === 'error') {
      stopCast(false)
      if (r.error) set({ error: r.error })
      return showToast(r.error ?? `Stopped on ${device.name}`)
    }
    if (r.state === 'ended') {
      doPause()
      set({ state: 'ended' })
      return
    }
    if (get().state === 'connecting' && r.state === 'playing') showToast(`Playing on ${device.name}`)
    set({ state: r.state })
    const d = align(r, { paused: a.paused, at: a.currentTime }, performance.now() - told)
    if (d.seek !== undefined) doSeek(d.seek)
    if (d.pause) doPause()
    if (d.play) doPlay()
  }
  try {
    const bytes = new Uint8Array(await s.file.arrayBuffer())
    if (mine !== run) return
    await shell.castStart(device.id, bytes, { mime: mimeOf(s.file), title: s.title, artist: s.artist, at, play }, heard)
  } catch (e) {
    heard({ state: 'error', error: typeof e === 'string' && /\s/.test(e) && e !== 'bad request' ? e : 'This file could not be sent to the speaker.' })
  }
}

function release() {
  off?.()
  off = null
}

/** back to this PC. It stays paused: music should not jump out of the PC because a speaker stopped */
export function stopCast(byHand = true) {
  run++
  release()
  window.hibiq?.castCmd?.('stop')
  if (el && get().device && !get().live) {
    el.pause()
    el.muted = false
  }
  const wasLive = get().live
  set({ device: null, volume: null, state: 'connecting', live: false, delay: 0, capture: '' })
  if (byHand) showToast(wasLive ? `Back on this ${COMPUTER}` : `Back on this ${COMPUTER}. Press play to go on`)
}

/* ---------------- live: what HibiQ plays now ---------------- */

/**
 * The speaker's delay from its reports: what was handed to it minus where it says it is. The middle
 * of the last few, so one late report does not move the lyrics; 0 until there is a fair reading.
 */
export function delayFrom(samples: number[]): number {
  const ok = samples.filter((d) => Number.isFinite(d) && d >= 0 && d < 15).sort((a, b) => a - b)
  if (ok.length < 2) return 0
  return Math.round(ok[Math.floor(ok.length / 2)] * 100) / 100
}

/** how long the lyrics wait for the speaker now (ms) */
export function liveDelayMs(s: Pick<Cast, 'live' | 'device' | 'delay' | 'nudge'> = get()): number {
  return s.live && s.device ? Math.max(0, Math.round(s.delay * 1000) + s.nudge) : 0
}

export function setCastNudge(ms: number) {
  const nudge = Math.max(-3000, Math.min(3000, Math.round(ms / 50) * 50))
  save(NUDGE_KEY, String(nudge))
  set({ nudge })
}
export function setMutePc(on: boolean) {
  save(MUTE_KEY, on ? '1' : '0')
  set({ mutePc: on })
  if (on && get().live && get().device) void window.hibiq?.castPcMute?.(on)?.then((ok) => ok === false && muteFailed())
  else if (get().live && get().device) void window.hibiq?.castPcMute?.(on)
}
/** the PC could not be muted: the switch goes back off, with a plain word */
function muteFailed() {
  save(MUTE_KEY, '0')
  set({ mutePc: false })
  showToast(`Could not mute this ${COMPUTER}.`)
}

/** send HibiQ's own sound to `device`, live, until stopped */
export async function startLive(device: CastDevice, now: { title: string; artist: string }) {
  const shell = window.hibiq
  if (!shell?.castLive) return
  release()
  if (get().device) window.hibiq?.castCmd?.('stop')
  const mine = ++run
  const samples: number[] = []
  set({ device, live: true, delay: 0, state: 'connecting', error: null, capture: '' })
  const heard = (r: CastReport) => {
    if (mine !== run) return
    if (typeof r.volume === 'number') set({ volume: r.volume })
    if (r.muteFailed) muteFailed()
    const cap = r.capture ?? r.mode
    if (cap === 'app' || cap === 'pc') set({ capture: cap })
    if (!r.state) return
    if (r.state === 'off' || r.state === 'error') {
      stopCast(false)
      if (r.error) set({ error: r.error })
      return showToast(r.error ?? `Stopped on ${device.name}`)
    }
    if (get().state === 'connecting' && r.state === 'playing') showToast(`Playing on ${device.name}`)
    if (r.state === 'playing' && typeof r.at === 'number' && typeof r.served === 'number' && r.at > 0) {
      samples.push(r.served - r.at)
      if (samples.length > 7) samples.shift()
      set({ delay: delayFrom(samples) })
    }
    set({ state: r.state === 'ended' ? 'buffering' : r.state })
  }
  try {
    await shell.castLive(device.id, { ...now, mute: get().mutePc }, heard)
  } catch (e) {
    heard({ state: 'error', error: typeof e === 'string' && /\s/.test(e) && e !== 'bad request' ? e : 'The sound could not be sent to the speaker.' })
  }
}

export function castVolume(v: number) {
  set({ volume: v })
  window.hibiq?.castCmd?.('volume', v)
}

/** the main page was reloaded while a speaker played: nothing here knows about it any more, so end it.
 *  The mini player and the windows on other displays load this too, and must not. */
if (typeof window !== 'undefined' && location.hash !== '#mini' && !new URLSearchParams(location.search).has('display')) window.hibiq?.castCmd?.('stop')
