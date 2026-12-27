/**
 * Listen together: rooms joined by a 6-character code.
 *
 * Transport: peer-to-peer WebRTC data channels (PeerJS). The free public PeerJS server only
 * introduces the devices; after that the room's state flows directly between them, encrypted.
 * The room lives on the host: when the owner closes it, the code is gone.
 *
 * Sync (see docs/sync.md and src/core/sync.ts): the host owns a timeline (song position at a host
 * time). Members measure their clock offset to the host NTP-style and follow the timeline with
 * rate nudges, never pausing for drift; the host's own player follows it the same way, so whoever
 * buffers catches up alone while the room plays on. New songs and resumes are scheduled starts:
 * everyone preloads, then starts at the same host time. Dropped members reconnect on their own.
 *
 * Playback: everyone plays the song on their OWN player at their own volume, in their own style.
 * Songs from HibiQ's in-app player carry their video, so members on the in-app player follow track
 * changes by themselves; others get one-click links to open the song.
 *
 * Roles: the owner can promote, demote and kick. Admins (and members, when the owner allows it)
 * control playback. Anyone can vote to skip; mix songs anyone can skip. Only a display name, a
 * hamster avatar and a few recent song titles (for the mix) are shared.
 */
import type { DataConnection, Peer as PeerT } from 'peerjs'
import { create } from 'zustand'
import { clock } from './clock'
import { noYouTube, useYouTube, youTubeOff } from './noYouTube'
import { sendCommand } from './bridge'
import { MAC_APP } from './platform'
import { externalSource, startExternal, stopSession } from './session'
import { Follower, OffsetEstimator, manualChange, targetAt, type Caps, type Local, type Timeline } from './sync'
import { setTasteSource } from './endless'
import { seeds as tasteSeeds } from './taste'
import { isBackdrop, isHamster, type Backdrop } from './avatars'
import type { Seed } from './automix'
import { usePlayback } from '@/state/playback'
import { useHistory } from '@/state/history'
import { showToast } from '@/state/toast'
import { current as inAppCurrent, letGo, next as inAppNext, pause as inAppPause, play as inAppPlay, playNow, preload, prev as inAppPrev, setRoomHooks, upNext, usePlayer } from '@/ui/search/player'
import type { SearchItem } from './ytsearch'
import { clearWalkers, setWalker, takeWalkers, walkersToSend, type Walk } from './walkers'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I: easy to read aloud
const PREFIX = 'glow-lyrics-room-'
const START_LEAD_MS = 1200 // scheduled starts: this far ahead, so everyone has the song ready
const RESUME_LEAD_MS = 350
const TICK_MS = 100
const REACTIONS = ['🔥', '❤️', '😂', '🙌', '😮'] as const

export type Role = 'owner' | 'admin' | 'member'
export interface Profile {
  name: string
  hamster: string
  backdrop: Backdrop
}
export interface Member extends Profile {
  id: string
  role: Role
}
export interface RoomTrack {
  title: string
  artist: string
  durationMs: number
  videoId?: string // set when it plays in HibiQ's in-app player: members' in-app players follow it
  thumb?: string
  mix?: boolean
}
/** what members see of the timeline (kept for the UI and older callers) */
export interface RoomState {
  track: RoomTrack | null
  playing: boolean
  pos: number
  at: number
}
export interface Request {
  id: string
  from: string
  title: string
  artist: string
}
export interface Reaction {
  id: string
  from: string // member id
  emoji: string
  at: number // local ms, for fading out
}
export interface QueueItem {
  title: string
  artist: string
  mix?: boolean
}
type Ctl = { cmd: 'play' | 'pause' | 'toggle' | 'next' | 'prev' } | { cmd: 'seek'; ms: number }
/** a comment posted in the room's Reel comments; the host stamps the author, so names can't be faked */
export interface RoomComment {
  id: string
  authorId: string
  author: string
  song: string
  thread: number
  to: string
  text: string
  at: number
  /** the line that was being sung */
  line?: number
}
export interface Feed {
  comments: RoomComment[]
  likes: Record<string, string[]>
}
export const songKey = (t: { title: string; artist: string } | null | undefined) => (t ? `${t.title.toLowerCase()}|${t.artist.toLowerCase()}` : '')
type Msg =
  | { t: 'hello'; profile: Profile; token: string; taste: Seed[] }
  | { t: 'welcome'; you: string; members: Member[]; tl: Timeline; track: RoomTrack | null; next: RoomTrack | null; queue: QueueItem[]; open: boolean; requests: Request[]; feed: Feed; votes: string[]; /** this host confirms what it gets, so it may be sent twice */ confirms?: boolean }
  | { t: 'members'; members: Member[] }
  | { t: 'tl'; tl: Timeline; track: RoomTrack | null }
  | { t: 'next'; track: RoomTrack | null }
  | { t: 'queue'; queue: QueueItem[] }
  | { t: 'open'; open: boolean }
  | { t: 'requests'; requests: Request[] }
  | { t: 'ping'; id: number; t0: number }
  | { t: 'pong'; id: number; t0: number; host: number }
  | { t: 'control'; ctl: Ctl }
  | { t: 'request'; title: string; artist: string; id?: string }
  | { t: 'approve'; id: string }
  | { t: 'decline'; id: string }
  | { t: 'got'; id: string } // the host has it: no need to send it again
  | { t: 'kicked' }
  | { t: 'closed'; locked?: boolean; full?: boolean; moved?: boolean }
  | { t: 'comment'; song: string; thread: number; to: string; text: string; line?: number; id?: string }
  | { t: 'like'; key: string; on: boolean; id?: string }
  | { t: 'profile'; profile: Profile; taste?: Seed[] }
  | { t: 'feed'; feed: Feed }
  | { t: 'react'; emoji: string }
  | { t: 'reaction'; from: string; emoji: string; id: string }
  | { t: 'vote'; on: boolean }
  | { t: 'votes'; votes: string[] }
  | { t: 'walk'; p: Walk | null } // Vespera: where I stand, null when I leave it (older versions ignore both)
  | { t: 'walkers'; list: [string, Walk][] }

interface RoomStore {
  status: 'idle' | 'connecting' | 'live' | 'reconnecting' | 'error'
  error: string | null
  code: string | null
  me: string | null
  role: Role | null
  members: Member[]
  state: RoomState | null
  open: boolean
  locked: boolean // host: nobody new gets in
  requests: Request[]
  mismatch: RoomTrack | null // room song differs from what this member is playing
  driftMs: number | null
  rate: number
  feed: Feed
  reactions: Reaction[]
  votes: string[] // member ids voting to skip the current song
  queue: QueueItem[] // what's up next in the room (the host's queue)
  set: (p: Partial<RoomStore>) => void
}
const EMPTY_FEED: Feed = { comments: [], likes: {} }
const IDLE = { status: 'idle' as const, code: null, me: null, role: null, members: [], state: null, requests: [], mismatch: null, driftMs: null, rate: 1, error: null, open: false, locked: false, feed: EMPTY_FEED, reactions: [], votes: [], queue: [] }
export const useRoom = create<RoomStore>((set) => ({ ...IDLE, set: (p) => set(p) }))
const rs = () => useRoom.getState()
/** in a room, also for the moment the line is down */
export const inRoom = (r: { status: string }) => r.status === 'live' || r.status === 'reconnecting'
const live = () => inRoom(rs())

/** may this client control playback right now? (always true outside a room) */
export function canControl() {
  const s = rs()
  if (!live()) return true
  return s.role === 'owner' || s.role === 'admin' || s.open
}

