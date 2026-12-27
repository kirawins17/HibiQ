/**
 * The in-app player: YouTube's own IFrame players, shown in the mini player's screen, a queue, and HibiQ's session fed with the current
 * song. Two players take turns: the one playing, and a spare that preloads the next song so a change
 * of song (or a listen-together start) begins at once. With DJMIZ on, the two players overlap: the
 * next song fades in over the last chorus of this one (see core/djmix). When the queue runs out, the
 * endless mix keeps it going unless the queue is locked.
 */
import { readJson } from '@/core/util'
import { create } from 'zustand'
import { loadYouTubeApi, type YTPlayer } from '@/core/youtube'
import { MAC_APP } from '@/core/platform'
import { NOT_ON_MAC, noYouTube, useYouTube, youTubeOff } from '@/core/noYouTube'
import { externalTrack, startDesktop, startExternal, stopSession } from '@/core/session'
import { setAutomix, useMix } from '@/core/mixer'
import { endlessPick } from '@/core/endless'
import { setIntroSource } from '@/core/intro'
import { usePlayback } from '@/state/playback'
import type { Track } from '@/core/lyrics/types'
import { YT_KEY_STORAGE, type SearchItem } from '@/core/ytsearch'
import { findMashup, markTransition } from '@/core/transitions'
import { beatError, enterAt, leaveAt, nudge, restoreAt } from '@/core/djmix'
import { APART, fallbackPlan, layout, planTransition, type PairInfo, type Technique, type TxPlan } from '@/core/djplan'
import { gridZero, runTransition, type Run } from '@/core/mixRun'
import { heardPhase, learnBeat, likedMoves, rememberChange, SOON } from '@/core/djMemory'
import { awake, loadSounds, logMix, playLayers, wakeLayers, type LayerHandle, type Loaded } from '@/core/mixLayers'
import { tempo as beatFeed } from '@/core/audio'
import { useCast } from '@/core/cast'
import { markAuto } from '@/core/taste'
import { pairFit, type Traits } from '@/core/djfit'
import type { SongList } from '@/core/ytlist'
import type { Lyrics } from '@/core/lyrics/types'
import { bpmFor, energyFor, keyFor } from '@/core/tempo'
import { hushOthers } from '@/core/hush'
import { loadLyrics } from '@/core/lyrics/lrclib'
import { genreOf, prepareYouTube } from '@/core/intro'
import { showToast } from '@/state/toast'
import { resolveArtwork } from '@/core/artwork'
import { screenEl } from './tile'
import { useSettings } from '@/state/settings'
import { save } from '@/state/save'

interface PlayerState {
  queue: SearchItem[]
  index: number // -1 when nothing has played
  active: boolean // this player drives HibiQ right now
  playing: boolean
  loading: boolean
  error: string | null
  volume: number // 0-100
  /** Lock queue: no endless mix after the last song */
  lock: boolean
  /** what the endless mix is doing, for the queue panel */
  mixNote: string | null
  /** DJMIZ: what it is doing right now, for the bar and the queue */
  blend: Blend
  /** a mashup of the song on now was found: the listener is asked before it plays */
  mashAsk: MashAsk | null
  /** the playlist or album added by its link; the songs carry its id */
  list: { id: string; title: string; n: number } | null
  /** the songs to come are in a mixed order */
  shuffle: boolean
}
export interface MashAsk { for: string; key: string; mashup: SearchItem; partner: SearchItem }

export interface Blend {
  /** off; finding: looking for a song or its mix point; lined: ready and waiting; blending: both play */
  phase: 'off' | 'finding' | 'lined' | 'blending'
  /** where the blend starts in this song, and how long it lasts (ms) */
  at?: number
  fade?: number
  bpm?: [number, number]
  matched?: boolean
  /** how the planner joins this pair */
  technique?: Technique
  from?: SearchItem
  to?: SearchItem
}
const OFF: Blend = { phase: 'off' }

const VOL_KEY = 'hibiq.search-volume'
const LOCK_KEY = 'hibiq.queue-lock'
const savedVol = Number(localStorage.getItem(VOL_KEY))

export const usePlayer = create<PlayerState>(() => ({
  queue: [],
  index: -1,
  active: false,
  playing: false,
  loading: false,
  error: null,
  volume: Number.isFinite(savedVol) && localStorage.getItem(VOL_KEY) !== null ? savedVol : 80,
  lock: localStorage.getItem(LOCK_KEY) === '1',
  mixNote: null,
  blend: OFF,
  mashAsk: null,
  list: null,
  shuffle: false,
}))
const set = usePlayer.setState
const get = usePlayer.getState

let yt: YTPlayer | null = null // the player that plays
let spare: YTPlayer | null = null // the one that preloads
let spareId = '' // what the spare holds
let spareReady = false
let making: Promise<YTPlayer> | null = null
let makingSpare: Promise<YTPlayer> | null = null
let owns = false // this player currently drives HibiQ's session
let fails = 0 // videos in a row that would not play
let badId = '' // the spare could not play this one: do not try it again
let stale = false // the player still holds a song that was removed from the queue
let proven = !MAC_APP // it has played once: on a Mac the others go on until it is known to work
let before: 'desktop' | 'none' = 'none' // what a Mac goes back to if it does not
let holding = false // a room starts this song at a scheduled time: buffer it, then wait

/* ---------------- room hooks (set by the room; no import cycle) ---------------- */

interface RoomHooks {
  /** a listen-together room will start new songs itself */
  holds: () => boolean
  /** a room member's player does not move on by itself when a song ends */
  follows: () => boolean
  /** YouTube refuses the room's song here; true: the room goes on with its words */
  refused?: () => boolean
}
let hooks: RoomHooks = { holds: () => false, follows: () => false }
// the lyric intro check asks what we know about a video (chapters, kind, album length)
setIntroSource((id) => get().queue.find((q) => q.videoId === id) ?? null)
export const setRoomHooks = (h: RoomHooks) => (hooks = h)

export const current = () => get().queue[get().index] ?? null
export const position = () => (yt && owns ? yt.getCurrentTime() * 1000 : 0)
export const duration = () => {
  const d = yt && owns ? yt.getDuration() * 1000 : 0
  return d > 0 ? d : (current()?.durationMs ?? 0)
}
/** the next song in the queue, if any */
export const upNext = () => get().queue[get().index + 1] ?? null

