/**
 * DJMIZ on the listener's own music. They pick a folder once; it is read again at every start, each song
 * is listened to in the background (core/songFacts) and what was learnt is kept, never the audio. Two
 * decks play it. These files have samples, so everything YouTube's player refuses works here: the next
 * song's speed is matched exactly without changing its pitch, the two are laid bar on bar, the bass is
 * handed over in one go, and songs that cannot meet leave through a filter and an echo.
 */
import { create } from 'zustand'
import { calm } from '@/core/calm'
import { useCast } from '@/core/cast'
import { beatError, gains } from '@/core/djmix'
import { clash, pairFit } from '@/core/djfit'
import type { Move } from '@/core/djplan'
import { createFolder } from '@/core/folder'
import { MAC } from '@/core/platform'
import { hushOthers } from '@/core/hush'
import type { Track } from '@/core/lyrics/types'
import { context, logMix } from '@/core/mixLayers'
import { externalSource, externalTrack, hashId, nameParts, startExternal, stopSession, type ExternalSource } from '@/core/session'
import { LEAD, laterStart, mixFiles, type Facts, type FileMix } from '@/core/songFacts'
import { useSettings } from '@/state/settings'
import { showToast } from '@/state/toast'
import { djOn, usePlayer } from './player'

const AUDIO = /\.(mp3|m4a|aac|flac|wav|ogg|opus|webm)$/i
export const useMusicFolder = createFolder('music', 'hibiq-music', AUDIO, { max: 3000, deep: true })

export interface Song { id: string; title: string; artist: string; file: File; facts?: Facts | null }
interface Files {
  songs: Song[]
  /** songs listened to so far */
  known: number
  now: Song | null
  next: Song | null
  why: string
  blending: boolean
}
export const useFiles = create<Files>(() => ({ songs: [], known: 0, now: null, next: null, why: '', blending: false }))
const set = useFiles.setState
const get = useFiles.getState

/* ---------------- the library ---------------- */

const FACTS_KEY = 'hibiq.songfacts'
const RATE = 22050
/** longer files are not listened to: their samples would take too much memory */
const MAX_S = 12 * 60
let facts: Record<string, Facts | null> = {}
try {
  facts = JSON.parse(localStorage.getItem(FACTS_KEY) ?? '{}') as typeof facts
} catch {
  /* learnt again */
}

async function listen(file: File): Promise<Facts | null> {
  // about 1 MB a minute for the smallest common files: this keeps hour-long mixes out before decoding
  if (file.size > 150e6) return null
  const b = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer())
  if (b.duration > MAX_S || b.duration < 20) return null
  const l = b.getChannelData(0)
  const r = b.getChannelData(b.numberOfChannels > 1 ? 1 : 0)
  const mono = new Float32Array(l.length)
  for (let i = 0; i < mono.length; i++) mono[i] = (l[i] + r[i]) / 2
  const w = new Worker(new URL('../../core/songFacts.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise<Facts>((res, rej) => {
      w.onmessage = (e: MessageEvent<Facts>) => res(e.data)
      w.onerror = () => rej(new Error('worker'))
      w.postMessage({ x: mono, rate: RATE }, [mono.buffer])
    })
  } finally {
    w.terminate()
  }
}

let round = 0
async function readFolder(files: File[]) {
  const mine = ++round
  const songs = files.map((file): Song => {
    const id = hashId(`${file.name}|${file.size}|${file.lastModified}`)
    return { id, ...nameParts(file), file, facts: facts[id] }
  })
  set({ songs, known: songs.filter((s) => s.facts !== undefined).length })
  // one at a time with a rest between, so that the music and the picture stay smooth
  for (const s of songs) {
    if (mine !== round) return
    if (s.facts !== undefined) continue
    // on a low battery the library waits
    while (calm() && mine === round) await new Promise((r) => setTimeout(r, 15_000))
    if (mine !== round) return
    s.facts = facts[s.id] = await listen(s.file).catch(() => null)
    set({ known: get().known + 1 })
    try {
      localStorage.setItem(FACTS_KEY, JSON.stringify(facts))
    } catch {
      /* full: learnt again next time */
    }
    await new Promise((r) => setTimeout(r, 400))
  }
}
useMusicFolder.subscribe((s, was) => s.files !== was.files && void readFolder(s.files))
// the folder chosen before is read again on its own, once the app has settled
if (MAC) window.setTimeout(() => void useMusicFolder.getState().load(), 8000)