/** a title or name as every service writes it: no accents, guests, brackets or "- Remastered 2009" */
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]|\(.*?\)|\[.*?\]|\s(feat|ft)\..*$|\s-\s[^-]*\bremaster(ed)?\b.*$/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export const sameSong = (a: { title: string; artist: string } | null | undefined, b: { title: string; artist: string } | null | undefined) =>
  !!a && !!b && norm(a.title) === norm(b.title) && (norm(a.artist).includes(norm(b.artist).split(' ')[0] ?? '') || norm(b.artist).includes(norm(a.artist).split(' ')[0] ?? ''))

export function newCode() {
  const r = crypto.getRandomValues(new Uint32Array(6))
  return Array.from(r, (n) => ALPHABET[n % ALPHABET.length]).join('')
}
/** the code in whatever was typed or pasted: "abc-def", with spaces, or at the end of a link */
export const codeFrom = (text: string) => (text.trim().split(/[/#=:]/).pop() ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
export const validCode = (c: string) => new RegExp(`^[${ALPHABET}]{6}$`).test(c)

const cleanProfile = (p: Partial<Profile> | undefined, fallback: string): Profile => ({
  name: String(p?.name || fallback).trim().slice(0, 24) || fallback,
  hamster: isHamster(p?.hamster) ? p.hamster : 'blank',
  backdrop: isBackdrop(p?.backdrop) ? p.backdrop : 'sunny',
})
const cleanTaste = (t: unknown): Seed[] =>
  Array.isArray(t) ? t.slice(0, 8).filter((x) => x && typeof x.title === 'string' && typeof x.artist === 'string').map((x: Seed) => ({ title: x.title.slice(0, 120), artist: x.artist.slice(0, 120) })) : []

/* ---------------- nothing that arrives over the network is trusted ---------------- */

const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '')
const num = (x: unknown) => (Number.isFinite(x) ? (x as number) : 0)
/** a list of objects, at most `max` of them */
const list = <T>(x: unknown, max: number, each: (o: T) => T): T[] => (Array.isArray(x) ? x.slice(0, max).filter((o) => o && typeof o === 'object').map(each) : [])
const strings = (x: unknown, max: number): string[] => (Array.isArray(x) ? x.filter((s) => typeof s === 'string').slice(0, max) : [])

const CMDS = ['play', 'pause', 'toggle', 'next', 'prev', 'seek']
function cleanCtl(c: Ctl | undefined): Ctl | null {
  if (!c || !CMDS.includes(c.cmd)) return null
  if (c.cmd !== 'seek') return { cmd: c.cmd }
  return Number.isFinite(c.ms) ? { cmd: 'seek', ms: Math.max(0, Math.min(c.ms, roomTrack?.durationMs || Infinity)) } : null
}
const cleanTrack = (t: RoomTrack | null | undefined): RoomTrack | null =>
  t && typeof t === 'object'
    ? {
        title: str(t.title, 300),
        artist: str(t.artist, 300),
        durationMs: Math.max(0, num(t.durationMs)),
        ...(/^[\w-]{11}$/.test(str(t.videoId, 20)) ? { videoId: t.videoId, mix: !!t.mix } : {}),
        ...(str(t.thumb, 600).startsWith('https://') ? { thumb: t.thumb } : {}),
      }
    : null
const cleanTl = (t: Timeline): Timeline => ({ seq: num(t?.seq), pos: Math.max(0, num(t?.pos)), at: num(t?.at), playing: !!t?.playing })
const cleanMembers = (l: unknown) => list<Member>(l, 32, (m) => ({ ...cleanProfile(m, 'Guest'), id: str(m.id, 80), role: m.role === 'owner' || m.role === 'admin' ? m.role : 'member' }))
const cleanQueue = (l: unknown) => list<QueueItem>(l, 20, (q) => ({ title: str(q.title, 300), artist: str(q.artist, 300), mix: !!q.mix }))
const cleanRequests = (l: unknown) => list<Request>(l, 20, (r) => ({ id: str(r.id, 60), from: str(r.from, 24), title: str(r.title, 120), artist: str(r.artist, 120) }))
const cleanFeed = (f: Feed | undefined): Feed => ({
  comments: list<RoomComment>(f?.comments, 300, (c) => ({ id: str(c.id, 60), authorId: str(c.authorId, 80), author: str(c.author, 24), song: str(c.song, 300), thread: num(c.thread), to: str(c.to, 40), text: str(c.text, 200), at: num(c.at), ...(typeof c.line === 'number' ? { line: num(c.line) } : {}) })),
  likes: Object.fromEntries(Object.entries(f?.likes ?? {}).slice(0, MAX_LIKES).map(([k, v]) => [k, strings(v, 32)])),
})
const MAX_LIKES = 500

/** your last few songs, for the room's mix */
// your favourites from this PC first (likes, songs you searched for), then what you played lately
const myTaste = (): Seed[] => {
  const out = [...tasteSeeds(4), ...useHistory.getState().list.slice(0, 6).map((t) => ({ title: t.title, artist: t.artist }))]
  return out.filter((x, i) => out.findIndex((y) => y.title === x.title && y.artist === x.artist) === i).slice(0, 8)
}

/* ---------------- the local player, whatever it is ---------------- */

let audioEl: HTMLAudioElement | undefined
export const attachAudio = (el: HTMLAudioElement | null) => (audioEl = el ?? undefined)

interface Adapter {
  caps: Caps
  read: () => Local
  seek: (ms: number) => void
  play: () => void
  pause: () => void
  rate: (r: number) => void
}
/** HibiQ's own clock (the demo, lyrics-only files): it takes any rate */
const clockAdapter: Adapter = {
  caps: { rate: 'fine', seekLead: 0, startLead: 0 },
  read: () => ({ pos: clock.position(), playing: clock.isPlaying(), buffering: false }),
  seek: (ms) => clock.sync(Math.max(0, ms), clock.isPlaying(), performance.now(), true),
  play: () => {
    clock.sync(clock.position(), true, performance.now(), true)
    usePlayback.getState().set({ playing: true })
  },
  pause: () => {
    clock.sync(clock.position(), false, performance.now(), true)
    usePlayback.getState().set({ playing: false })
  },
  rate: (r) => clock.setRate(r),
}
function adapter(): Adapter | null {
  const pb = usePlayback.getState()
  if (pb.mode === 'demo') return clockAdapter
  if (pb.mode === 'local') {
    const el = audioEl
    if (!el?.src) return clockAdapter
    return {
      caps: { rate: 'fine', seekLead: 40, startLead: 30 },
      read: () => ({ pos: el.currentTime * 1000, playing: !el.paused && !el.ended, buffering: !el.paused && el.readyState < 3 }),
      seek: (ms) => void (el.currentTime = Math.max(0, ms / 1000)),
      play: () => void el.play().catch(() => {}),
      pause: () => el.pause(),
      rate: (r) => {
        el.playbackRate = r
        clock.setRate(r)
      },
    }
  }
  if (pb.mode === 'mix') {
    const ext = externalSource()
    if (!ext) return null
    return {
      caps: ext.silent ? { rate: 'fine', seekLead: 0, startLead: 0 } : { rate: ext.setRate ? 'steps' : 'none', seekLead: 300, startLead: 150 },
      read: () => ({ pos: ext.position(), playing: ext.playing(), buffering: !!ext.buffering?.() }),
      seek: (ms) => ext.seek(Math.max(0, ms)),
      play: () => (inAppCurrent() ? inAppPlay() : !ext.playing() && ext.toggle()),
      pause: () => (inAppCurrent() ? inAppPause() : ext.playing() && ext.toggle()),
      rate: (r) => ext.setRate?.(r),
    }
  }
  if (pb.mode === 'desktop') {
    const c = pb.media?.controls ?? {}
    return {
      caps: { rate: 'none', seekLead: 250, startLead: 200 },
      read: () => ({ pos: clock.position(), playing: clock.isPlaying(), buffering: false }),
      seek: (ms) => c.seek && void sendCommand({ cmd: 'seek', ms: Math.max(0, Math.round(ms)) }),
      play: () => void sendCommand({ cmd: 'play' }),
      pause: () => void sendCommand({ cmd: 'pause' }),
      rate: () => {},
    }
  }
  return null // Spotify's web API is followed, not driven
}

/* ---------------- network: PeerJS, or a local stand-in for tests ---------------- */

interface Link {
  readonly peer: string
  readonly open: boolean
  send: (m: Msg) => void
  close: () => void
  on: (ev: 'open' | 'data' | 'close', cb: (x?: unknown) => void) => void
}
interface Net {
  id: string
  onLink: (cb: (l: Link) => void) => void
  /** null while the introducing service is out of reach */
  connect: (to: string) => Link | null
  onLost: (cb: () => void) => void
  destroy: () => void
}

async function peerNet(id?: string): Promise<Net> {
  const { Peer } = await import('peerjs')
  const p: PeerT = await new Promise((resolve, reject) => {
    const x = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 })
    // a service that takes the call and never answers must not leave the screen on "Opening"
    const late = window.setTimeout(() => { x.destroy(); reject(new Error('timeout')) }, 15_000)
    x.on('open', () => { clearTimeout(late); resolve(x) })
    x.on('error', (e) => { clearTimeout(late); reject(e) })
  })
  let closing = false // destroy() says "disconnected" first, and that must not reconnect
  let tries = 0
  p.on('open', () => (tries = 0))
  p.on('disconnected', () => {
    if (!closing) window.setTimeout(() => !closing && !p.destroyed && p.disconnected && p.reconnect(), Math.min(8_000, 500 * 2 ** tries++))
  })
  const wrap = (c: DataConnection): Link => {
    // a long gap can end in "failed" here while the ICE state PeerJS listens to stays "disconnected":
    // without this the link never closes, and nobody tries again
    const pc = c.peerConnection
    pc?.addEventListener('connectionstatechange', () => pc.connectionState === 'failed' && c.close())
    return {
      get peer() {
        return c.peer
      },
      get open() {
        return c.open
      },
      send: (m) => c.open && c.send(m),
      close: () => c.close(),
      on: (ev, cb) => c.on(ev as 'data', cb as (x: unknown) => void),
    }
  }
  return {
    id: p.id,
    onLink: (cb) => p.on('connection', (c) => cb(wrap(c))),
    connect: (to) => {
      if (p.disconnected && !p.destroyed) p.reconnect()
      const c = p.connect(to, { reliable: true }) as DataConnection | undefined
      return c ? wrap(c) : null
    },
    onLost: (cb) => p.on('error', (e) => String(e).includes('peer-unavailable') && cb()),
    destroy: () => {
      closing = true
      p.destroy()
    },
  }
}