let qn = 0
/** a queue entry with an id of its own, so lists can follow it as it moves */
const entry = (it: SearchItem): SearchItem => ({ ...it, qid: `q${++qn}` })
const toTrack = (it: SearchItem): Track => ({ id: `yt:${it.videoId}`, title: it.title, artist: it.artist, album: '', durationMs: it.durationMs, artUrl: it.thumb || undefined })

function makeYT(className: string, first: string | undefined, onState: (p: YTPlayer, s: number) => void, onError: (p: YTPlayer, code: number) => void): Promise<YTPlayer> {
  return loadYouTubeApi().then(
    () =>
      new Promise<YTPlayer>((resolve, reject) => {
        const host = document.createElement('div')
        host.className = className
        const el = document.createElement('div')
        host.appendChild(el)
        // both players live in the mini player's screen (see tile.ts) and never move in the page:
        // moving an iframe reloads it. `live` marks the one to show.
        screenEl().appendChild(host)
        let p: YTPlayer
        const late = window.setTimeout(() => { host.remove(); reject(new Error('The YouTube player did not start')) }, 20_000)
        try {
          p = new window.YT!.Player(el, {
            width: 356,
            height: 200,
            // no videoId key at all for an empty player: YouTube throws "Invalid video id" on undefined
            ...(first ? { videoId: first } : {}),
            playerVars: { autoplay: first ? 1 : 0, playsinline: 1, controls: 0, disablekb: 1, rel: 0, origin: location.origin },
            events: {
              onReady: () => { window.clearTimeout(late); resolve(p) },
              onStateChange: (e: { data: number }) => onState(p, e.data),
              onError: (e: { data: number }) => onError(p, e.data),
              // the Mac's frame only: YouTube could not be reached
              onUnreachable: () => { window.clearTimeout(late); host.remove(); reject(new Error('YouTube unreachable')) },
            },
          })
        } catch (e) {
          window.clearTimeout(late)
          host.remove()
          reject(e as Error)
        }
      }),
  )
}

/** show the player that plays; the spare sits behind it */
function showLive() {
  for (const p of [yt, spare]) p?.getIframe?.().parentElement?.toggleAttribute('data-live', p === yt)
}

// -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering
function onState(p: YTPlayer, s: number) {
  if (p === spare) {
    if (mixing) return // it is part of a blend, not waiting
    // the spare buffers the next song muted, then waits at its start
    if (s === 1 && !spareReady) {
      p.pauseVideo()
      p.seekTo(0, true)
      spareReady = true
      spareAt = 0
    }
    return
  }
  if (p !== yt) return
  // another source took over while this was loading
  if (s === 1 && !owns) return p.pauseVideo()
  if (s === 1) fails = 0
  if (s === 1 && !proven) {
    proven = true
    hushOthers()
  }
  if (mixing && s === 3) return // a beat roll jumps back; that is not loading
  if (s === 1 && holding) {
    // buffered: hold at the start until the room's scheduled start (its follower presses play)
    holding = false
    p.pauseVideo()
    p.seekTo(0, true)
    p.unMute?.()
    set({ loading: false, playing: false })
    return
  }
  if (s === 0 && mixing) return mixing.run ? mixing.run.land() : next(true) // it ended a little early: hand over now
  if (s === 0) next(true)
  else if (s === 1) set({ playing: true, loading: false, error: null })
  else if (s === 2) set({ playing: false })
  else if (s === 3) set({ loading: true })
}
function onError(p: YTPlayer, code: number) {
  if (p === spare) {
    badId = spareId
    spareId = '' // the next song will not play here; it loads normally (and fails there, visibly)
    return
  }
  if (p !== yt) return
  // the old song failed halfway through a blend: the next one is already heard, so go on with it
  if (mixing?.run) return mixing.run.land()
  settleBlend()
  console.warn('[search] YouTube player error', code)
  if (MAC_APP && hooks.follows() && hooks.refused?.()) return
  if (++fails >= 5) {
    fails = 0
    return set({ error: "These videos can't be played here. Search for another song.", loading: false, playing: false })
  }
  set({ error: "That video can't be played here. Skipping.", loading: false })
  const id = current()?.qid
  window.setTimeout(() => owns && current()?.qid === id && next(true), 1200)
}

function makePlayer(first: string): Promise<YTPlayer> {
  making ??= makeYT('sp-yt', first, onState, onError).then(
    (p) => {
      p.setVolume(get().volume)
      return p
    },
    (e: Error) => {
      making = null
      throw e
    },
  )
  return making
}

function bindSession(it: SearchItem) {
  if (useMix.getState().on) setAutomix(false) // Automix would fight over the session
  const track = toTrack(it)
  markAuto(track.id, !!it.mix)
  if (usePlayback.getState().mode === 'mix' && owns) return externalTrack(track)
  owns = true
  document.body.dataset.ytOn = '1'
  set({ active: true })
  startExternal({
    track,
    position,
    playing: () => get().playing,
    toggle,
    seek,
    setRate: (r) => yt?.setPlaybackRate?.(r),
    buffering: () => get().loading || yt?.getPlayerState() === 3,
  })
}