/** songs by title or artist; every word has to be there */
export function findSongs(q: string, songs = get().songs): Song[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  return songs.filter((s) => words.every((w) => `${s.artist} ${s.title}`.toLowerCase().includes(w)))
}

const played: string[] = []
/** the song that follows `a` best, by energy, tempo and key; one of the best three, so nights differ */
export function bestNext(a: Song, songs: Song[], heard: string[] = [], rnd: () => number = Math.random): { song: Song; why: string } | null {
  const rested = songs.filter((s) => s.id !== a.id && !heard.slice(-Math.min(50, songs.length >> 1)).includes(s.id))
  const traits = (s: Song) => ({ bpm: s.facts?.bpm ?? 0, key: s.facts?.key, energy: s.facts?.energy })
  const top = rested
    .map((song) => ({ song, ...pairFit(traits(a), traits(song)) }))
    .map((p) => ({ ...p, score: p.score * (p.song.artist === a.artist && a.artist !== 'Local file' ? 0.7 : 1) }))
    .sort((x, y) => y.score - x.score)
    .slice(0, 3)
  const p = top[Math.min(top.length - 1, Math.floor(rnd() * top.length))]
  return p ? { song: p.song, why: p.why.slice(0, 2).join(', ') } : null
}

/* ---------------- the decks ---------------- */

interface Deck { el: HTMLAudioElement; bass: BiquadFilterNode; cut: BiquadFilterNode; gain: GainNode; send: GainNode; echo: DelayNode; url: string; song: Song | null }
let decks: [Deck, Deck] | null = null
let live = 0
let master: GainNode | null = null
let source: ExternalSource | null = null
let mix: (FileMix & { started: boolean; swapped: boolean; handed: boolean; placed: boolean }) | null = null
/** the new song goes back to its own speed over this long (ms) */
const EASE = 8000
let easing: { from: number; at: number } | null = null

function makeDeck(c: AudioContext, out: AudioNode): Deck {
  const el = new Audio()
  el.preservesPitch = true
  const bass = c.createBiquadFilter()
  bass.type = 'lowshelf'
  bass.frequency.value = 220
  const cut = c.createBiquadFilter()
  cut.type = 'highpass'
  cut.frequency.value = 10
  const gain = c.createGain()
  const send = c.createGain()
  send.gain.value = 0
  const echo = c.createDelay(2)
  const back = c.createGain()
  back.gain.value = 0.5
  c.createMediaElementSource(el).connect(bass).connect(cut).connect(gain).connect(out)
  cut.connect(send).connect(echo).connect(out)
  echo.connect(back).connect(echo)
  return { el, bass, cut, gain, send, echo, url: '', song: null }
}
const A = () => decks![live]
const B = () => decks![1 - live]
const glide = (p: AudioParam, v: number, s = 0.02) => p.setTargetAtTime(v, context()!.currentTime, s)

function put(d: Deck, song: Song | null) {
  d.el.pause()
  if (d.url) URL.revokeObjectURL(d.url)
  d.song = song
  d.url = song ? URL.createObjectURL(song.file) : ''
  if (song) d.el.src = d.url
  else d.el.removeAttribute('src')
  d.el.playbackRate = 1
  glide(d.bass.gain, 0)
  glide(d.cut.frequency, 10)
  glide(d.send.gain, 0, 0.4)
}
const trackOf = (s: Song, ms = 0): Track => ({ id: s.id, title: s.title, artist: s.artist, album: '', durationMs: s.facts?.ms ?? ms })