/**
 * Tests only (`window.__hibiqRoomNet = { latency: [50, 300], loss: 0.03 }` before load): rooms over
 * a BroadcastChannel between tabs, with one-way latency, jitter and loss. Loss is modelled as a
 * retransmit delay that also holds back later packets, as on WebRTC's reliable channel.
 */
interface TestNet {
  latency: [number, number]
  loss: number
  down?: boolean // simulate a network blip on this tab
}
declare global {
  interface Window {
    __hibiqRoomNet?: TestNet
  }
}
function localNet(cfg: TestNet, id = `t-${crypto.randomUUID().slice(0, 8)}`): Net {
  const bc = new BroadcastChannel('hibiq-room-test')
  let closed = false
  type Wire = { k: 'open' | 'data' | 'close'; from: string; to: string; ch: string; m?: Msg }
  const links = new Map<string, { link: Link; fire: (ev: string, x?: unknown) => void }>()
  let onLink: ((l: Link) => void) | null = null
  let lost: (() => void) | null = null
  const lastAt = new Map<string, number>()
  // each link gets its own base latency, the same both ways (NTP-style clocks cannot see a one-way
  // asymmetry; see docs/sync.md), plus per-packet jitter
  const baseFor = (peer: string) => {
    let h = 2166136261
    for (const c of [id, peer].sort().join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
    return cfg.latency[0] + ((h >>> 0) / 2 ** 32) * (cfg.latency[1] - cfg.latency[0])
  }
  const post = (w: Wire) => {
    let at = performance.now() + baseFor(w.to) + -Math.log(1 - Math.random()) * 18
    while (Math.random() < cfg.loss) at += 220 + Math.random() * 120
    at = Math.max(at, lastAt.get(w.to) ?? 0)
    lastAt.set(w.to, at)
    const go = () => (window.__hibiqRoomNet?.down ? setTimeout(go, 100) : closed || bc.postMessage(w))
    setTimeout(go, at - performance.now())
  }
  const make = (peer: string, ch: string): { link: Link; fire: (ev: string, x?: unknown) => void } => {
    const cbs: Record<string, ((x?: unknown) => void)[]> = {}
    let open = false
    const fire = (ev: string, x?: unknown) => {
      if (ev === 'open') open = true
      if (ev === 'close') open = false
      for (const f of cbs[ev] ?? []) f(x)
    }
    const link: Link = {
      peer,
      get open() {
        return open
      },
      send: (m) => open && post({ k: 'data', from: id, to: peer, ch, m }),
      close: () => {
        post({ k: 'close', from: id, to: peer, ch })
        fire('close')
        links.delete(ch)
      },
      on: (ev, cb) => void (cbs[ev] ??= []).push(cb),
    }
    return { link, fire }
  }
  bc.onmessage = (e: MessageEvent<Wire>) => {
    const w = e.data
    if (w.to !== id) return
    if (window.__hibiqRoomNet?.down) return // a blip: this tab hears nothing (the sender's packets wait)
    let l = links.get(w.ch)
    if (w.k === 'open') {
      if (!l && onLink) {
        l = make(w.from, w.ch)
        links.set(w.ch, l)
        onLink(l.link)
        post({ k: 'open', from: id, to: w.from, ch: w.ch })
        l.fire('open')
      } else l?.fire('open')
      return
    }
    if (!l) return
    if (w.k === 'data') l.fire('data', w.m)
    else {
      links.delete(w.ch)
      l.fire('close')
    }
  }
  return {
    id,
    onLink: (cb) => void (onLink = cb),
    connect: (to) => {
      const ch = crypto.randomUUID()
      const l = make(to, ch)
      links.set(ch, l)
      post({ k: 'open', from: id, to, ch })
      setTimeout(() => !l.link.open && links.has(ch) && lost?.(), 4000)
      return l.link
    },
    onLost: (cb) => void (lost = cb),
    destroy: () => {
      links.forEach((l) => l.link.close())
      bc.onmessage = null
      // what was said last still gets there, as it does on a real link
      setTimeout(() => {
        closed = true
        bc.close()
      }, 1000)
    },
  }
}
const makeNet = (id?: string) => (window.__hibiqRoomNet ? Promise.resolve(localNet(window.__hibiqRoomNet, id)) : peerNet(id))

/* ---------------- shared state ---------------- */

let net: Net | null = null
const conns = new Map<string, Link>() // host: member id -> link
let hostLink: Link | null = null // member: the link to the host
let timers: number[] = []
const est = new OffsetEstimator()
let follower: Follower | null = null
let followerCaps = ''
let tl: Timeline = { seq: 0, pos: 0, at: 0, playing: false }
let roomTrack: RoomTrack | null = null
let roomNext: RoomTrack | null = null
const tastes = new Map<string, Seed[]>() // host: member id -> their recent songs
const tokens = new Map<string, Role>() // host: resume token -> role, so a reconnect keeps its rights
const banned = new Set<string>() // host: tokens and member ids that were removed
let lastSkip = 0
let feedTimer = 0
const tokenOf = new Map<string, string>() // host: member id -> their resume token
const heardAt = new Map<string, number>() // host: member id -> when they last sent anything
const SILENT_MS = 90_000 // a hidden window may ping only once a minute
const once = crypto.randomUUID()
/** who I am to one room: the same after a restart, and different in every room, so no host can use it elsewhere */
async function roomToken(code: string) {
  try {
    let id = localStorage.getItem('hibiq.room-id')
    if (!id) localStorage.setItem('hibiq.room-id', (id = crypto.randomUUID()))
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id + code))
    return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return once // no storage, or no crypto on this page
  }
}
const lastReact = new Map<string, number>()
const wroteAt = new Map<string, number[]>() // host: when each person's last few comments came in
const joinTimes: number[] = []
let pingN = 0
let pings = 0
let nextPing = 0
/** member: what I wrote, liked or asked for that the host has not confirmed yet. Said again until it has */
type Said = Extract<Msg, { t: 'comment' | 'like' | 'request' }> & { id: string }
let unheard: { m: Said; written: number; since: number; at: number }[] = []
let confirms = false // the host tells what it got; an older version does not, and would count a repeat twice
const RESEND_MS = 2500
const SHOW_MS = 1000 // the host's copy is normally here sooner, and in the right order
const taken = new Set<string>() // host: ids of what members said, so a repeat counts once
let here = false // member: the room's songs play on HibiQ's own player
let wantFollowHere = false // member chose "Play here": the in-app player follows the room's songs

