/**
 * The automix engine: watches what's playing, prepares the next version ahead of its cue, and
 * crossfades into it on one of two in-app YouTube players (decks). From a desktop player (e.g.
 * Spotify) it fades that player's own volume down through Windows, pauses it, then restores its
 * volume so nothing is left silent. After the first transition HibiQ itself is the source.
 */
import { create } from 'zustand'
import { clock } from './clock'
import { sendCommand } from './bridge'
import { History, cuePoint, nextUpWithin, kindOf, type MixTrack, type Resolver } from './automix'
import { analyze } from './lyrics/analysis'
import { loadLyrics } from './lyrics/lrclib'
import { externalTrack, startExternal } from './session'
import { within } from './util'
import { NOT_ON_MAC, noYouTube, useYouTube } from './noYouTube'
import { usePlayback } from '@/state/playback'
import type { Track } from './lyrics/types'

export interface Deck {
  load: (id: string, startSec: number) => Promise<void>
  play: () => void
  pause: () => void
  setVolume: (v: number) => void // 0..100
  time: () => number // seconds
  duration: () => number
  playing: () => boolean
  seek: (sec: number) => void
}

interface MixStore {
  on: boolean
  status: string
  next: MixTrack | null
  active: number // -1: an outside player; 0/1: a deck
  error: string | null
  set: (p: Partial<MixStore>) => void
}
export const useMix = create<MixStore>((set) => ({ on: false, status: 'Off', next: null, active: -1, error: null, set: (p) => set(p) }))
const ms = () => useMix.getState()

const LEAD_MS = 25_000 // start preparing this long before the cue
let decks: [Deck | null, Deck | null] = [null, null]
export const registerDecks = (a: Deck, b: Deck) => (decks = [a, b])

let resolver: Resolver | null = null
export const setResolver = (r: Resolver | null) => (resolver = r)

const history = new History(20)
let loop = 0
let prepared: { track: MixTrack; deck: number; ready: boolean } | null = null
let cueFor = ''
let cue = { at: Infinity, fade: 7000 }
let fading = false
let preparing = false // one preparation at a time: the network can take seconds
let current: { title: string; artist: string; isVersion: boolean; baseArtist?: string } | null = null

const ease = (x: number) => x * x * (3 - 2 * x)
const log = (m: string) => {
  const w = window as unknown as { __mixLog?: string[] }
  ;(w.__mixLog ??= []).push(`${Math.round(performance.now())} ${m}`)
}

function nowPlaying() {
  const pb = usePlayback.getState()
  const a = ms().active
  if (a >= 0 && decks[a]) {
    const d = decks[a]!
    return { id: pb.track?.id ?? '', pos: d.time() * 1000, dur: d.duration() * 1000, lyrics: pb.lyrics.status === 'ready' ? pb.lyrics.lyrics : null }
  }
  return { id: pb.track?.id ?? '', pos: clock.position(), dur: pb.track?.durationMs || 0, lyrics: pb.lyrics.status === 'ready' ? pb.lyrics.lyrics : null }
}

/** where the version should come in: its first chorus when it has synced lyrics, else after the intro */
async function entryPoint(t: MixTrack): Promise<number> {
  const track: Track = { id: `mix:${t.key}`, title: t.title, artist: t.artist, album: '', durationMs: t.durationMs }
  const res = await within(6000, loadLyrics(track).catch(() => null), null)
  if (res && res.status === 'ready') {
    const cues = analyze(res.lyrics)
    const i = cues.findIndex((c) => c.chorus)
    const l = res.lyrics.lines[i >= 0 ? i : 0]
    if (l) return Math.max(0, l.start / 1000 - 0.4)
  }
  return Math.min(30, (t.durationMs / 1000) * 0.15)
}

async function prepare() {
  if (!current || !resolver || preparing) return
  preparing = true
  try {
    await prepareOnce()
  } finally {
    preparing = false
  }
}

