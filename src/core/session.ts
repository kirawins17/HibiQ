/**
 * Session: owns the active playback source, reacts to track changes (lyrics, palette, offset)
 * and feeds the shared clock. Exactly one source runs at a time.
 */
import { SYSTEM } from '@/core/platform'
import { liveDelayMs, offer, useCast } from './cast'
import { armExit } from './localFx'
import { desktopTrackId, isAd, isIdle } from './media'
import { isVideoSource, parseVideoTitle } from '@/core/lyrics/videoTitle'
import { clock } from './clock'
import { forgetLyrics, loadLyrics, lyricsFromRecord, mashupRecord } from './lyrics/lrclib'
import { lyricsFromLrc, lyricsFromPlain } from './lyrics/lrc'
import type { Lyrics, Track } from './lyrics/types'
import { DEFAULT_PALETTE, extractPalette } from './palette'
import { stopAudio, audioKind } from './audio'
import { usePlayback } from '@/state/playback'
import { useSettings } from '@/state/settings'
import { DEMO_LRC, DEMO_TRACK, demoArt } from './demo'
import { connectBridge, sendCommand, type BridgeMsg } from './bridge'
import { decidePlayer } from './whichPlayer'
import { mergeArtists, splitArtists } from './meta'
import { forgetArtwork, resolveArtwork, type Artwork } from './artwork'
import { prepareYouTube, videoInfo } from './intro'
import { transitionFor } from './transitions'
import { useIntroNote } from '@/state/introNote'
import { save } from '@/state/save'

let stopCurrent: ((forNext: boolean) => void) | null = null
let trackAbort: AbortController | null = null
let currentId: string | null = null

const pb = () => usePlayback.getState()

function applyOffset() {
  const id = pb().track?.id
  const st = useSettings.getState()
  // the owner's own nudge plus a video's intro shift (both remembered per song), plus, while HibiQ's
  // sound is cast live, the time the speaker plays behind this PC
  clock.offset = (id ? (st.offsets[id] ?? 0) + (st.introShifts?.[id] ?? 0) : 0) + liveDelayMs()
}
useSettings.subscribe(applyOffset)
useCast.subscribe((s, was) => liveDelayMs(s) !== liveDelayMs(was) && applyOffset())

/** the track as the player reported it (before a looked-up cover replaced its picture) */
let reported: Track | null = null

/** the cover lookup still under way, if any: a lyrics-only re-check that cancels it must run it again */
let artPending: AbortController | null = null
/** the real (not generated) cover showing now, if there is one */
let realArt: string | null = null

/** Cover, palette and credits for the track, applied live; resolves true when a real cover shows. */
function artFor(track: Track, ac: AbortController, keep = false): Promise<boolean> {
  // `keep` (a re-check): nothing changes until the final answer, and a generated cover never replaces a real one
  const apply = (a: Artwork, final = false) => {
    if (ac.signal.aborted) return
    const cur = pb().track
    if (keep && (!final || (a.source === 'generated' && realArt === cur?.artUrl))) return
    realArt = a.source === 'generated' ? null : a.url
    const base = cur?.id === track.id ? cur : track
    pb().set({ track: { ...base, artUrl: a.url, artists: mergeArtists(a.meta?.artists ?? [], base.artists ?? []) }, palette: a.palette })
  }
  if (track.id.startsWith('demo:')) {
    return (track.artUrl ? extractPalette(track.artUrl) : Promise.resolve(DEFAULT_PALETTE)).then((palette) => {
      if (!ac.signal.aborted) pb().set({ palette })
      return true
    })
  }
  artPending = ac
  return resolveArtwork(track, ac.signal, apply)
    .then((a) => (apply(a, true), a.source !== 'generated'))
    .catch(() => false)
    .finally(() => { if (artPending === ac) artPending = null })
}

/**
 * LRCLIB lookup for the track, applied live. Resolves true when lyrics (or a confirmed
 * instrumental) were set, false when not, null when a newer track superseded it.
 */