const epoch = () => Date.now()
const hostNow = () => epoch() + (rs().role === 'owner' ? 0 : est.offset)

function clearTimers() {
  timers.forEach((t) => clearInterval(t))
  timers = []
}
function resetLocal() {
  const a = adapter()
  a?.rate(1)
  clock.setRate(1)
  follower = null
  followerCaps = ''
}

let visit = 0 // goes up with every join, create and leave: a slow one can tell that it was replaced
export function leaveRoom() {
  visit++
  if (rs().role === 'owner') conns.forEach((c) => c.send({ t: 'closed' }))
  clearTimers()
  conns.forEach((c) => c.close())
  conns.clear()
  hostLink?.close()
  hostLink = null
  net?.destroy()
  net = null
  resetLocal()
  est.reset()
  tastes.clear()
  // rights and removals belong to one room
  tokens.clear()
  tokenOf.clear()
  heardAt.clear()
  banned.clear()
  taken.clear()
  unheard = []
  clearTimeout(feedTimer)
  feedTimer = 0
  roomTrack = null
  roomNext = null
  wantFollowHere = here = false
  if (externalSource()?.silent) stopSession()
  clearWalkers()
  rs().set({ ...IDLE })
}

const toState = (): RoomState => ({ track: roomTrack, playing: tl.playing, pos: tl.pos, at: tl.at })

/** follow the timeline with the local player: the shared step for host and members */
function followStep() {
  const a = adapter()
  const s = rs()
  if (!a || !tl.seq) return
  const local = a.read()
  const key = JSON.stringify(a.caps)
  if (!follower || key !== followerCaps) {
    follower = new Follower(a.caps)
    followerCaps = key
  }
  const target = targetAt(tl, hostNow())
  // past the end of the song the host's next timeline is on its way (next song or a loop):
  // don't chase a position that doesn't exist
  const dur = usePlayback.getState().track?.durationMs ?? 0
  if (s.role !== 'owner' && dur > 0 && target.playing && target.pos > dur - 250) return
  const acts = follower.step(performance.now(), local, target)
  for (const x of acts) {
    if (x.kind === 'seek') a.seek(x.ms)
    else if (x.kind === 'play') a.play()
    else if (x.kind === 'pause') a.pause()
    else a.rate(x.rate)
  }
  const drift = Math.round(local.pos - target.pos)
  if (s.driftMs !== drift || s.rate !== follower.rate) s.set({ driftMs: drift, rate: follower.rate })
  if (acts.some((x) => x.kind !== 'rate')) hostActedAt = performance.now()
}

/* ---------------- host ---------------- */

let hostActedAt = 0
let hostPrev: (Local & { t: number; id: string }) | null = null
let hostTrackId: string | null = null
let lastBeat = 0
let lastQueue = ''
let lastNextKey = ''

function broadcast(m: Msg) {
  conns.forEach((c) => c.open && c.send(m))
}
function pushMembers() {
  broadcast({ t: 'members', members: rs().members })
}
function pushTl() {
  rs().set({ state: toState(), mismatch: null })
  broadcast({ t: 'tl', tl, track: roomTrack })
  lastBeat = performance.now()
}
function setTl(p: Omit<Timeline, 'seq'>) {
  tl = { seq: tl.seq + 1, ...p }
  follower?.reset()
  pushTl()
}
/** where the room is right now (ms) */
const roomPos = () => targetAt(tl, hostNow()).pos

const asRoomTrack = (): RoomTrack | null => {
  const pb = usePlayback.getState()
  if (!pb.track) return null
  const it = pb.mode === 'mix' ? inAppCurrent() : null
  const same = it && pb.track.id === `yt:${it.videoId}`
  return { title: pb.track.title, artist: pb.track.artist, durationMs: pb.track.durationMs, ...(same ? { videoId: it.videoId, thumb: it.thumb, mix: !!it.mix } : {}) }
}
const asItem = (t: RoomTrack): SearchItem | null => (t.videoId ? { videoId: t.videoId, title: t.title, artist: t.artist, rawTitle: t.title, channel: t.artist, thumb: t.thumb ?? '', durationMs: t.durationMs, mix: t.mix } : null)

/** Vespera: pass everyone's newest place on to the people who are in it */
function passWalkers() {
  const list = walkersToSend()
  if (list) for (const [id] of list) conns.get(id)?.send({ t: 'walkers', list })
}
/** where I stand in Vespera, about ten times a second; null when I leave it */
export function walk(p: Walk | null) {
  const s = rs()
  if (!live() || !s.me) return
  // the game lives in a frame of its own, and PeerJS cannot pack an array made in another frame
  if (p) p = [...p]
  if (s.role === 'owner') setWalker(s.me, p)
  else {
    hostLink?.send({ t: 'walk', p })
    if (!p) clearWalkers()
  }
}

function hostTick() {
  passWalkers()
  // killed, or gone without a goodbye
  for (const [id, c] of conns) if (Date.now() - (heardAt.get(id) ?? Date.now()) > SILENT_MS) dropMember(id, c)
  const pb = usePlayback.getState()
  const a = adapter()
  const now = performance.now()
  // a new song at the host: a scheduled start when HibiQ's own player holds it, else adopt where it is
  if ((pb.track?.id ?? null) !== hostTrackId) {
    hostTrackId = pb.track?.id ?? null
    roomTrack = asRoomTrack()
    rs().set({ votes: [] })
    broadcast({ t: 'votes', votes: [] })
    const local = a?.read()
    hostActedAt = now
    if (roomTrack?.videoId) setTl({ pos: 0, at: epoch() + START_LEAD_MS, playing: true })
    else setTl({ pos: local?.pos ?? 0, at: epoch(), playing: local?.playing ?? pb.playing })
    hostPrev = null
  }
  if (a) {
    const local = a.read()
    // someone used the host's own player (Spotify, the media keys): the room adopts it
    if (hostPrev && hostPrev.id === hostTrackId && now - hostActedAt > 1200) {
      const ch = manualChange(hostPrev, local, now - hostPrev.t, follower?.rate ?? 1)
      if (ch) setTl({ pos: local.pos, at: epoch(), playing: local.playing })
    }
    followStep()
    const after = a.read()
    hostPrev = { ...after, t: now, id: hostTrackId ?? '' }
  }
  if (now - lastBeat > 5000) pushTl()
  // what's next: preload hint and the shared queue view
  const nx = upNext()
  const nextKey = nx?.videoId ?? ''
  if (nextKey !== lastNextKey) {
    lastNextKey = nextKey
    roomNext = nx ? { title: nx.title, artist: nx.artist, durationMs: nx.durationMs, videoId: nx.videoId, thumb: nx.thumb, mix: nx.mix } : null
    broadcast({ t: 'next', track: roomNext })
  }
  const { queue, index } = usePlayer.getState()
  const q: QueueItem[] = pb.mode === 'mix' ? queue.slice(index + 1, index + 9).map((x) => ({ title: x.title, artist: x.artist, mix: x.mix })) : []
  const qk = JSON.stringify(q)
  if (qk !== lastQueue) {
    lastQueue = qk
    rs().set({ queue: q })
    broadcast({ t: 'queue', queue: q })
  }
}