async function load(it: SearchItem, auto = false) {
  settleBlend()
  unbend(true)
  plan = null
  stale = false
  // a question about the last song's mashup is moot now
  if (get().mashAsk && get().mashAsk!.for !== it.qid) set({ mashAsk: null })
  set({ loading: true, error: null, blend: OFF, ...(get().mixNote === NO_FIT ? { mixNote: null } : {}) })
  // a song the owner started: whatever else is playing on this PC fades out and pauses while this loads
  if (!auto) {
    if (proven) hushOthers()
    wakeLayers()
  }
  if (!owns) before = usePlayback.getState().mode === 'desktop' ? 'desktop' : 'none'
  bindSession(it)
  holding = hooks.holds()
  try {
    if (spare && spareId === it.videoId) {
      // the spare already has it buffered: swap the two players
      const old = yt
      yt = spare
      spare = old
      spareId = ''
      const ready = spareReady
      spareReady = false
      old?.pauseVideo()
      old?.mute()
      yt.unMute?.()
      yt.setVolume(get().volume)
      yt.setPlaybackRate?.(1)
      if (holding && ready) {
        holding = false
        yt.seekTo(0, true)
        set({ loading: false, playing: false })
      } else if (!holding) {
        yt.seekTo(0, true)
        yt.playVideo()
      } else {
        yt.mute()
        yt.playVideo()
      }
    } else if (!yt) {
      const made = await makePlayer(it.videoId)
      if (youTubeOff()) return
      yt = made
      if (!owns) return yt.pauseVideo()
      if (holding) yt.mute()
    } else {
      if (holding) yt.mute()
      yt.setPlaybackRate?.(1)
      yt.loadVideoById({ videoId: it.videoId, startSeconds: 0 })
    }
    const now = current()
    if (now && now.videoId !== it.videoId) yt.loadVideoById({ videoId: now.videoId, startSeconds: 0 })
    showLive()
  } catch {
    if (!youTubeOff()) set({ loading: false, error: 'Could not load the YouTube player. Check your connection.' })
  }
}
/** a room goes on without this player's sound: it holds no song until the room starts one here again */
export function letGo() {
  owns = holding = false
  delete document.body.dataset.ytOn
  yt?.pauseVideo()
  set({ queue: [], index: -1, active: false, playing: false, loading: false, error: null })
}
/** the Mac app's player turned out not to work: leave as if it was never started, and say so */
useYouTube.subscribe((s) => {
  if (!s.off) return
  const asked = owns
  settleBlend()
  plan = null
  yt = spare = making = makingSpare = null
  spareId = ''
  spareReady = holding = stale = false
  owns = false
  delete document.body.dataset.ytOn
  screenEl().replaceChildren()
  set({ queue: [], index: -1, active: false, playing: false, loading: false, error: null, blend: OFF, mixNote: null, mashAsk: null, list: null, shuffle: false })
  if (!asked) return
  showToast(NOT_ON_MAC)
  if (before === 'desktop') startDesktop()
  else stopSession()
})

/** buffer a song on the spare player so it can start at once later */
export function preload(it: SearchItem | null) {
  if (youTubeOff() || mixing || !it || it.videoId === spareId || it.videoId === badId || it.videoId === current()?.videoId) return
  spareId = it.videoId
  spareReady = false
  makingSpare ??= makeYT('sp-yt spare', undefined, onState, onError).then(
    (p) => (spare = p),
    (e: Error) => {
      makingSpare = null
      throw e
    },
  )
  void makingSpare
    .then(() => {
      // the two players trade places at every song change: use whichever is the spare now, never the
      // one this promise made (it may be the one playing)
      const p = spare
      if (!p || mixing || spareId !== it.videoId) return
      p.mute()
      p.loadVideoById({ videoId: it.videoId, startSeconds: 0 })
    })
    .catch(() => (spareId = ''))
}

/** play a result now; it goes right after the current song so the queue keeps its place */
export function playNow(item: SearchItem) {
  if (noYouTube()) return
  const it = entry(item)
  const { queue, index } = get()
  const at = index + 1
  set({ queue: [...queue.slice(0, at), it, ...queue.slice(at)], index: at })
  void load(it)
}
export function playIndex(i: number, auto = false) {
  const it = get().queue[i]
  if (!it || noYouTube()) return
  // moving on by hand right after a change says something about the change
  if (!auto && change) judge(Date.now() - change.at > SOON)
  settleBlend()
  set({ index: i })
  void load(it, auto)
}
export function addToQueue(item: SearchItem) {
  if (noYouTube()) return
  const it = entry(item)
  const { queue, index } = get()
  // a song you add goes before any mix picks
  const firstMix = queue.findIndex((q, k) => k > index && q.mix)
  const q = firstMix < 0 ? [...queue, it] : [...queue.slice(0, firstMix), it, ...queue.slice(firstMix)]
  set({ queue: q })
  if (index < 0) playIndex(q.indexOf(it))
}
export function playNext(item: SearchItem) {
  if (noYouTube()) return
  const { queue, index } = get()
  if (index < 0) return playNow(item)
  const it = entry(item)
  const at = index + 1
  set({ queue: [...queue.slice(0, at), it, ...queue.slice(at)] })
}
export function removeAt(i: number) {
  const { queue, index } = get()
  if (i === index) {
    const q = queue.filter((_, k) => k !== i)
    if (!q.length) {
      yt?.pauseVideo()
      return set({ queue: q, index: -1, playing: false })
    }
    settleBlend()
    yt?.pauseVideo()
    stale = true
    set({ queue: q, index: Math.min(i, q.length) - 1, playing: false })
    return next(true)
  }
  set({ queue: queue.filter((_, k) => k !== i), index: i < index ? index - 1 : index })
}
export function moveItem(from: number, to: number) {
  const { queue, index } = get()
  if (from === to || from < 0 || to < 0 || from >= queue.length || to >= queue.length) return
  const q = queue.slice()
  q.splice(to, 0, q.splice(from, 1)[0])
  const cur = queue[index]
  set({ queue: q, index: cur ? q.indexOf(cur) : -1 })
}
/** put the songs after the current one in this order (dragging in the queue) */
export function reorderUpcoming(ids: string[]) {
  const { queue, index } = get()
  // only the rows drawn are dragged; the rest of a long queue stays behind them
  const rest = queue.slice(index + 1, index + 1 + ids.length)
  const sorted = ids.map((id) => rest.find((q) => q.qid === id)).filter((q): q is SearchItem => !!q)
  if (sorted.length !== rest.length) return // the queue changed while dragging
  set({ queue: [...queue.slice(0, index + 1), ...sorted, ...queue.slice(index + 1 + ids.length)] })
}
export function clearUpcoming() {
  const { queue, index } = get()
  set({ queue: queue.slice(0, index + 1), shuffle: false })
}

/* ---------------- a playlist or album of the listener's own ---------------- */

/** the added list while any of its songs is still in the queue */
export const listOf = (s: PlayerState) => (s.list && s.queue.some((q) => q.list === s.list!.id) ? s.list : null)