/** choose what follows and get it ready */
function lineUp() {
  mix = null
  const a = A().song
  const p = a && bestNext(a, get().songs, played)
  set({ next: p?.song ?? null, why: p?.why ?? '' })
  put(B(), p?.song ?? null)
}
/** only soft fades are switched on; the other moves belong to the YouTube decks */
const softOnly = (m: Move[]) => m.length === 1 && m[0] === 'fade'
function planMix() {
  const a = A().song?.facts
  const b = B().song?.facts
  if (!a || !b || !djOn()) return
  mix = { ...mixFiles(a, b, clash(a.key, b.key) ? 4 : 8, softOnly(useSettings.getState().mixMoves)), started: false, swapped: false, handed: false, placed: false }
  B().el.currentTime = Math.max(0, mix.enter - runUp(mix) * mix.rate) / 1000
}
/** a soft fade needs no moving onto the beat: it starts when it is heard */
const runUp = (m: FileMix) => (m.soft ? 0 : LEAD)
// switched off, or to soft fades only: what was planned no longer holds
useSettings.subscribe((s, was) => {
  if (!source || (s.djMix === was.djMix && softOnly(s.mixMoves) === softOnly(was.mixMoves))) return
  settle()
  mix = null
})

export async function playSong(song: Song) {
  const c = context()
  if (!c) return
  if (!decks) {
    master = c.createGain()
    master.connect(c.destination)
    decks = [makeDeck(c, master), makeDeck(c, master)]
    // a file that cannot be played must not end the music
    let misses = 0
    for (const d of decks) {
      d.el.onplaying = () => (misses = 0)
      d.el.onerror = () => {
        if (!d.song || d !== A()) return
        if (++misses < 4) return void next()
        misses = 0
        showToast('These files could not be played. Is their drive still connected?')
      }
    }
  }
  if (!source || externalSource() !== source) {
    hushOthers()
    stopSession(true)
    source = {
      track: trackOf(song),
      position: () => A().el.currentTime * 1000,
      playing: () => !A().el.paused,
      toggle,
      seek: (ms) => {
        settle()
        mix = null
        A().el.currentTime = ms / 1000
      },
    }
    startExternal(source)
  } else externalTrack(trackOf(song))
  settle()
  easing = null
  put(A(), song)
  glide(A().gain.gain, 1)
  glide(B().gain.gain, 0)
  volume()
  played.push(song.id)
  set({ now: song })
  lineUp()
  await A().el.play().catch(() => {})
}
export async function next() {
  const s = get().next
  if (s) await playSong(s)
}
function toggle() {
  settle()
  if (A().el.paused) void A().el.play().catch(() => {})
  else A().el.pause()
}
/** leave a blend that was interrupted: the song that owns the screen is the one that plays on */
function settle() {
  if (!decks || !mix?.started) return
  mix = null
  easing = null
  B().el.pause()
  glide(B().gain.gain, 0)
  A().el.playbackRate = 1
  glide(A().gain.gain, 1)
  glide(A().bass.gain, 0)
  glide(A().cut.frequency, 10)
  glide(A().send.gain, 0)
  set({ blending: false })
  if (B().song?.id !== get().next?.id) lineUp()
}
function stop() {
  source = null
  mix = null
  easing = null
  for (const d of decks ?? []) put(d, null)
  set({ now: null, next: null, blending: false })
}
const volume = () => master && glide(master.gain, usePlayer.getState().volume / 100)
usePlayer.subscribe((s, was) => s.volume !== was.volume && volume())

const TICK = 25
if (MAC) window.setInterval(() => {
  if (!source || !decks) return
  if (externalSource() !== source) return stop()
  const a = A().el
  const pos = a.currentTime * 1000
  if (easing) {
    const x = Math.min(1, (performance.now() - easing.at) / EASE)
    a.playbackRate = easing.from + (1 - easing.from) * x
    if (x === 1) easing = null
  }
  if (a.ended && !mix?.started) return void next()
  if (a.paused) return
  if (!mix) {
    if (B().song && B().el.readyState >= 1) planMix()
    return
  }
  const b = B().el
  // no room left for it (a jump to the end): the next song follows plainly
  let t = pos - mix.at
  if (!mix.started) {
    if (mix.matched && t > 200 - LEAD) {
      const at = laterStart(mix, pos, a.duration * 1000)
      if (at === null) return
      mix.at = at
      t = pos - at
    }
    if (t < -runUp(mix) || t > mix.fade / 2) return
    if (useCast.getState().device) return
    mix.started = true
    b.playbackRate = mix.rate
    B().gain.gain.value = 0
    B().echo.delayTime.value = A().echo.delayTime.value = Math.min(1.9, mix.beat ? (mix.beat * 0.75) / 1000 : 0.35)
    if (mix.matched) glide(B().bass.gain, -24)
    void b.play().catch(() => settle())
    return
  }
  blendStep(mix, t)
}, TICK)