async function lyricsFor(track: Track, ac: AbortController, keepOnError = false): Promise<boolean | null> {
  try {
    // a transition or mashup between two songs: only a sheet synced to this very mashup fits (3.9:
    // looked up by the video's own title); otherwise none is shown, never a guess
    if (transitionFor(track.id)) {
      const raw = videoInfo(track.id.slice(3))?.rawTitle ?? track.title
      const rec = await mashupRecord(raw, track.durationMs, ac.signal).catch(() => null)
      if (ac.signal.aborted) return null
      const got = rec ? lyricsFromRecord(rec, track) : null
      pb().set({ lyrics: got?.status === 'ready' ? got : { status: 'instrumental' } })
      return true
    }
    // a YouTube video may run longer than the album track (an intro, a skit). LRCLIB's records that
    // claim the video's length proved unreliable in tests (some are album syncs with the video's
    // length), so the album cut's lyrics are used and shifted past the intro: a line is never early.
    const prep = track.id.startsWith('yt:') ? await prepareYouTube(track, ac.signal).catch(() => null) : null
    if (ac.signal.aborted) return null
    let lyrics = prep?.shift ? await loadLyrics(prep.lyricTrack, ac.signal) : null
    if (ac.signal.aborted) return null
    if (prep && lyrics?.status !== 'ready') prep.shift = null
    if (!lyrics || lyrics.status !== 'ready') lyrics = await loadLyrics(track, ac.signal)
    if (ac.signal.aborted) return null
    // the length came in while this looked without it: the lookup that knows it answers instead
    if (!track.durationMs && reported?.id === track.id && reported.durationMs) return null
    if (prep?.shift && lyrics.status === 'ready' && !ac.signal.aborted) {
      const st = useSettings.getState()
      if (st.introShifts?.[track.id] === undefined) {
        st.setIntroShift(track.id, prep.shift.ms)
        useIntroNote.setState({ note: { id: track.id, ms: prep.shift.ms, sure: prep.shift.sure, at: Date.now() } })
      }
    }
    if (ac.signal.aborted) return null
    // a re-check that hits a network error keeps what is on screen
    if (keepOnError && lyrics.status === 'error' && pb().lyrics.status === 'ready') return false
    pb().set({ lyrics })
    // the lyrics record often credits features the player leaves out ("Kanye West; Dwele")
    const credit = lyrics.status === 'ready' ? lyrics.lyrics.credit : undefined
    if (credit) {
      const names = splitArtists(credit)
      const cur = pb().track
      if (cur && cur.id === track.id && names.some((n) => splitArtists(cur.artist).some((a) => a.toLowerCase() === n.toLowerCase()))) {
        pb().set({ track: { ...cur, artists: mergeArtists(cur.artists ?? splitArtists(cur.artist), names) } })
      }
    }
    return lyrics.status === 'ready' || lyrics.status === 'instrumental'
  } catch {
    return null // aborted by a newer track
  }
}

/** Track changed: fetch lyrics + palette. `preset` skips LRCLIB (local .lrc / demo). */
async function onTrack(track: Track | null, preset?: Lyrics | null) {
  if (track?.id === currentId) {
    // some players send the length after the title; the lyrics are matched by it
    if (track?.durationMs && reported && !reported.durationMs && trackAbort) {
      reported = { ...reported, durationMs: track.durationMs }
      pb().set({ track: { ...(pb().track ?? track), durationMs: track.durationMs } })
      if (preset === undefined) void lyricsFor(reported, trackAbort)
    }
    return
  }
  currentId = track?.id ?? null
  reported = track
  trackAbort?.abort()
  pb().set({ track, lyrics: track ? { status: 'loading' } : { status: 'idle' } })
  applyOffset()
  if (!track) return
  const ac = (trackAbort = new AbortController())
  // cover + palette + full credits: the player's picture if it is real, else a lookup, else a generated cover
  void artFor(track, ac)
  if (preset !== undefined) {
    pb().set({ lyrics: preset ? { status: 'ready', lyrics: preset } : { status: 'none' } })
    return
  }
  await lyricsFor(track, ac)
}

/** the player sent its picture after the title (browsers load it late): resolve the cover again */
function playerArtArrived(url: string) {
  if (!reported || reported.artUrl === url || !trackAbort || trackAbort.signal.aborted) return
  reported = { ...reported, artUrl: url }
  void artFor(reported, trackAbort)
}

export interface RecheckResult {
  /** a real cover (the player's or a looked-up one) is showing */
  art: boolean
  /** lyrics (or a confirmed instrumental) are showing */
  lyrics: boolean
  /** nothing to check, or a newer song replaced the track while checking */
  skipped?: boolean
}

let rechecking: { what: RecheckWhat; run: Promise<RecheckResult> } | null = null