/** the host applies a control (its own or a member's) to the timeline; the players follow */
function hostControl(ctl: Ctl) {
  const p = roomPos()
  switch (ctl.cmd) {
    case 'play':
      if (!tl.playing) setTl({ pos: p, at: epoch() + RESUME_LEAD_MS, playing: true })
      break
    case 'pause':
      if (tl.playing) setTl({ pos: p, at: epoch(), playing: false })
      break
    case 'toggle':
      hostControl({ cmd: tl.playing ? 'pause' : 'play' })
      break
    case 'seek':
      setTl({ pos: Math.max(0, ctl.ms), at: epoch() + (tl.playing ? RESUME_LEAD_MS : 0), playing: tl.playing })
      break
    case 'next':
    case 'prev': {
      const mode = usePlayback.getState().mode
      // back to the start is a seek for everyone: moving only this player, the room would pull it back
      if (ctl.cmd === 'prev' && mode === 'mix' && p > 3000) hostControl({ cmd: 'seek', ms: 0 })
      else if (mode === 'mix' && inAppCurrent()) (ctl.cmd === 'next' ? inAppNext() : inAppPrev())
      else if (mode === 'desktop') void sendCommand({ cmd: ctl.cmd })
      else if (ctl.cmd === 'prev') setTl({ pos: 0, at: epoch() + RESUME_LEAD_MS, playing: tl.playing })
      break
    }
  }
}

export async function createRoom(name: string, profile?: Partial<Profile>) {
  leaveRoom()
  rs().set({ status: 'connecting', error: null })
  const mine = visit
  for (let tries = 0; tries < 4; tries++) {
    const code = newCode()
    try {
      const n = await makeNet(PREFIX + code)
      if (mine !== visit) return n.destroy()
      net = n
      const me: Member = { ...cleanProfile({ ...profile, name }, 'Host'), id: net.id, role: 'owner' }
      tastes.set(me.id, myTaste())
      tl = { seq: 0, pos: 0, at: 0, playing: false }
      hostTrackId = '\u0000' // forces a first timeline on the first tick
      lastQueue = ''
      lastNextKey = ''
      rs().set({ status: 'live', code, me: net.id, role: 'owner', members: [me], requests: [], open: false })
      net.onLink((c) => onMemberLink(c))
      timers.push(window.setInterval(hostTick, TICK_MS))
      return code
    } catch (e) {
      if (mine !== visit) return
      net?.destroy()
      net = null
      if (!String(e).includes('unavailable-id')) {
        rs().set({ status: 'error', error: 'Could not reach the room service. Check your connection.' })
        throw e
      }
    }
  }
  rs().set({ status: 'error', error: 'Could not create a room. Try again.' })
}

const MAX_PEOPLE = 16

function onMemberLink(c: Link) {
  // rate-limit joins: at most 8 new connections per 10 s
  const now = Date.now()
  while (joinTimes.length && now - joinTimes[0] > 10_000) joinTimes.shift()
  if (joinTimes.length >= 8) {
    c.on('open', () => c.close())
    return
  }
  joinTimes.push(now)
  // a link that never says hello does not keep a door open
  c.on('open', () => window.setTimeout(() => conns.get(c.peer) !== c && c.close(), 10_000))
  let since = 0
  let count = 0
  let steps = 0
  c.on('data', (raw) => {
    const m = raw as Msg
    if (!m || typeof m !== 'object') return
    const t = Date.now()
    if (conns.get(c.peer) === c) heardAt.set(c.peer, t)
    if (t - since > 1000) (since = t), (count = 0), (steps = 0)
    if (m.t === 'ping' || m.t === 'walk') {
      if (++steps > 200) return // walking sends many small messages, but never this many
    } else {
      // a held key or a line that catches up sends a burst: the rest of it is dropped. Only a flood ends the link
      if (++count > 100) return c.close()
      if (count > 20 && m.t !== 'hello') return
    }
    onHostData(c, m)
  })
  c.on('close', () => conns.get(c.peer) === c && dropMember(c.peer, c))
}

function dropMember(id: string, c: Link) {
  conns.delete(id)
  tastes.delete(id)
  heardAt.delete(id)
  setWalker(id, null)
  rs().set({ members: rs().members.filter((m) => m.id !== id), votes: rs().votes.filter((v) => v !== id) })
  pushMembers()
  c.close()
}

function onHostData(c: Link, m: Msg) {
  const s = rs()
  const sender = s.members.find((x) => x.id === c.peer)
  const welcome = () => c.send({ t: 'welcome', confirms: true, you: c.peer, members: rs().members, tl, track: roomTrack, next: roomNext, queue: rs().queue, open: s.open, requests: s.requests, feed: rs().feed, votes: rs().votes })
  if (m.t === 'hello' && sender) {
    if (banned.has(c.peer)) return c.close() // removed, and still on the way out
    // back before the old link was seen to drop: the same person, by token, moves to the new one
    const old = conns.get(c.peer)
    if (!old || old === c || tokenOf.get(c.peer) !== m.token) return
    conns.set(c.peer, c)
    old.close()
    return welcome()
  }
  if (m.t === 'hello') {
    const token = String(m.token ?? '').slice(0, 64)
    const refuse = (why: Msg) => {
      c.send(why)
      window.setTimeout(() => c.close(), 200)
    }
    if (banned.has(token) || banned.has(c.peer)) return refuse({ t: 'kicked' })
    if (s.locked && !tokens.has(token)) return refuse({ t: 'closed', locked: true })
    // HibiQ was started again: the same person, by token, under a new id. The old entry makes way
    for (const [id, was] of tokenOf) if (was === token && id !== c.peer) {
      const old = conns.get(id)
      old?.send({ t: 'closed', moved: true })
      if (old) dropMember(id, old)
      tokenOf.delete(id)
      // what they wrote and liked stays theirs
      const { comments, likes } = rs().feed
      rs().set({
        feed: {
          comments: comments.map((x) => (x.authorId === id ? { ...x, authorId: c.peer } : x)),
          likes: Object.fromEntries(Object.entries(likes).map(([k, ids]) => [k, ids.map((x) => (x === id ? c.peer : x))])),
        },
      })
    }
    if (rs().members.length >= MAX_PEOPLE) return refuse({ t: 'closed', full: true })
    const role: Role = tokens.get(token) === 'admin' ? 'admin' : 'member'
    tokens.set(token, role)
    tokenOf.set(c.peer, token)
    const member: Member = { ...cleanProfile(m.profile, 'Guest'), id: c.peer, role }
    conns.set(c.peer, c)
    tastes.set(c.peer, cleanTaste(m.taste))
    heardAt.set(c.peer, Date.now())
    s.set({ members: [...rs().members, member] })
    welcome()
    pushMembers()
    return
  }
  // rights belong to the link that said hello, not to anyone who takes the same id
  if (!sender || conns.get(c.peer) !== c) return
  switch (m.t) {
    case 'ping':
      return c.send({ t: 'pong', id: m.id, t0: m.t0, host: epoch() })
    case 'control': {
      const ctl = cleanCtl(m.ctl)
      if (!ctl) return
      // the host is the single source of truth: it checks the sender's rights, then moves the timeline
      const may = sender.role !== 'member' || s.open || (ctl.cmd === 'next' && roomTrack?.mix) // anyone can skip a mix song
      if (sender.role === 'member' && !s.open && may) {
        if (Date.now() - lastSkip < 3000) return
        lastSkip = Date.now()
      }
      const was = tl.playing
      if (may) hostControl(ctl)
      else if (ctl.cmd === 'next') vote(sender.id, true)
      if (tl.playing !== was) flippedAt = performance.now()
      return
    }
    case 'vote':
      return vote(sender.id, !!m.on)
    case 'walk':
      return setWalker(sender.id, m.p)
    case 'approve':
      if (sender.role === 'admin') approve(m.id)
      return
    case 'decline':
      if (sender.role === 'admin') decline(m.id)
      return
    case 'react':
      return hostReact(sender.id, m.emoji)
    case 'profile':
      return hostFeed(sender, m)
    case 'comment':
    case 'like':
      return onceEach(c, m, () => hostFeed(sender, m))
    case 'request': return onceEach(c, m, () => {
      const req: Request = { id: crypto.randomUUID(), from: sender.name, title: String(m.title).slice(0, 120), artist: String(m.artist).slice(0, 120) }
      s.set({ requests: [...s.requests, req].slice(-20) })
      broadcast({ t: 'requests', requests: rs().requests })
    })
  }
}