/** put a whole list in the queue: after the songs already lined up and before the mix's picks. It starts when nothing is on */
export function addList(l: SongList) {
  if (noYouTube()) return
  const { queue, index, active } = get()
  const songs = l.items.map((it, nth) => entry({ ...it, list: l.id, nth }))
  const list = { id: l.id, title: l.title, n: songs.length }
  if (index < 0 || !active) {
    set({ queue: [...queue.slice(0, index + 1), ...songs], list, shuffle: false })
    return playIndex(index + 1 + Math.max(0, l.items.findIndex((it) => it.videoId === l.from)))
  }
  const firstMix = queue.findIndex((q, k) => k > index && q.mix)
  const at = firstMix < 0 ? queue.length : firstMix
  set({ queue: [...queue.slice(0, at), ...songs, ...queue.slice(at)], list, shuffle: false })
}
export function removeList() {
  const { queue, index, list } = get()
  set({ queue: queue.filter((q, k) => k <= index || q.list !== list?.id), list: null, shuffle: false })
}

let order: (string | undefined)[] = [] // the queue as it was before shuffling
/** mix up the songs to come, or put them back in their own order: on from this song, then the ones it had not reached */
export function setShuffle(shuffle: boolean) {
  settleBlend()
  const { queue, index } = get()
  const rest = queue.slice(index + 1)
  const mine = rest.filter((q) => !q.mix)
  if (shuffle) {
    order = queue.map((q) => q.qid)
    for (let i = mine.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[mine[i], mine[j]] = [mine[j], mine[i]]
    }
  } else {
    const n = order.length
    // the song on may have been added while shuffling: count on from the last one that was in the order
    const here = queue.slice(0, index + 1).map((q) => order.indexOf(q.qid)).filter((i) => i >= 0).pop() ?? 0
    const place = (q: SearchItem) => {
      const i = order.indexOf(q.qid)
      return i < 0 ? n : (i - here + n) % n
    }
    mine.sort((a, b) => place(a) - place(b))
  }
  chosen = ''
  set({ queue: [...queue.slice(0, index + 1), ...mine, ...rest.filter((q) => q.mix)], shuffle })
}
/** play one song of the list; while shuffling, only that one moves up, so nothing is skipped */
export function playFromList(i: number) {
  const { index, shuffle } = get()
  if (!shuffle || i <= index) return playIndex(i)
  moveItem(i, index + 1)
  playIndex(index + 1)
}

const traitsOf = async (q: SearchItem): Promise<Traits> => {
  const [bpm, genre] = await Promise.all([bpmFor(q.title, q.artist).catch(() => 0), genreOf(q.title, q.artist).catch(() => '')])
  const [key, energy] = await Promise.all([keyFor(q.title, q.artist).catch(() => null), energyFor(q.title, q.artist).catch(() => null)])
  return { bpm, genre, key, energy }
}
let chosen = ''
/**
 * With shuffle and DJMIZ on, of the next few shuffled songs the one that mixes best with this one goes
 * next. Once per song, before the spare player starts to buffer; each song's traits are looked up once ever.
 */
async function chooseNext() {
  const cur = current()
  if (!get().shuffle || !djOn() || !cur?.qid || chosen === cur.qid || hooks.follows() || mixing) return
  chosen = cur.qid
  const next = get().queue.slice(get().index + 1, get().index + 6).filter((q) => !q.mix)
  if (next.length < 2) return
  const late = new Promise<null>((r) => setTimeout(() => r(null), 7000))
  const got = await Promise.race([Promise.all([cur, ...next].map(traitsOf)), late])
  const now = get()
  // too late, or the queue changed meanwhile: the shuffled order stands
  if (!got || !now.shuffle || mixing || now.queue[now.index]?.qid !== cur.qid || next.some((q, k) => now.queue[now.index + 1 + k]?.qid !== q.qid)) return
  const fit = got.slice(1).map((t) => pairFit(got[0], t).score)
  const best = fit.indexOf(Math.max(...fit))
  if (best > 0) moveItem(now.index + 1 + best, now.index + 1)
}

// what went wrong with a song is said out loud
usePlayer.subscribe((s, was) => void (s.error && s.error !== was.error && showToast(s.error)))

/** the mix ran dry: shown in the queue and as a note when the music stops */
export const NO_FIT = 'The mix found no song that fits your taste. Search for one to keep going.'

export function next(auto = false) {
  // in a room, a member's player waits for the room's next song instead of moving on alone
  if (auto && hooks.follows()) return set({ playing: false })
  settleBlend()
  const { queue, index } = get()
  if (index + 1 < queue.length) return playIndex(index + 1, auto)
  if (!get().lock) {
    const at = current()?.qid
    const mine = owns
    void extend().then((ok) => {
      // the listener chose something else while the mix was searching
      if (current()?.qid !== at || owns !== mine) return
      if (ok) playIndex(get().index + 1, auto)
      else {
        // never stop without saying why; pressed by hand, this song simply plays on
        set({ loading: false, mixNote: NO_FIT, ...(auto ? { playing: false } : {}) })
        showToast(NO_FIT)
      }
    })
    return
  }
  if (auto) set({ playing: false })
}
export function prev() {
  settleBlend()
  const { index } = get()
  if (position() > 3000 || index <= 0) return yt?.seekTo(0, true)
  playIndex(index - 1)
}
export function toggle() {
  if (get().playing) pause()
  else play()
}
export function play() {
  if (get().playing || !get().queue.length) return
  // the player never came up (no network at the time): try the song again
  if (!yt) return get().loading ? undefined : playIndex(Math.max(0, get().index))
  if (stale) return playIndex(Math.max(0, get().index))
  hushOthers()
  wakeLayers()
  yt.playVideo()
}
export function pause() {
  settleBlend()
  if (!yt || !get().playing) return
  yt.pauseVideo()
  // YouTube reports the pause a moment later: until then the mix would start again, past its point
  set({ playing: false })
}
/** after a jump YouTube reports the old place for a moment: the mix does not look until then (performance.now ms) */
let landed = 0
export function seek(ms: number) {
  settleBlend()
  landed = performance.now() + 1000
  yt?.seekTo(ms / 1000, true)
  // jumping past the mix point means the owner wants to hear the end: blend over the last seconds
  if (plan && ms > plan.at) {
    plan.at = Math.max(ms + 2000, duration() - plan.tx.total - 1500)
    showPlan()
  }
}
export function setVolume(v: number) {
  const volume = Math.round(Math.max(0, Math.min(100, v)))
  if (mixing?.run) mixing.layers?.volume(volume) // the running transition sets both players from the new volume
  else yt?.setVolume(volume)
  save(VOL_KEY, String(volume))
  set({ volume })
}
export function setLock(lock: boolean) {
  save(LOCK_KEY, lock ? '1' : '0')
  set({ lock, mixNote: lock ? 'Queue locked: the mix is off' : null })
  if (lock) set({ queue: get().queue.filter((q, k) => k <= get().index || !q.mix) })
}