/**
 * Re-check song: forget every cached cover and lyric answer for the current track (found ones and
 * remembered misses), look both up again and apply the results live. What is on screen stays until
 * the new answer arrives. A local file's own .lrc is kept; the demo has nothing to look up.
 */
export type RecheckWhat = 'both' | 'lyrics' | 'art'

export function recheckSong(what: RecheckWhat = 'both'): Promise<RecheckResult> {
  // the same check joins the one running; a different one waits its turn, so its own half really is looked up
  if (rechecking) return rechecking.what === what || rechecking.what === 'both' ? rechecking.run : rechecking.run.then(() => recheckSong(what))
  const run = (async (): Promise<RecheckResult> => {
    const t = reported
    if (!t || t.id !== pb().track?.id || t.id.startsWith('demo:')) return { art: false, lyrics: false, skipped: true }
    // a half that is still loading is cancelled below with the rest, so it is looked up again too
    const doArt = what !== 'lyrics' || !!artPending, doLyrics = what !== 'art' || pb().lyrics.status === 'loading'
    trackAbort?.abort()
    const ac = (trackAbort = new AbortController())
    await Promise.all([doLyrics && forgetLyrics(t), doArt && forgetArtwork(t)])
    if (ac.signal.aborted) return { art: false, lyrics: false, skipped: true }
    const cur = pb().lyrics
    const ownLrc = cur.status === 'ready' && cur.lyrics.source === 'local'
    const hasLyrics = cur.status === 'ready' || cur.status === 'instrumental'
    if (doLyrics && !hasLyrics) pb().set({ lyrics: { status: 'loading' } })
    // the half not asked for keeps what it shows; it counts as found when something is there
    const [art, lyrics] = await Promise.all([
      doArt ? artFor(t, ac, true) : Promise.resolve(!!pb().track?.artUrl),
      !doLyrics ? Promise.resolve(hasLyrics) : ownLrc ? Promise.resolve(true) : lyricsFor(t, ac, true),
    ])
    if (ac.signal.aborted || lyrics === null) return { art: false, lyrics: false, skipped: true }
    return { art, lyrics }
  })().finally(() => {
    rechecking = null
  })
  rechecking = { what, run }
  return run
}

/** look the current song's lyrics up again, ignoring any cached miss */
export async function retryLyrics() {
  await recheckSong()
}

let localUrls: string[] = []
const localUrl = (f: Blob) => {
  const u = URL.createObjectURL(f)
  localUrls.push(u)
  return u
}

let session = 0 // goes up with every new source, so a slow start can tell it was replaced
/** stop what plays; `forNext` when another song in HibiQ takes its place */
export function stopSession(forNext = false) {
  session++
  const casting = !!useCast.getState().device // a file on a speaker leaves plainly: this PC was quiet
  offer(null)
  stopCurrent?.(forNext && !casting)
  stopCurrent = null
  if (audioKind() === 'local') stopAudio()
  currentId = null
  reported = null
  trackAbort?.abort()
  // a local song's file and cover are held in memory until they are let go
  localUrls.forEach((u) => URL.revokeObjectURL(u))
  localUrls = []
  pb().set({ ad: false, mode: 'none', track: null, playing: false, lyrics: { status: 'idle' }, notice: null, palette: DEFAULT_PALETTE })
}

/* ---------------- Spotify desktop via Windows media controls (no login, no Premium) ---------------- */

/**
 * Position from a bridge reading. Spotify reports its position at state changes (play, pause,
 * seek, track change) with a timestamp, so while playing we extrapolate from that timestamp.
 */
export function desktopPosition(m: Pick<BridgeMsg, 'durationMs' | 'updatedAt' | 'positionMs' | 'playing' | 'rate'>, nowEpoch: number): number | null {
  if (!m.durationMs || m.updatedAt === undefined || m.positionMs === undefined) return null
  if (m.updatedAt <= 0) return null // no timeline reported
  // the player reports only at state changes; at 1.25x the time since then counts 1.25x
  const rate = m.rate && m.rate > 0 && m.rate <= 4 ? m.rate : 1
  const pos = m.positionMs + (m.playing ? (nowEpoch - m.updatedAt) * rate : 0)
  return Math.max(0, Math.min(m.durationMs, pos))
}