/** a member repeats what it said until we confirm it: do it once, confirm it every time. `act` says false when it is too much for now */
function onceEach(c: Link, m: { id?: string }, act: () => boolean | void) {
  const id = str(m.id, 60)
  if (!id || !taken.has(id)) {
    if (act() === false) return
    if (id) taken.add(id)
    if (taken.size > 1000) taken.delete(taken.values().next().value!)
  }
  if (id) c.send({ t: 'got', id })
}

/** vote to skip: more than half of the people in the room skips the song */
function vote(id: string, on: boolean) {
  const s = rs()
  const set = new Set(s.votes)
  if (on) set.add(id)
  else set.delete(id)
  const votes = [...set].filter((v) => s.members.some((m) => m.id === v))
  s.set({ votes })
  broadcast({ t: 'votes', votes })
  if (votes.length > s.members.length / 2) {
    s.set({ votes: [] })
    broadcast({ t: 'votes', votes: [] })
    hostControl({ cmd: 'next' })
  }
}
export const skipNeeded = () => Math.floor(rs().members.length / 2) + 1

function hostReact(from: string, emoji: string) {
  if (!(REACTIONS as readonly string[]).includes(emoji)) return
  const now = Date.now()
  if (now - (lastReact.get(from) ?? 0) < 600) return
  lastReact.set(from, now)
  const id = crypto.randomUUID()
  addReaction({ id, from, emoji, at: performance.now() })
  broadcast({ t: 'reaction', from, emoji, id })
}
function addReaction(r: Reaction) {
  const now = performance.now()
  rs().set({ reactions: [...rs().reactions.filter((x) => now - x.at < 4000), r].slice(-12) })
}

/* ---------------- shared Reel comments and profiles ---------------- */

/** false: too many comments at once, ask again later */
function hostFeed(who: Member, m: Extract<Msg, { t: 'comment' | 'like' | 'profile' }>): boolean | void {
  const s = rs()
  if (m.t === 'profile') {
    const p = cleanProfile(m.profile, who.name)
    if (m.taste) tastes.set(who.id, cleanTaste(m.taste))
    s.set({ members: s.members.map((x) => (x.id === who.id ? { ...x, ...p } : x)) })
    pushMembers()
    return
  }
  const feed = { comments: s.feed.comments, likes: { ...s.feed.likes } }
  if (m.t === 'comment') {
    const text = String(m.text ?? '').trim().slice(0, 200)
    const now = Date.now()
    const recent = (wroteAt.get(who.id) ?? []).filter((t) => now - t < 5000)
    if (!text) return
    if (recent.length >= 5) return false // at most five in five seconds each
    wroteAt.set(who.id, [...recent, now])
    const c: RoomComment = { id: /^[\w-]{8,60}$/.test(m.id ?? '') && !feed.comments.some((x) => x.id === m.id) ? m.id! : crypto.randomUUID(), authorId: who.id, author: who.name, song: String(m.song).slice(0, 300), thread: Number(m.thread) | 0, to: String(m.to ?? '').slice(0, 40), text, at: now, ...(Number.isInteger(m.line) ? { line: m.line } : {}) }
    feed.comments = [...feed.comments, c].slice(-300)
  } else {
    const key = String(m.key).slice(0, 340)
    const has = Object.hasOwn(feed.likes, key)
    if (!has && !m.on) return
    const keys = Object.keys(feed.likes)
    if (!has && keys.length >= MAX_LIKES) delete feed.likes[keys[0]]
    const set = new Set(has ? feed.likes[key] : [])
    if (m.on) set.add(who.id)
    else set.delete(who.id)
    if (set.size) feed.likes[key] = [...set]
    else delete feed.likes[key]
  }
  s.set({ feed })
  // the whole feed goes out each time, so at most twice a second
  feedTimer ||= window.setTimeout(() => {
    feedTimer = 0
    broadcast({ t: 'feed', feed: rs().feed })
  }, 500)
}

/** a host-side action from this client, or a message to the host from a member */
function asMe(m: Extract<Msg, { t: 'comment' | 'like' | 'profile' }>) {
  const s = rs()
  if (s.role === 'owner') {
    const me = s.members.find((x) => x.id === s.me)
    if (me) hostFeed(me, m)
  } else if (m.t === 'profile') hostLink?.send(m)
  else say(m)
}
/** member: said until the host confirms it, through a lost line and a new link */
function say(m: Extract<Msg, { t: 'comment' | 'like' | 'request' }>) {
  // of two presses on one heart only the last counts
  if (m.t === 'like') unheard = unheard.filter((x) => x.m.t !== 'like' || x.m.key !== m.key)
  unheard = [...unheard, { m: { ...m, id: crypto.randomUUID() }, written: epoch(), since: performance.now(), at: -Infinity }].slice(-40)
  sendUnheard()
}
function sendUnheard(again = false) {
  if (rs().status !== 'live' || !hostLink?.open) return
  const now = performance.now()
  for (const x of unheard) if (again || now - x.at > RESEND_MS) {
    x.at = now
    hostLink.send(x.m)
  }
  if (!confirms) unheard = []
}
/** the room's comments and likes with mine that are still on their way */
function withMine(feed: Feed): Feed {
  const s = rs()
  const me = s.members.find((x) => x.id === s.me)
  if (!me || !unheard.length) return feed
  const comments = [...feed.comments]
  const likes = { ...feed.likes }
  for (const { m, written, since } of unheard) {
    if (performance.now() - since < SHOW_MS) continue
    if (m.t === 'comment' && !comments.some((c) => c.id === m.id)) comments.push({ id: m.id, authorId: me.id, author: me.name, song: m.song, thread: m.thread, to: m.to, text: m.text, at: written, ...(m.line === undefined ? {} : { line: m.line }) })
    if (m.t === 'like') {
      const ids = (likes[m.key] ?? []).filter((x) => x !== me.id)
      likes[m.key] = m.on ? [...ids, me.id] : ids
    }
  }
  return { comments, likes }
}
export const roomComment = (song: string, thread: number, to: string, text: string, line: number) => asMe({ t: 'comment', song, thread, to, text, line })
export const roomLike = (key: string, on: boolean) => asMe({ t: 'like', key, on })
/** share your name and avatar with the room (and on your comments from now on) */
export function roomProfile(p: Partial<Profile>) {
  if (!live()) return
  const me = rs().members.find((x) => x.id === rs().me)
  asMe({ t: 'profile', profile: cleanProfile({ ...me, ...p }, me?.name ?? 'Guest'), taste: myTaste() })
}
export const roomRename = (name: string) => roomProfile({ name })
export function react(emoji: string) {
  if (!live()) return
  if (rs().role === 'owner') hostReact(rs().me!, emoji)
  else hostLink?.send({ t: 'react', emoji })
}
export function voteSkip(on = true) {
  if (!live()) return
  if (rs().role === 'owner') vote(rs().me!, on)
  else hostLink?.send({ t: 'vote', on })
}
export { REACTIONS }