/* ---------------- DJMIZ ---------------- */

interface Plan {
  key: string
  /** when this song starts to leave (ms into it) and where the next one is first heard (ms into it) */
  at: number
  enter: number
  tx: TxPlan
  pair: PairInfo
  /** the recordings the transition plays, ready */
  sounds: Loaded[]
  /** both songs' beats were heard before: where they fall (ms), to lay one on the other */
  sync?: [number, number]
  bpm: [number, number]
  /** the next song's lyrics and their shift, to hide the step back to normal speed */
  lyrics: Lyrics | null
  shift: number
  /** a sung line of this song just before it leaves: what a beat roll chops (ms into it) */
  chop?: number
  retried?: boolean
}
/** the last few techniques, newest last */
/** with both beats known the next song starts this early, unheard, to be moved into place (ms) */
const ALIGN = 7000
/** the last change, until it is clear whether the listener kept the song */
let change: { a: SearchItem; b: SearchItem; tech: Technique; at: number } | null = null
function judge(ok: boolean) {
  if (change) rememberChange(change.a, change.b, change.tech, ok)
  change = null
}
let recent: Technique[] = []
let plan: Plan | null = null
let planning = ''
let spareAt = 0 // where the spare waits (ms)
/** the transition under way: `wait` until the next song really plays, then `run` with its own sounds */
let mixing: { out: YTPlayer; in: YTPlayer; swapped: boolean; wait: number; run: Run | null; layers: LayerHandle | null; plan: Plan; tx: TxPlan } | null = null
/** a song left bent in speed after a blend: back to normal speed at `at` (ms into it) */
let bent: { p: YTPlayer; at: number } | null = null

/**
 * DJMIZ on: the only switch for blends, mashups and transitions on this player. Off means songs
 * follow each other plainly: no overlap, no mashup, no speed change. (Old Automix is separate.)
 */
export const djOn = (s: { djMix: boolean } = useSettings.getState()) => s.djMix
/** mashups: only inside DJMIZ, and only with their own switch on */
export const mashupsOn = (s: { djMix: boolean; autoTransitions: boolean } = useSettings.getState()) => djOn(s) && s.autoTransitions
// the mashup question goes when DJMIZ or mashups are switched off
useSettings.subscribe((s) => {
  if (!mashupsOn(s) && get().mashAsk) set({ mashAsk: null })
  if (!djOn(s)) stopDj()
})
const blends = () => djOn() && !hooks.holds() && !hooks.follows()
const pairKey = (a: SearchItem, b: SearchItem) => `${a.qid ?? a.videoId}>${b.qid ?? b.videoId}`
const bare = (it: SearchItem) => ({ title: it.title, artist: it.artist })

/** a song's lyrics and how much later they run in this video (the intro shift), for the mix points */
async function sheetOf(it: SearchItem) {
  const track = toTrack(it)
  const prep = await prepareYouTube(track).catch(() => null)
  const res = await loadLyrics(prep?.shift ? prep.lyricTrack : track).catch(() => null)
  return { lyrics: res?.status === 'ready' ? res.lyrics : null, shift: prep?.shift?.ms ?? 0 }
}

/** work out how this song goes into the next one; runs once per pair, well ahead of time */
async function makePlan(a: SearchItem, b: SearchItem) {
  const key = pairKey(a, b)
  if (planning === key) return
  planning = key
  fillCovers()
  set({ blend: { phase: 'finding', from: a, to: b } })
  const none = { lyrics: null, shift: 0 }
  const soon = <T,>(p: Promise<T>, fallback: T) => Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), 12_000))])
  // a mashup has two songs' beats and no lyrics of its own: blend over its ends
  const [sa, sb, ba, bb, ga, gb] = await Promise.all([
    a.transition ? none : soon(sheetOf(a), none),
    b.transition ? none : soon(sheetOf(b), none),
    a.transition ? 0 : soon(bpmFor(a.title, a.artist), 0),
    b.transition ? 0 : soon(bpmFor(b.title, b.artist), 0),
    a.transition ? '' : soon(genreOf(a.title, a.artist), ''),
    b.transition ? '' : soon(genreOf(b.title, b.artist), ''),
  ])
  const [ka, kb, ea, eb] = await Promise.all([
    a.transition ? null : soon(keyFor(a.title, a.artist), null),
    b.transition ? null : soon(keyFor(b.title, b.artist), null),
    a.transition ? null : soon(energyFor(a.title, a.artist), null),
    b.transition ? null : soon(energyFor(b.title, b.artist), null),
  ])
  const beatA = ba && 60_000 / ba
  const beatB = bb && 60_000 / bb
  // the places first, for a blend of the usual length: the beat has to be known just there
  const near = leaveAt(sa.lyrics, duration(), 9000, sa.shift, beatA * 4)
  const heard = [heardPhase(a.videoId, near, beatA), heardPhase(b.videoId, enterAt(sb.lyrics, 9000, sb.shift, b.durationMs, beatB * 4), beatB)]
  const pair: PairInfo = {
    outBpm: ba, inBpm: bb, outGenre: ga, inGenre: gb, outKey: ka, inKey: kb, outEnergy: ea ?? undefined, inEnergy: eb ?? undefined,
    recent, moves: useSettings.getState().mixMoves, chop: !!sa.lyrics && sa.lyrics.timing !== 'estimated',
    sync: heard.every((h) => h !== null), sounds: awake() && !useCast.getState().device, liked: likedMoves(),
  }
  let tx = window.__hibiqPlan?.(ba, bb) ?? planTransition(pair)
  let sounds = await soon(loadSounds(tx), null)
  if (!sounds) (tx = planTransition({ ...pair, sounds: false })), (sounds = [])
  const now = current()
  const then = upNext()
  if (!now || !then || pairKey(now, then) !== key || !blends()) return void (planning = '')
  const total = duration()
  let at = leaveAt(sa.lyrics, total, tx.total, sa.shift, beatA * 4)
  // already past it (a long search, or a seek): use the end of the song instead
  if (position() > at) at = Math.max(position() + 3000, total - tx.total - 1500)
  // the last line sung within 8 s of leaving, for a vocal chop
  const line = sa.lyrics && sa.lyrics.timing !== 'estimated' ? [...sa.lyrics.lines].reverse().find((l) => l.start + sa.shift <= at && at - l.start - sa.shift < 8000) : undefined
  const enter = enterAt(sb.lyrics, tx.fade, sb.shift, b.durationMs, beatB * 4)
  // read again at the final places: they may lie in another part of the song
  const pa = heardPhase(a.videoId, at, beatA)
  const pb = heardPhase(b.videoId, enter, beatB)
  const sync: Plan['sync'] = tx.technique === 'beatBlend' && pa !== null && pb !== null && enter >= ALIGN ? [pa, pb] : undefined
  if (tx.technique === 'beatBlend' && pair.sync && !sync) tx = layout('beatBlend', { ...pair, sync: false })
  plan = { key, at, enter, tx, pair, sounds, sync, bpm: [ba, bb], lyrics: sb.lyrics, shift: sb.shift, chop: line ? line.start + sa.shift : undefined }
  showPlan()
}
function showPlan() {
  const a = current()
  const b = upNext()
  if (!plan || !a || !b) return
  set({ blend: { phase: 'lined', at: plan.at, fade: plan.tx.total, bpm: plan.bpm, matched: plan.tx.tempo.matched, technique: plan.tx.technique, from: a, to: b } })
}