export function startDesktop() {
  stopSession()
  pb().set({ mode: 'desktop', notice: null })
  let trackStartedAt = 0 // fallback when a player gives no timeline: assume the track began when it appeared
  let lastArt: string | undefined
  const onMsg = (m: BridgeMsg) => {
    if (!m.ok) return pb().set({ notice: `Could not read ${SYSTEM} media controls. Restart HibiQ.` })
    if (isIdle(m) || !m.title) {
      pb().set({ playing: false, media: null, notice: null })
      clock.sync(clock.position(), false, performance.now())
      return
    }
    pb().set({
      media: {
        appName: m.appName ?? 'Player',
        controls: m.controls ?? {},
        shuffle: m.shuffle ?? null,
        repeat: m.repeat ?? null,
        volume: m.volume ?? null,
        muted: m.muted ?? null,
        durationMs: m.durationMs ?? 0,
      },
    })
    if (isAd(m)) {
      void onTrack(null)
      pb().set({ playing: false, ad: true, notice: 'Ad break. Lyrics return with the next song.' })
      return
    }
    if (pb().ad) pb().set({ ad: false })
    const id = desktopTrackId(m)
    const changed = id !== currentId
    if (changed) {
      trackStartedAt = Date.now()
      lastArt = m.art ?? undefined
    } else if (m.art && m.art !== lastArt) {
      lastArt = m.art
      playerArtArrived(m.art)
    }
    // browsers and YouTube report a video title and channel; turn them into a song and artist
    const fromVideo = isVideoSource(m.appId ?? '', m.appName ?? '') || /official|lyric|m\/v|vevo|- topic/i.test(`${m.title} ${m.artist}`)
    const song = fromVideo ? parseVideoTitle(m.title, m.artist || m.albumArtist || '') : { title: m.title, artist: m.artist || m.albumArtist || '' }
    const track: Track = { id, title: song.title, artist: song.artist, album: m.album ?? '', durationMs: m.durationMs || 0, artUrl: lastArt }
    void onTrack(track)
    const at = performance.now()
    let pos = desktopPosition(m, Date.now())
    let notice: string | null = null
    if (pos === null) {
      pos = m.playing ? Date.now() - trackStartedAt : clock.position()
      notice = `${m.appName ?? 'This player'} is not reporting its position, so timing is estimated. Nudge with [ and ].`
    }
    clock.sync(pos, !!m.playing, at, changed)
    pb().set({ playing: !!m.playing, notice })
  }
  const close = connectBridge(onMsg, () => pb().set({ notice: 'Lost the media bridge, reconnecting' }))
  stopCurrent = () => {
    close()
    pb().set({ media: null })
  }
}

/* ---------------- Local files (no login) ---------------- */

export interface LocalInput {
  audio?: File
  lrc?: File
  art?: File
}

export const hashId = (s: string) => 'local:' + Array.from(s).reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7).toString(36)

export function nameParts(file: { name: string }) {
  const base = file.name.normalize('NFC').replace(/\.[^.]+$/, '') // a Mac may hand over an accent as a letter and a mark
  const m = /^(.+?)\s+-\s+(.+)$/.exec(base)
  return m ? { artist: m[1], title: m[2] } : { artist: 'Local file', title: base }
}