/** owner only */
export function setRole(id: string, role: 'admin' | 'member') {
  if (rs().role !== 'owner') return
  const token = tokenOf.get(id)
  if (token) tokens.set(token, role)
  rs().set({ members: rs().members.map((m) => (m.id === id && m.role !== 'owner' ? { ...m, role } : m)) })
  pushMembers()
}
export function kick(id: string) {
  if (rs().role !== 'owner') return
  const c = conns.get(id)
  const token = tokenOf.get(id)
  banned.add(id)
  if (token) banned.add(token)
  c?.send({ t: 'kicked' })
  window.setTimeout(() => c?.close(), 200)
}
/** locked: people already in can come back after a drop, nobody new gets in */
export function setLocked(locked: boolean) {
  if (rs().role === 'owner') rs().set({ locked })
}
export function setOpen(open: boolean) {
  if (rs().role !== 'owner') return
  rs().set({ open })
  broadcast({ t: 'open', open })
}
/** admin: make a requested song the room's song; everyone (host included) gets the open links */
export function approve(reqId: string) {
  const s = rs()
  if (s.role !== 'owner' && s.role !== 'admin') return
  const r = s.requests.find((x) => x.id === reqId)
  if (!r) return
  if (s.role === 'admin') return hostLink?.send({ t: 'approve', id: reqId })
  const rest = s.requests.filter((x) => x.id !== reqId)
  if (sameSong(roomTrack, r)) {
    // it is on already
    s.set({ requests: rest })
    broadcast({ t: 'requests', requests: rest })
    return hostControl({ cmd: 'play' })
  }
  roomTrack = { title: r.title, artist: r.artist, durationMs: 0 }
  setTl({ pos: 0, at: epoch(), playing: false })
  s.set({ requests: rest, mismatch: roomTrack })
  broadcast({ t: 'requests', requests: rest })
}
export function decline(reqId: string) {
  if (rs().role === 'admin') return hostLink?.send({ t: 'decline', id: reqId })
  const rest = rs().requests.filter((x) => x.id !== reqId)
  rs().set({ requests: rest })
  broadcast({ t: 'requests', requests: rest })
}

/* ---------------- member ---------------- */

let joinArgs: { code: string; profile: Profile; token: string } | null = null

export async function joinRoom(code: string, name: string, profile?: Partial<Profile>) {
  code = code.trim().toUpperCase()
  if (/^[A-Z0-9]{6}$/.test(code) && !validCode(code)) throw new Error('Check that code: room codes never have 0, 1, I or O in them')
  if (!validCode(code)) throw new Error('Room codes are 6 letters and numbers')
  leaveRoom()
  rs().set({ status: 'connecting', error: null, code })
  const mine = visit
  const token = await roomToken(code)
  if (mine !== visit) return
  joinArgs = { code, profile: cleanProfile({ ...profile, name }, 'Guest'), token }
  try {
    const n = await makeNet()
    if (mine !== visit) return n.destroy()
    net = n
  } catch {
    if (mine !== visit) return
    rs().set({ status: 'error', error: 'Could not reach the room service. Check your connection.' })
    return
  }
  net.onLost(() => {
    if (rs().status === 'connecting') rs().set({ status: 'error', error: 'No room with that code is open right now.' })
  })
  connectToHost(true)
  timers.push(window.setInterval(memberTick, TICK_MS))
}

function connectToHost(first: boolean) {
  if (!net || !joinArgs) return
  const c = net.connect(PREFIX + joinArgs.code)
  if (!c) return // the next try is already on its way
  hostLink = c
  const fail = window.setTimeout(() => {
    if (hostLink !== c) return
    if (first && rs().status === 'connecting') rs().set({ status: 'error', error: 'No room with that code is open right now.' })
  }, 9000)
  c.on('open', () => {
    // on a slow line several tries can be on their way: the first one through is the link
    if (hostLink !== c && rs().status === 'live') return c.close()
    hostLink = c
    c.send({ t: 'hello', profile: joinArgs!.profile, token: joinArgs!.token, taste: myTaste() })
  })
  c.on('data', (raw) => {
    clearTimeout(fail)
    onMemberData(raw as Msg)
  })
  c.on('close', () => {
    if (hostLink !== c) return
    if (rs().status === 'live') reconnect()
  })
}

/** the link dropped: keep playing on the timeline we have, and try to get back in for two minutes.
 *  Counted in tries, not on the clock: a PC that slept gets its two minutes after it wakes */
const RETRY_MS = 1500
function reconnect() {
  rs().set({ status: 'reconnecting' })
  let tries = 0
  const retry = () => {
    if (rs().status !== 'reconnecting') return
    if (tries++ > 120_000 / RETRY_MS) {
      leaveRoom()
      rs().set({ status: 'error', error: 'Lost the room. Join again with the code.' })
      return
    }
    connectToHost(false)
    window.setTimeout(() => rs().status === 'reconnecting' && retry(), RETRY_MS)
  }
  retry()
}

function onMemberData(m: Msg) {
  if (!m || typeof m !== 'object') return
  const s = rs()
  switch (m.t) {
    case 'welcome': {
      const members = cleanMembers(m.members)
      const you = str(m.you, 80)
      const me = members.find((x) => x.id === you)
      const fresh = s.status !== 'reconnecting'
      if (fresh) est.reset()
      pings = fresh ? 0 : 6
      nextPing = 0
      applyTl(cleanTl(m.tl), cleanTrack(m.track))
      roomNext = cleanTrack(m.next)
      if (roomNext) maybePreload(roomNext)
      s.set({ status: 'live', me: you, role: me?.role ?? 'member', members, open: !!m.open, requests: cleanRequests(m.requests), votes: strings(m.votes, 32), queue: cleanQueue(m.queue) })
      s.set({ feed: withMine(cleanFeed(m.feed)) })
      confirms = m.confirms === true
      sendUnheard(true)
      break
    }
    case 'members': {
      const members = cleanMembers(m.members)
      s.set({ members, role: members.find((x) => x.id === s.me)?.role ?? s.role })
      break
    }
    case 'tl':
      applyTl(cleanTl(m.tl), cleanTrack(m.track))
      break
    case 'next':
      roomNext = cleanTrack(m.track)
      if (roomNext) maybePreload(roomNext)
      break
    case 'queue':
      s.set({ queue: cleanQueue(m.queue) })
      break
    case 'open':
      s.set({ open: !!m.open })
      break
    case 'requests':
      s.set({ requests: cleanRequests(m.requests) })
      break
    case 'feed':
      s.set({ feed: withMine(cleanFeed(m.feed)) })
      break
    case 'got':
      unheard = unheard.filter((x) => x.m.id !== m.id)
      break
    case 'votes':
      s.set({ votes: strings(m.votes, 32) })
      break
    case 'walkers':
      takeWalkers(m.list)
      break
    case 'reaction':
      if (!(REACTIONS as readonly string[]).includes(m.emoji)) break
      addReaction({ id: str(m.id, 60), from: str(m.from, 80), emoji: m.emoji, at: performance.now() })
      break
    case 'pong':
      if (Number.isFinite(m.t0) && Number.isFinite(m.host)) est.add(m.t0, m.host, epoch())
      break
    case 'kicked':
      leaveRoom()
      rs().set({ status: 'error', error: 'You were removed from the room.' })
      break
    case 'closed':
      leaveRoom()
      rs().set({ status: 'error', error: m.locked ? 'This room is locked. Ask the host to let you in.' : m.moved ? 'You joined this room from another window.' : m.full ? `This room is full. It holds ${MAX_PEOPLE} people.` : 'The host closed the room.' })
      break
  }
}