const stillNext = () => {
  const a = current()
  const b = upNext()
  return !!a && !!b && pairKey(a, b) === mixing?.plan.key
}
/** run four times a second while a song plays: plan the next blend, line the spare up, start on cue */
function mixTick() {
  // the queue changed under a blend: the song coming in is no longer the next one
  if (mixing && !mixing.swapped && !stillNext()) settleBlend()
  if (mixing || performance.now() < landed) return
  const a = current()
  const b = upNext()
  if (!a || !b || !blends()) {
    if (plan || planning) (plan = null), (planning = '')
    if (get().blend.phase === 'lined' || (get().blend.phase === 'finding' && b)) set({ blend: OFF })
    return
  }
  if (plan && plan.key !== pairKey(a, b)) (plan = null), (planning = '')
  if (!plan) {
    if (position() > 5000) void makePlan(a, b)
    return
  }
  if (!spare || !spareReady || spareId !== b.videoId) return
  // the next song runs muted through the tail, so that it has proved it plays before this one stops
  const lead = plan.sync ? ALIGN : 0
  const from = Math.max(0, plan.enter - plan.tx.tail - lead)
  if (spareAt !== from) {
    spareAt = from
    spare.seekTo(from / 1000, true)
  }
  const left = duration() - position()
  if (get().playing && position() >= plan.at - lead && left > 2500) startBlend(plan, a, b)
}

function startBlend(p: Plan, a: SearchItem, b: SearchItem) {
  const out = yt!
  const inc = spare!
  // a late start (a seek near the end) gets a short plain fade that still fits
  const left = duration() - position() - 800
  const tx = left < p.tx.total ? fallbackPlan(Math.min(7000, left)) : p.tx
  const asked = performance.now()
  inc.setVolume(0)
  inc.unMute?.()
  inc.setPlaybackRate?.(tx.tempo.in)
  inc.playVideo()
  let placed: { until: number } | null = null
  const wait = window.setInterval(() => {
    if (!mixing) return clearInterval(wait)
    if (inc.getPlayerState() === 1) {
      if (p.sync && tx === p.tx) {
        const now = performance.now()
        if (!placed) {
          const off = offBeat(p, tx, out, inc)
          const n = nudge(off.ahead, off.wrap, tx.tempo.in)
          placed = { until: now + n.ms }
          if (n.ms) inc.setPlaybackRate?.(n.rate)
        } else if (now >= placed.until) {
          inc.setPlaybackRate?.(tx.tempo.in)
          placed.until = Infinity
        }
        if (position() < p.at) return
        inc.setPlaybackRate?.(tx.tempo.in)
      }
      clearInterval(wait)
      return begin(mixing, a, b)
    }
    if (performance.now() - asked <= 4000) return
    // it would not start (an advert, a slow network): try once more a little later, then give up
    // and let this song finish and change the plain way
    settleBlend()
    const later = position() + 8000
    p.at = !p.retried && later < duration() - p.tx.total - 1500 ? later : Infinity
    p.retried = true
    if (p.at === Infinity) set({ blend: OFF })
    else showPlan()
  }, 40)
  mixing = { out, in: inc, swapped: false, wait, run: null, layers: null, plan: p, tx }
}

/** how far the next song's beat will be from this one's halfway through the blend */
function offBeat(p: Plan, tx: TxPlan, out: YTPlayer, inc: YTPlayer) {
  const [ra, rb] = [tx.tempo.out, tx.tempo.in]
  const posA = out.getCurrentTime() * 1000
  const togo = Math.max(0, p.at - posA)
  return beatError(
    { pos: posA + togo + (tx.fade / 2) * ra, phase: p.sync![0], beat: 60_000 / p.bpm[0], rate: ra },
    { pos: inc.getCurrentTime() * 1000 + (togo + tx.fade / 2) * rb, phase: p.sync![1], beat: 60_000 / p.bpm[1], rate: rb },
  )
}