export async function startLocal(input: LocalInput, el: HTMLAudioElement) {
  stopSession(true)
  const mine = session
  pb().set({ mode: 'local', notice: null })
  if (input.audio) {
    el.src = localUrl(input.audio)
    await new Promise<void>((res) => {
      el.onloadedmetadata = () => res()
      el.onerror = () => res()
    })
  }
  const lrcText = input.lrc ? await input.lrc.text() : ''
  if (mine !== session) return // something else was started meanwhile
  const tags = Object.fromEntries([...lrcText.matchAll(/^\[(ti|ar|al):([^\]]*)\]/gim)].map((m) => [m[1].toLowerCase(), m[2].trim()]))
  const from = input.audio ? nameParts(input.audio) : input.lrc ? nameParts(input.lrc) : { artist: '', title: 'Untitled' }
  const durationMs = Number.isFinite(el.duration) && el.duration > 0 ? el.duration * 1000 : 180_000
  const track: Track = {
    id: hashId(`${input.audio?.name}|${input.lrc?.name}|${input.audio?.size ?? 0}`),
    title: tags.ti || from.title,
    artist: tags.ar || from.artist,
    album: tags.al || '',
    durationMs,
    artUrl: input.art ? localUrl(input.art) : undefined,
  }
  let lyrics: Lyrics | null = null
  if (lrcText) {
    lyrics = lyricsFromLrc(lrcText, 'local', durationMs)
    if (!lyrics.lines.length) lyrics = lrcText.trim() ? lyricsFromPlain(lrcText, durationMs, 'local') : null
  }
  currentId = null
  // with no .lrc, try LRCLIB using the file name
  const found = onTrack(track, lrcText ? lyrics : undefined)
  if (input.audio) offer({ file: input.audio, title: track.title, artist: track.artist }, el)

  const sync = () => clock.sync(el.currentTime * 1000, !el.paused && !el.ended, performance.now())
  const hard = () => clock.sync(el.currentTime * 1000, !el.paused && !el.ended, performance.now(), true)
  const onPlay = () => {
    hard()
    pb().set({ playing: true })
  }
  const onPause = () => {
    hard()
    pb().set({ playing: false })
  }
  el.addEventListener('play', onPlay)
  el.addEventListener('pause', onPause)
  el.addEventListener('seeked', hard)
  el.addEventListener('ended', onPause)
  // only follow the <audio> element when there is audio; lyrics-only files run their own clock
  const iv = input.audio ? window.setInterval(sync, 250) : 0
  if (input.audio) hard()
  if (input.audio) void el.play().catch(() => pb().set({ notice: 'Press play to start' }))
  else {
    // lyrics-only: run the clock as if playing
    clock.sync(0, true, performance.now(), true)
    pb().set({ playing: true })
  }
  const leave = input.audio ? armExit(input.audio, el) : null
  stopCurrent = (forNext) => {
    clearInterval(iv)
    leave?.(forNext)
    el.pause()
    el.removeEventListener('play', onPlay)
    el.removeEventListener('pause', onPause)
    el.removeEventListener('seeked', hard)
    el.removeEventListener('ended', onPause)
  }
  await found
}

/* ---------------- External player (the automix deck) ---------------- */

export interface ExternalSource {
  track: Track
  position: () => number // ms
  playing: () => boolean
  toggle: () => void
  seek: (ms: number) => void
  /** optional, for listen-together: fine-tune speed, say when it is buffering */
  setRate?: (r: number) => void
  buffering?: () => boolean
  /** no sound of its own: only the words run (a room's song that cannot play here) */
  silent?: boolean
}
let external: ExternalSource | null = null
/** the external player HibiQ last left for another source; it may still be sounding */
let left: ExternalSource | null = null
/** the external player HibiQ drives right now (in-app search player or automix), if any */
export const externalSource = () => external

/** hand playback to a player HibiQ drives itself (automix); the clock follows it */
export function startExternal(src: ExternalSource) {
  session++
  stopCurrent?.(!useCast.getState().device)
  if (!useCast.getState().live) offer(null) // a live cast carries whatever HibiQ plays next
  external = src
  left = null
  pb().set({ ad: false, mode: 'mix', notice: null, playing: src.playing() })
  void onTrack(src.track)
  const sync = () => {
    clock.sync(src.position(), src.playing(), performance.now())
    if (pb().playing !== src.playing()) pb().set({ playing: src.playing() })
  }
  clock.sync(src.position(), src.playing(), performance.now(), true)
  const iv = window.setInterval(sync, 250)
  stopCurrent = () => {
    clearInterval(iv)
    left = src
    external = null
  }
}
/** the next track on the same external player, without restarting the session */
export function externalTrack(track: Track) {
  if (external) external.track = track
  void onTrack(track)
  clock.sync(external?.position() ?? 0, external?.playing() ?? true, performance.now(), true)
}

/* ---------------- Which player: the tag beside the lyric tag ---------------- */

/** The first bridge line that `ok` accepts, or the latest one after `ms`; null when the bridge said nothing. */
function bridgeLine(ok: (m: BridgeMsg) => boolean, ms = 2500): Promise<BridgeMsg | null> {
  return new Promise((resolve) => {
    let last: BridgeMsg | null = null
    let done = false
    let close: (() => void) | null = null
    const end = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      close?.()
      resolve(last)
    }
    const timer = window.setTimeout(end, ms)
    close = connectBridge((m) => {
      last = m
      if (ok(m)) end()
    }, end)
    if (done) close()
  })
}

const playingOutside = (m: BridgeMsg | null) => !!m?.ok && !isIdle(m) && !!m.playing

export interface PlayerCheck {
  /** HibiQ follows another player now */
  moved: boolean
  /** nothing at all is playing */
  nothing: boolean
  say: string
}