/** how far the new song's bar runs ahead of the old one's (real ms) */
function barError(m: FileMix) {
  const [fa, fb] = [A().song!.facts!, B().song!.facts!]
  const four = 4 * m.beat
  return beatError({ pos: A().el.currentTime * 1000, phase: fa.outBar, beat: four, rate: 1 }, { pos: B().el.currentTime * 1000, phase: fb.inBar, beat: four * m.rate, rate: m.rate }).ahead
}

function blendStep(m: NonNullable<typeof mix>, t: number) {
  const [out, inc] = m.handed ? [B(), A()] : [A(), B()]
  if (m.matched && !m.handed && !m.placed) {
    // steer by speed while nobody hears it; a jump would land less exactly
    const off = barError(m)
    if (t > -LEAD + 300) inc.el.playbackRate = m.rate * (1 - Math.max(-0.12, Math.min(0.12, off / 400)))
    if (t >= -60) {
      m.placed = true
      inc.el.playbackRate = m.rate
      logMix('file-blend', { matched: true, offBeat: +off.toFixed(1), rate: +m.rate.toFixed(4), fade: Math.round(m.fade) })
    }
  }
  // a tempo read a hair wrong would drift: half a per cent of speed holds it, and nobody hears that
  if (m.matched && !m.handed && m.placed) {
    const r = m.rate * (1 - Math.max(-0.005, Math.min(0.005, barError(m) / 3000)))
    if (Math.abs(r - inc.el.playbackRate) > 0.001) inc.el.playbackRate = r
  }
  if (t < 0) return
  if (!get().blending) set({ blending: true })
  const x = Math.min(1, t / m.fade)
  if (m.matched) {
    // the bass belongs to one song at a time and changes hands on a bar
    glide(inc.gain.gain, gains(x).in)
    glide(out.gain.gain, gains(x).out)
    if (!m.swapped && x >= 0.5) {
      m.swapped = true
      glide(out.bass.gain, -24, 0.03)
      glide(inc.bass.gain, 0, 0.03)
      logMix('bass-swap', { t: Math.round(t) })
    }
  } else if (m.soft) {
    glide(inc.gain.gain, gains(x).in)
    glide(out.gain.gain, gains(x).out)
  } else {
    glide(out.cut.frequency, 10 * 90 ** x)
    if (x > 0.5) glide(out.send.gain, 0.7)
    if (x >= 1) glide(out.gain.gain, 0, 0.01)
    if (x >= 1) glide(inc.gain.gain, 1, 0.01)
    // it started early to be ready: heard from its first bar
    if (x >= 1) inc.el.currentTime = m.enter / 1000
  }
  if (!m.handed && x >= (m.matched || m.soft ? 0.5 : 1)) {
    m.handed = true
    live = 1 - live
    const song = A().song!
    played.push(song.id)
    set({ now: song })
    externalTrack(trackOf(song))
    // the clock is now read from the new song: count on from here on its own time
    m.at = A().el.currentTime * 1000 - t
  }
  if (x < 1) return
  mix = null
  set({ blending: false })
  if (m.rate !== 1) easing = { from: m.rate, at: performance.now() }
  // the echo rings on after the old song stops
  B().el.pause()
  glide(B().gain.gain, 0)
  window.setTimeout(() => !mix && source && lineUp(), 2500)
}

declare global {
  interface Window {
    /** tests: the file decks and library */
    __hibiqFiles?: unknown
  }
}
window.__hibiqFiles = { state: get, folder: useMusicFolder, playSong, toggle, seek: (ms: number) => source?.seek(ms), mix: () => mix, decks: () => decks?.map((d) => ({ t: d.el.currentTime, rate: d.el.playbackRate, paused: d.el.paused, gain: d.gain.gain.value, bass: d.bass.gain.value, song: d.song?.title })), barError: () => mix && barError(mix) }