/** both songs play: start the planned transition and its recorded sounds on one beat grid */
function begin(m: NonNullable<typeof mixing>, a: SearchItem, b: SearchItem) {
  const { plan: p, out, in: inc } = m
  let { tx } = m
  const off = p.sync && tx === p.tx ? Math.round(offBeat(p, tx, out, inc).ahead) : null
  // it could not be laid on the beat: swap within a few bars, before two beats are heard as a stumble
  if (off !== null && Math.abs(off) > 60) tx = m.tx = layout('beatBlend', { ...p.pair, sync: false })
  // sounds made here would land late against a cast speaker, and a move built on one is nothing without it
  if (tx.sounds.length && (useCast.getState().device || !awake())) tx = m.tx = layout('quickSwap', p.pair)
  if (tx.tempo.out !== 1) out.setPlaybackRate?.(tx.tempo.out)
  const { zero, known } = gridZero(performance.now(), tx.beat, beatFeed)
  recent = [...recent, tx.technique].slice(-APART)
  logMix('start', { technique: tx.technique, beat: Math.round(tx.beat), zero: Math.round(zero), tail: Math.round(tx.tail), fade: Math.round(tx.fade), phaseKnown: known, offBeat: off })
  if (tx.sounds.length) m.layers = playLayers(p.sounds, { zeroPerf: zero, volume: get().volume })
  m.run = runTransition({
    out,
    inc,
    tx,
    zero,
    volume: () => get().volume,
    // only a line heard just now: a jump anywhere else is not buffered, and the song would stall
    anchor: tx.technique === 'beatRoll' && p.chop !== undefined && position() >= p.chop && position() - p.chop < 10_000 ? p.chop / 1000 : undefined,
    cue: tx.tail && p.enter < tx.tail ? p.enter / 1000 : undefined,
    onHand: handOver,
    onEnd: endBlend,
  })
  set({ blend: { phase: 'blending', at: p.at, fade: tx.total, bpm: p.bpm, matched: tx.tempo.matched, technique: tx.technique, from: a, to: b } })
}

/** at the hand-off: the incoming song becomes the current one (title, cover, colours, lyrics, clock) */
function handOver() {
  if (!mixing || mixing.swapped) return
  if (!stillNext()) {
    const over = mixing.out.getPlayerState() <= 0
    settleBlend()
    return over ? next(true) : undefined
  }
  mixing.swapped = true
  const it = upNext()
  const was = current()
  judge(true)
  if (was && it) change = { a: was, b: it, tech: mixing.tx.technique, at: Date.now() }
  yt = mixing.in
  spare = mixing.out
  spareId = ''
  spareReady = false
  stats.blends++
  plan = null
  planning = ''
  showLive()
  set({ index: get().index + 1, playing: true, loading: false, error: null })
  if (it) bindSession(it)
}
function endBlend() {
  if (!mixing) return
  const { out, in: inc, plan: p, tx } = mixing
  clearInterval(mixing.wait)
  mixing.run?.stop()
  mixing = null
  out.pauseVideo()
  out.mute()
  out.setPlaybackRate?.(1)
  inc.setVolume(get().volume)
  // YouTube cannot glide the speed: step it back once, where the next line starts
  if (tx.tempo.in !== 1) bent = { p: inc, at: restoreAt(p.lyrics, inc.getCurrentTime() * 1000, p.shift) }
  set({ blend: OFF })
}
/** put a bent song back to normal speed when its moment comes (or at once with `now`) */
function unbend(now = false) {
  if (!bent) return
  if (bent.p !== yt) return void (bent = null)
  if (now || !get().playing || bent.p.getCurrentTime() * 1000 >= bent.at) {
    bent.p.setPlaybackRate?.(1)
    bent = null
  }
}
let lastHeard = 0
/** remember where this song's beat falls while it plays alone at normal speed and something listens */
function hearBeat() {
  const it = current()
  const on = beatFeed.lastOnset
  if (!it || mixing || bent || !get().playing || on === lastHeard || !djOn()) return
  lastHeard = on
  const bpm = plan?.bpm[0]
  if (!bpm || !gridZero(performance.now(), 60_000 / bpm, beatFeed).known) return
  learnBeat(it.videoId, position() - (performance.now() - on), 60_000 / bpm)
}
/** DJMIZ was switched off: everything it was doing stops at once, also halfway through a transition */
function stopDj() {
  settleBlend()
  unbend(true)
  plan = null
  planning = ''
  if (get().blend.phase === 'lined' || get().blend.phase === 'blending') set({ blend: OFF })
}
/** something interrupted the blend (pause, seek, skip): finish it now, or undo it if it only just began */
function settleBlend() {
  if (!mixing) return
  mixing.layers?.stop()
  if (mixing.swapped) return endBlend()
  const { out, in: inc } = mixing
  clearInterval(mixing.wait)
  mixing.run?.stop()
  mixing = null
  inc.pauseVideo()
  inc.mute()
  inc.setPlaybackRate?.(1)
  inc.seekTo(spareAt / 1000, true)
  out.setPlaybackRate?.(1)
  out.setVolume(get().volume)
  if (plan) showPlan()
}
window.setInterval(() => {
  if (!get().active || !yt) return
  unbend()
  hearBeat()
  if (change && Date.now() - change.at > SOON) judge(true)
  mixTick()
  void offerMashup()
}, 250)

/* ---------------- endless mix ---------------- */

let extending: Promise<boolean> | null = null
/**
 * Backoff for the background mix: at most 3 tries per song, 30 s apart. 3.5 retried every second
 * while under 45 s were left, and each try could cost 300 quota units, so one song end could spend
 * the whole day's YouTube quota and break search and switching after it.
 */
const tries = { at: -1, n: 0, next: 0 }
function mayExtend() {
  const i = get().index
  if (tries.at !== i) Object.assign(tries, { at: i, n: 0, next: 0 })
  return tries.n < 3 && Date.now() >= tries.next
}
/** a mashup is only offered while a song is starting: found later than this, it stays unsaid for that play */
export const OFFER_MS = 10_000
let offered: string | undefined
/**
 * With mashups on, look for a popular mashup of each song as it starts and ask about it. It never plays
 * by itself, and never after another mashup. Called four times a second.
 */