let checkingPlayer: Promise<PlayerCheck> | null = null

/**
 * Which player is playing, looked at again: the Windows media controls (fresh, not the last line) and
 * HibiQ's own player. Follows the one that plays; with two or more outside apps playing, the next one.
 * Never starts, stops or changes an outside app. A second press while one runs joins it.
 */
export function recheckPlayer(): Promise<PlayerCheck> {
  checkingPlayer ??= (async (): Promise<PlayerCheck> => {
    // a new listener first hears the last line again, which may be old: only a line sent after the press counts
    const since = Date.now()
    const m = await bridgeLine((x) => (x.now ?? 0) >= since)
    const mode = pb().mode
    const own = mode === 'mix' ? !!external?.playing() : mode === 'desktop' ? !!left?.playing() : mode !== 'none' && pb().playing
    const cast = useCast.getState()
    const outside = playingOutside(m) ? { appId: m!.appId ?? '', name: m!.appName ?? 'This player' } : null
    const move = decidePlayer({ mode, own, outside, playing: outside ? Math.max(1, m!.playingApps ?? 1) : 0, castTo: cast.device && cast.state !== 'ended' ? cast.device.name : null })
    if (move.do === 'follow') {
      // HibiQ's own player is paused first, so it cannot start again underneath (its queue stays)
      if (external?.playing()) external.toggle()
      save('hibiq.lastSource', 'desktop')
      startDesktop()
      return { moved: true, nothing: false, say: move.say }
    }
    if (move.do === 'next') {
      const was = m!.appId
      const at = Date.now()
      if (await sendCommand({ cmd: 'repick' })) {
        const got = await bridgeLine((x) => (x.now ?? 0) >= at && playingOutside(x) && x.appId !== was, 2500)
        if (got && got.appId !== was && playingOutside(got)) return { moved: true, nothing: false, say: `Now following ${got.appName ?? 'the next player'}` }
      }
      return { moved: false, nothing: false, say: move.say }
    }
    if (move.do === 'back' && left) {
      startExternal(left)
      return { moved: true, nothing: false, say: move.say }
    }
    // the same player: a title the bar still shows from before is read again
    if (mode === 'desktop' && m?.ok && !isIdle(m) && !isAd(m) && pb().track && desktopTrackId(m) !== pb().track?.id) startDesktop()
    return { moved: false, nothing: move.do === 'stay' && !!move.nothing, say: move.say }
  })().finally(() => (checkingPlayer = null))
  return checkingPlayer
}

/* ---------------- Demo (no audio, no login): only the tests start it, with this event ---------------- */

window.addEventListener('hibiq-demo', () => void startDemo())

export async function startDemo() {
  stopSession()
  pb().set({ mode: 'demo', notice: null })
  const track: Track = { ...DEMO_TRACK, artUrl: demoArt() }
  await onTrack(track, lyricsFromLrc(DEMO_LRC, 'demo', track.durationMs))
  clock.sync(0, true, performance.now(), true)
  pb().set({ playing: true })
  const iv = window.setInterval(() => {
    if (clock.position() >= track.durationMs) clock.sync(0, true, performance.now(), true)
  }, 250)
  stopCurrent = () => clearInterval(iv)
}

/** Demo/local transport controls (Spotify is controlled from Spotify itself). */
export function togglePause(el?: HTMLAudioElement) {
  const mode = pb().mode
  if (mode === 'mix' && external) return external.toggle()
  if (mode === 'local' && el?.src) {
    if (el.paused) void el.play()
    else el.pause()
    return
  }
  if (mode === 'demo' || mode === 'local') {
    const playing = !clock.isPlaying()
    clock.sync(clock.position(), playing, performance.now(), true)
    pb().set({ playing })
  }
}

export const seekTo = (ms: number, el?: HTMLAudioElement) => seekBy(ms - clock.position(), el)
export function seekBy(ms: number, el?: HTMLAudioElement) {
  const mode = pb().mode
  if (mode === 'mix' && external) return external.seek(Math.max(0, external.position() + ms))
  if (mode === 'local' && el?.src) {
    el.currentTime = Math.max(0, el.currentTime + ms / 1000)
    return
  }
  if (mode === 'demo' || mode === 'local') clock.sync(Math.max(0, clock.position() + ms), clock.isPlaying(), performance.now(), true)
  // desktop: Spotify owns playback; seek there
}