function applyTl(next: Timeline, track: RoomTrack | null) {
  if (next.seq !== tl.seq) follower?.jumped(performance.now())
  const mine = next.playing === asked.playing && performance.now() - asked.at < 2000
  if (next.playing !== tl.playing && !mine) flippedAt = performance.now()
  tl = next
  const changed = songKey(track) !== songKey(roomTrack) || track?.videoId !== roomTrack?.videoId
  roomTrack = track
  rs().set({ state: toState() })
  if (changed) followTrack()
}

const followsHere = () => wantFollowHere || usePlayback.getState().mode === 'mix'
/** members on HibiQ's in-app player load the room's song themselves (held until its start) */
function followTrack() {
  const t = roomTrack
  // without sound for want of the player: so is this song. If only the last video was refused, this one is tried
  if (externalSource()?.silent && (youTubeOff() || !t?.videoId)) return followQuietly()
  if (!t?.videoId || !followsHere()) return
  if (inAppCurrent()?.videoId === t.videoId) return
  const it = asItem(t)
  if (it) playNow(it)
}
function maybePreload(t: RoomTrack) {
  const it = asItem(t)
  if (it && followsHere()) preload(it)
}
/** "Play here": follow the room's songs on HibiQ's own player from now on */
export function followHere() {
  if (noYouTube()) return followQuietly()
  wantFollowHere = true
  followTrack()
}
/** the Mac app without its YouTube player: the room's song runs without sound, so its words are here and in time */
function followQuietly() {
  const t = roomTrack
  if (!t) return
  let c = { pos: 0, at: 0, on: false, rate: 1 }
  const position = () => c.pos + (c.on ? (performance.now() - c.at) * c.rate : 0)
  const put = (p: Partial<typeof c>) => void (c = { ...c, pos: position(), at: performance.now(), ...p })
  startExternal({
    track: { id: t.videoId ? `yt:${t.videoId}` : `room:${songKey(t)}`, title: t.title, artist: t.artist, album: '', durationMs: t.durationMs, artUrl: t.thumb },
    silent: true,
    position,
    playing: () => c.on,
    toggle: () => put({ on: !c.on }),
    seek: (ms) => put({ pos: ms }),
    setRate: (rate) => put({ rate }),
  })
}
// (the player has said why by now, and let go of its song)
useYouTube.subscribe((s) => void (s.off && here && followQuietly()))

function memberTick() {
  const s = rs()
  if (s.status !== 'live' && s.status !== 'reconnecting') return
  here = followsHere() && !youTubeOff()
  if (unheard.length) {
    sendUnheard()
    const feed = withMine(s.feed)
    if (feed.comments.length !== s.feed.comments.length || unheard.some((x) => x.m.t === 'like' && feed.likes[x.m.key]?.includes(s.me!) !== s.feed.likes[x.m.key]?.includes(s.me!))) s.set({ feed })
  }
  // clock offset: a burst at the start, then one ping every 2 s (the estimator keeps the last 16)
  const now = performance.now()
  if (now >= nextPing && hostLink?.open) {
    hostLink.send({ t: 'ping', id: ++pingN, t0: epoch() })
    pings++
    nextPing = now + (pings < 6 ? 100 : 2000)
  }
  if (!est.ready) return
  const pb = usePlayback.getState()
  if (roomTrack && pb.track && !sameSong(roomTrack, pb.track) && !(roomTrack.videoId && pb.track.id === `yt:${roomTrack.videoId}`)) {
    if (!sameSong(s.mismatch, roomTrack)) s.set({ mismatch: roomTrack })
    return
  }
  // nothing plays on this Mac yet: the room's song is offered as well (it may have no other player here)
  if (MAC_APP && roomTrack && !pb.track && !followsHere() && s.mismatch !== roomTrack && !sameSong(s.mismatch, roomTrack)) s.set({ mismatch: roomTrack })
  if (!roomTrack || !pb.track) return
  if (s.mismatch) s.set({ mismatch: null })
  followStep()
}

/** when someone else last started or paused the room: a press just after it answers what was heard before it */
let flippedAt = -Infinity
const SAME_MOMENT_MS = 400
/** what this listener last asked the host for: its answer is not someone else's press */
let asked = { playing: false, at: -Infinity }

/** transport actions while in a room go through the host's timeline */
export function roomControl(ctl: Ctl): boolean {
  const s = rs()
  if (!live()) return false
  // two people pressing pause at once both mean pause
  if (ctl.cmd === 'toggle') ctl = { cmd: (performance.now() - flippedAt < SAME_MOMENT_MS ? !tl.playing : tl.playing) ? 'pause' : 'play' }
  if (s.role === 'owner') {
    hostControl(ctl)
    return true
  }
  if (!canControl()) {
    // not allowed to drive: a skip becomes your vote (a mix song anyone can skip)
    if (ctl.cmd === 'next') hostLink?.send(roomTrack?.mix ? { t: 'control', ctl } : { t: 'vote', on: true })
    return true
  }
  if (ctl.cmd === 'play' || ctl.cmd === 'pause') asked = { playing: ctl.cmd === 'play', at: performance.now() }
  hostLink?.send({ t: 'control', ctl })
  return true
}

export function requestSong(title: string, artist: string) {
  if (live()) say({ t: 'request', title, artist })
}

/** links to open the room's song in the member's own player */
export function openLinks(t: RoomTrack) {
  const q = `${t.artist} ${t.title}`.trim()
  return {
    spotify: `spotify:search:${encodeURIComponent(q)}`,
    youtubeMusic: `https://music.youtube.com/search?q=${encodeURIComponent(q)}`,
    youtube: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  }
}

// the in-app player asks the room before moving on, and the mix hears the room's taste
setRoomHooks({ holds: () => live(), follows: () => live() && rs().role !== 'owner', refused: () => {
  letGo()
  followQuietly()
  showToast("That video can't be played here. Its words go on without sound.")
  return true
} })
setTasteSource(() => {
  if (!live() || rs().role !== 'owner') return {}
  const out: Record<string, Seed[]> = {}
  const feed = rs().feed
  for (const m of rs().members) {
    const liked = Object.entries(feed.likes).filter(([, ids]) => ids.includes(m.id)).map(([k]) => {
      const [title, artist] = k.split('|')
      return { title, artist }
    }).filter((x) => x.title && x.artist)
    out[m.id] = [...(m.id === rs().me ? myTaste() : (tastes.get(m.id) ?? [])), ...liked].slice(0, 10)
  }
  return out
})

if (import.meta.env.DEV || window.__hibiqRoomNet) (window as unknown as { __room: unknown }).__room = Object.assign(useRoom, { sync: () => ({ tl, offset: est.offset, rtt: est.rtt, stats: follower?.stats, rate: follower?.rate, seekLead: follower?.seekLead }) })