async function offerMashup(): Promise<void> {
  const cur = current()
  if (!cur?.qid || cur.qid === offered || !get().playing) return
  offered = cur.qid
  if (!mashupsOn() || get().lock || cur.transition || cur.list || hooks.holds() || hooks.follows() || saidNo().includes(songKey(cur))) return
  const heard = performance.now()
  const hit = await (window.__hibiqTransitions?.findMashup ?? findMashup)(localStorage.getItem(YT_KEY_STORAGE) ?? '', bare(cur), get().queue).catch(() => null)
  if (!hit || performance.now() - heard > OFFER_MS || !mashupsOn() || get().lock || current()?.qid !== cur.qid) return
  const ask: MashAsk = { for: cur.qid, key: songKey(cur), mashup: hit.mashup, partner: hit.partner }
  set({ mashAsk: ask })
  window.setTimeout(() => get().mashAsk === ask && set({ mashAsk: null }), ASK_MS) // no answer means no
}

const NO_KEY = 'hibiq.mashup-no'
const ASK_MS = 12_000
const songKey = (s: { title: string; artist: string }) => `${s.artist}|${s.title}`.toLowerCase()
const saidNo = () => readJson<string[]>(NO_KEY, [])

/** the listener's answer to "There's a mashup of this song. Play it now?": yes plays it at once, and the queue carries on after it */
export function answerMashup(yes: boolean) {
  const ask = get().mashAsk
  if (!ask) return
  set({ mashAsk: null })
  if (!mashupsOn()) return // DJMIZ or mashups were switched off since the question: nothing to add
  if (!yes) return save(NO_KEY, JSON.stringify([ask.key, ...saidNo().filter((k) => k !== ask.key)].slice(0, 300)))
  const cur = current()
  if (!cur || cur.qid !== ask.for || get().lock) return
  const pair = { from: bare(cur), to: bare(ask.partner) }
  markTransition(ask.mashup.videoId, pair)
  const { queue, index } = get()
  const it = entry({ ...ask.mashup, title: `${cur.title} (mashup)`, mix: true, transition: true })
  set({ queue: [...queue.slice(0, index + 1), it, ...queue.slice(index + 1)], mixNote: null })
  playIndex(index + 1)
}

/** add one mix song after the queue; resolves false when none could be found */
function extend(): Promise<boolean> {
  extending ??= (async () => {
    tries.n++
    tries.next = Date.now() + 30_000
    const { queue, index } = get()
    const recent = queue.slice(Math.max(0, index - 4), index + 1).reverse()
    if (!recent.length) return false
    set({ mixNote: 'Finding the next song for the mix', blend: { phase: 'finding', from: queue[index] } })
    const pick = await endlessPick(recent, queue).catch(() => null)
    if (!pick || get().lock) {
      set({ mixNote: pick ? null : NO_FIT, blend: OFF })
      return false
    }
    set({ queue: [...get().queue, entry({ ...pick, mix: true })], mixNote: null })
    return true
  })().finally(() => (extending = null))
  return extending
}

// near the end of a song: line up a mix song when the queue is about to run out, and preload what's next
window.setInterval(() => {
  const s = get()
  if (!s.active || !yt || s.index < 0 || hooks.follows()) return
  const left = duration() - position()
  // a blend leaves the song well before its end, so its next song has to be known by the middle
  const lead = blends() ? Math.max(90_000, duration() * 0.7) : 45_000
  if (left < lead && !upNext() && !s.lock && mayExtend()) void extend()
  void chooseNext()
  // buffer the next song early (8 s in) so a skip swaps players instead of loading from scratch
  if (position() > 8000 || left < 25_000) preload(upNext())
}, 1000)

/* ---------------- covers: the queue, the bar and the colours all show the same picture ---------------- */

/** a better cover for a queued video (the album's, not a video frame) */
function setCover(videoId: string, url: string | undefined) {
  if (!url || url.startsWith('data:') || !get().queue.some((q) => q.videoId === videoId && q.thumb !== url)) return
  set({ queue: get().queue.map((q) => (q.videoId === videoId ? { ...q, thumb: url } : q)) })
}
usePlayback.subscribe((s, was) => {
  if (s.track?.artUrl !== was.track?.artUrl && s.track?.id.startsWith('yt:')) setCover(s.track.id.slice(3), s.track.artUrl)
})
const looked = new Set<string>()
let filling = false
/** look up album covers for the songs coming up that only have a video frame; one at a time */
export function fillCovers() {
  if (filling) return
  filling = true
  void (async () => {
    for (let n = 0; n < 8; n++) {
      const it = get().queue.slice(Math.max(0, get().index + 1)).find((q) => !q.transition && !looked.has(q.videoId) && (!q.thumb || /ytimg\.com/.test(q.thumb)))
      if (!it) break
      looked.add(it.videoId)
      const art = await resolveArtwork(toTrack(it)).catch(() => null)
      if (art && art.source !== 'generated') setCover(it.videoId, art.url)
    }
  })().finally(() => (filling = false))
}

// another source took over HibiQ (Spotify, demo, files): stop ours
// (only when the mode really changes: leaving a desktop player clears its media first, while the mode
// still says desktop, and that used to switch this player off before its first song began)
usePlayback.subscribe((s, was) => {
  if (owns && s.mode !== was.mode && s.mode !== 'mix') {
    owns = false
    delete document.body.dataset.ytOn
    settleBlend()
    yt?.pauseVideo()
    set({ active: false, playing: false, blend: OFF })
  }
})

/** counters for tests: how often our code seeks or reloads the active player */
export const stats = { seeks: 0, loads: 0, swaps: 0, blends: 0 }
declare global {
  interface Window {
    __hibiqSearchPlayer?: typeof usePlayer
    __hibiqSearch?: unknown
    /** tests: force a transition plan for a pair (by their two tempos) */
    __hibiqPlan?: (outBpm: number, inBpm: number) => TxPlan | null
    /** tests: a stand-in mashup finder */
    __hibiqTransitions?: { findMashup?: typeof findMashup }
  }
}
window.__hibiqSearchPlayer = usePlayer
window.__hibiqSearch = { playNow, playIndex, next, prev, toggle, seek, addToQueue, stats, plan: () => plan, active: () => yt, spare: () => spare, extend }