async function prepareOnce() {
  if (!current || !resolver) return
  const idle = ms().active === 0 ? 1 : 0
  const deck = decks[idle]
  if (!deck) return
  ms().set({ status: 'Finding a popular version…' })
  const t = await nextUpWithin(30_000, current, history)
  if (!t) return ms().set({ status: 'No popular version found; trying again next song' })
  prepared = { track: t, deck: idle, ready: false }
  ms().set({ next: t, status: `Up next: ${t.title}` })
  log(`picked ${t.title}`)
  try {
    const id = await resolver(t)
    log(`resolved ${id}`)
    if (!id) throw new Error('not on YouTube')
    const start = await entryPoint(t)
    log(`entry ${start.toFixed(1)}s`)
    await deck.load(id, start)
    log('loaded')
    deck.setVolume(0)
    deck.pause()
    if (prepared?.track.key === t.key) prepared.ready = true
  } catch (e) {
    prepared = null
    history.add(t) // don't try this one again
    log(`failed ${(e as Error).message}`)
    ms().set({ error: (e as Error).message, status: 'Skipped a version that would not load' })
  }
}

async function crossfade() {
  if (!prepared?.ready || fading) return
  fading = true
  const pb = usePlayback.getState()
  const from = ms().active
  const into = prepared.deck
  const t = prepared.track
  const incoming = decks[into]!
  const outgoing = from >= 0 ? decks[from] : null
  const desktopVol = pb.mode === 'desktop' ? (pb.media?.volume ?? 1) : null
  ms().set({ status: `Mixing into ${t.title}` })
  incoming.setVolume(0)
  incoming.play()
  const t0 = performance.now()
  await new Promise<void>((done) => {
    const step = () => {
      const f = Math.min(1, (performance.now() - t0) / cue.fade)
      incoming.setVolume(Math.round(ease(f) * 100))
      if (outgoing) outgoing.setVolume(Math.round((1 - ease(f)) * 100))
      else if (desktopVol !== null && Math.round(f * 20) !== Math.round((f - 0.016) * 20)) void sendCommand({ cmd: 'volume', value: desktopVol * (1 - ease(f)) })
      if (f < 1) next()
      else done()
    }
    // a timer, not animation frames: frames stop while the window is minimized and the fade must still finish
    const next = () => window.setTimeout(step, 30)
    next()
  })
  outgoing?.pause()
  if (desktopVol !== null) {
    await sendCommand({ cmd: 'pause' })
    window.setTimeout(() => void sendCommand({ cmd: 'volume', value: desktopVol }), 1200) // never leave the player silent
  }
  history.add(t)
  const track: Track = { id: `mix:${t.key}`, title: t.title, artist: t.artist, album: '', durationMs: t.durationMs }
  ms().set({ active: into, next: null, status: `Now: ${t.title}` })
  if (usePlayback.getState().mode !== 'mix') {
    startExternal({
      track,
      position: () => (decks[ms().active]?.time() ?? 0) * 1000,
      playing: () => decks[ms().active]?.playing() ?? false,
      toggle: () => {
        const d = decks[ms().active]
        if (d) (d.playing() ? d.pause() : d.play())
      },
      seek: (msPos) => decks[ms().active]?.seek(msPos / 1000),
    })
  } else externalTrack(track)
  current = { title: t.base, artist: t.artist, isVersion: kindOf(t.title) !== 'original', baseArtist: t.baseArtist }
  prepared = null
  fading = false
}

function tick() {
  if (!ms().on || fading) return
  const pb = usePlayback.getState()
  if (!pb.track || !clock.isPlaying()) return
  const np = nowPlaying()
  if (np.id !== cueFor) {
    cueFor = np.id
    cue = cuePoint(np.lyrics, np.dur || 200_000)
    if (ms().active < 0) current = { title: pb.track.title, artist: pb.track.artist, isVersion: kindOf(pb.track.title) !== 'original', baseArtist: pb.track.artist }
    prepared = null
  }
  if (!prepared && np.pos > cue.at - LEAD_MS) void prepare()
  if (prepared?.ready && np.pos >= cue.at) void crossfade()
}

export function setAutomix(on: boolean) {
  if (on && noYouTube()) return ms().set({ status: NOT_ON_MAC }) // on the switch too: the open menu covers the notice
  ms().set({ on, status: on ? (resolver ? 'Listening for the next cue' : 'Add a YouTube API key to start') : 'Off', error: null })
  clearInterval(loop)
  if (on) loop = window.setInterval(tick, 250)
}

useYouTube.subscribe((s) => {
  if (!s.off || !ms().on) return
  setAutomix(false)
  ms().set({ status: NOT_ON_MAC })
})

/** testing / impatience: transition at the next possible moment */
export function mixNow() {
  cue = { at: 0, fade: cue.fade }
  if (!prepared) void prepare()
}
