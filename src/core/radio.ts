import { create } from 'zustand'

/**
 * Local radio for Drive & Listen: one audio element for the whole app, so it can never be left
 * playing by a style that has gone away. It is off unless the listener turns it on, it follows the
 * song (pauses with it, resumes with it), and a dead stream fails over to the city's next station.
 */
export interface Station { n: string; u: string }
type Status = 'off' | 'loading' | 'playing' | 'paused' | 'error'

interface RadioState {
  status: Status
  station: Station | null
  city: string
  volume: number
}
export const useRadio = create<RadioState>(() => ({ status: 'off', station: null, city: '', volume: 0.25 }))

let audio: HTMLAudioElement | null = null
let list: Station[] = []
let idx = 0
let wantPlaying = true
let token = 0

const el = () => {
  if (!audio) {
    audio = new Audio()
    audio.preload = 'none'
    audio.addEventListener('playing', () => useRadio.setState({ status: 'playing' }))
    audio.addEventListener('error', () => failover())
    audio.addEventListener('stalled', () => window.setTimeout(() => audio && audio.readyState < 3 && useRadio.getState().status === 'loading' && failover(), 8000))
  }
  return audio
}

function tune() {
  const a = el()
  const st = list[idx]
  if (!st) return useRadio.setState({ status: 'error' })
  const my = ++token
  useRadio.setState({ status: 'loading', station: st })
  a.src = st.u
  a.volume = useRadio.getState().volume
  if (!wantPlaying) return useRadio.setState({ status: 'paused' })
  a.play().catch(() => my === token && failover())
  // a stream that never starts counts as dead
  window.setTimeout(() => my === token && useRadio.getState().status === 'loading' && failover(), 10_000)
}

function failover() {
  if (useRadio.getState().status === 'off') return
  if (++idx < list.length) tune()
  else {
    stopAudio()
    useRadio.setState({ status: 'error' })
  }
}

function stopAudio() {
  token++
  if (!audio) return
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
}

/** turn the radio on for a city's stations */
export function radioOn(city: string, stations: Station[]) {
  list = stations
  idx = 0
  useRadio.setState({ city })
  tune()
}

/** turn it off completely: the stream is dropped, nothing keeps downloading */
export function radioOff() {
  stopAudio()
  list = []
  useRadio.setState({ status: 'off', station: null })
}

export const radioIsOn = () => useRadio.getState().status !== 'off'

/** follow the song: a paused song pauses the radio, playing resumes it */
export function radioFollow(playing: boolean) {
  wantPlaying = playing
  const s = useRadio.getState().status
  if (s === 'off' || s === 'error' || !audio) return
  if (!playing && !audio.paused) {
    audio.pause()
    useRadio.setState({ status: 'paused' })
  } else if (playing && audio.paused && audio.src) {
    useRadio.setState({ status: 'loading' })
    audio.play().catch(() => failover())
  }
}

export function radioVolume(v: number) {
  useRadio.setState({ volume: v })
  if (audio) audio.volume = v
}

if (import.meta.env.DEV) (window as unknown as { __radio: unknown }).__radio = { useRadio, radioOn, radioOff }
