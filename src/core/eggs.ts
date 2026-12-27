import { create } from 'zustand'
import { clock } from '@/core/clock'
import { unlock, resetAchievements, useAchievements, type AchievementId } from '@/core/achievements'
import { chimeMs, playChime } from '@/core/chime'
import { loadEggFiles, release, type EggFile, type EggKey } from '@/core/eggMedia'
import { normBracketed } from '@/core/util'
import { usePlayback } from '@/state/playback'
import type { Line } from '@/core/lyrics/types'
import { isKulosaCollab, squash } from '@/core/lyrics/pinned'

/**
 * The easter eggs. Triggers and the 69 counter are pure and tested; `startEggWatch` wires them
 * to the player and `runEgg` plays one (chime twice, then the owner's media or the video).
 * Each egg fires at most once per play of its song, and records its achievement.
 */
export type EggId = 'ku-lo-sa' | 'still-dre' | 'beat-it' | 'tokyo-drift' | 'do-i-wanna-know' | 'dooron-dooron'

export const TARGET = 69
export const MIN_PLAY_MS = 30_000
export const IDLE_RESET_MS = 30 * 60_000
/** an egg whose best part passed this long ago is skipped, not played late */
const MISSED_MS = 20_000
/** how long a looping edit stays up before it steps away */
export const LOOP_SHOW_MS = 26_000
const LYRICS_WAIT_MS = 10_000
const FALLBACK_AHEAD_MS = 8_000

export const POPUP_69 = "69 tracks straight and still going?! Certified crazy music lover energy. Fueling those lock-in sessions hits different, and we appreciate your kind more than you know. That's why we're here for the people, and why we're locked in for you. #stayfreaky"
export const RIP_LINE = "RIP Brian O'Conner (played by the late Paul Walker)"

/** the official video, found with the app's keyless search: DrDreVEVO, "Dr. Dre - Still D.R.E. ft. Snoop Dogg" */
const STILL_DRE_VIDEO = { videoId: '_CL6n0FJZpk', title: 'Still D.R.E.', artist: 'Dr. Dre', rawTitle: 'Dr. Dre - Still D.R.E. ft. Snoop Dogg', channel: 'DrDreVEVO', thumb: 'https://i.ytimg.com/vi/_CL6n0FJZpk/hqdefault.jpg', durationMs: 270_000 }

export const EGGS: Record<EggId, { ach: AchievementId; name: string; media?: EggKey; rip?: boolean }> = {
  // the collab with Camila Cabello takes the whole song over too (src/ui/egg/Kulosa.tsx)
  'ku-lo-sa': { ach: 'ku-lo-sa', name: 'Ku Lo Sa' },
  'still-dre': { ach: 'still-dre', name: 'Still D.R.E.' },
  'beat-it': { ach: 'beat-it', name: 'Beat It', media: 'beat-it' },
  'tokyo-drift': { ach: 'tokyo-drift', name: 'Tokyo Drift', media: 'tokyo-drift', rip: true },
  // not an edit at the best part: a film drawn in code for the whole song, over every player (FILMS)
  'do-i-wanna-know': { ach: 'do-i-wanna-know', name: 'Do I Wanna Know?' },
  'dooron-dooron': { ach: 'dooron-dooron', name: 'Dooron Dooron' },
}
/** the takeovers that cover the whole window, player and all (src/ui/egg/Film.tsx); Ku Lo Sa keeps to the lyrics' place */
export const isFilm = (e: EggId | null): e is 'do-i-wanna-know' | 'dooron-dooron' => e === 'do-i-wanna-know' || e === 'dooron-dooron'

// ---------- matching ----------

/** the title without a " - Remastered" style tail, brackets and punctuation, lower case */
const baseTitle = (t: string) => normBracketed(t.split(/\s[-–—]\s/)[0] ?? t)

/** which egg a song is, or null. Each needs its artist as well as its title. */
export function matchEgg(title: string, artist: string, artists: string[] = []): EggId | null {
  const t = squash(baseTitle(title))
  const who = squash(normBracketed([artist, ...artists].join(' , ')))
  if (isKulosaCollab(title, artist, artists)) return 'ku-lo-sa'
  // the film fits the song as released, so other cuts of it are left alone
  const all = [title, artist, ...artists].join('').toLowerCase().replace(/[^a-z]/g, '')
  if (all.includes('doorondooron') && all.includes('pareshpahuja') && !/\b(remix|slowed|reverb|sped|nightcore|live|lo-?fi|cover|karaoke|instrumental|unplugged|acoustic|8d)\b/i.test(title)) return 'dooron-dooron'
  if (t === 'stilldre' && who.includes('drdre')) return 'still-dre'
  if (t === 'beatit' && who.includes('michaeljackson')) return 'beat-it'
  if (t === 'tokyodrift' && who.includes('teriyakiboyz')) return 'tokyo-drift'
  if (t === 'doiwannaknow' && who.includes('arcticmonkeys')) return 'do-i-wanna-know'
  // video titles often lead with the band: "Arctic Monkeys - Do I Wanna Know? (Official Video)"
  if (t === 'arcticmonkeys' && squash(baseTitle(title.split(/\s[-–—]\s/).slice(1).join(' - '))) === 'doiwannaknow') return 'do-i-wanna-know'
  return null
}

/** once per play: an egg does not fire again until some other song has started in between */
export class EggLatch {
  private last: EggId | null = null
  private key = ''
  arm(key: string, egg: EggId | null): boolean {
    if (key === this.key) return false
    this.key = key
    if (!egg) { this.last = null; return false }
    if (egg === this.last) return false
    this.last = egg
    return true
  }
}

// ---------- the best part, as a lyric line ----------

const lineKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/**
 * Where "before the best part" is, as the start of a lyric line: the first time the most repeated
 * line is sung (the chorus). Without a repeat it is the line about a third of the way in; without
 * lyrics, null.
 */
export function bestPartMs(lines: Line[]): number | null {
  const main = lines.filter((l) => l.kind !== 'backing' && lineKey(l.text).length >= 6)
  if (!main.length) return null
  const seen = new Map<string, { n: number; start: number }>()
  for (const l of main) {
    const k = lineKey(l.text)
    const s = seen.get(k)
    if (s) s.n++
    else seen.set(k, { n: 1, start: l.start })
  }
  let best: { n: number; start: number } | null = null
  for (const s of seen.values()) if (s.n >= 2 && (!best || s.n > best.n || (s.n === best.n && s.start < best.start))) best = s
  return best ? best.start : main[Math.floor(main.length / 3)].start
}

// ---------- the 69 counter ----------

/**
 * Songs played for at least 30 s, in one session. A song that is skipped sooner does not count and
 * does not break the session; 30 minutes with nothing playing ends it. The 69th song starting (68
 * counted before it) fires once per session.
 */
export class TrackCounter {
  count = 0
  fired = false
  private key: string | null = null
  private played = 0
  private counted = false
  private last: number | null = null
  private idleSince: number | null = null

  reset() {
    this.count = 0
    this.fired = false
    this.key = null
    this.played = 0
    this.counted = false
    this.idleSince = null
  }

  /** call about once a second; returns true on the tick the 69th song starts */
  feed(now: number, key: string | null, playing: boolean): boolean {
    const dt = this.last !== null ? Math.min(Math.max(0, now - this.last), 5000) : 0
    this.last = now
    if (!playing) {
      this.idleSince ??= now
      if (now - this.idleSince >= IDLE_RESET_MS) this.reset()
      return false
    }
    if (this.idleSince !== null && now - this.idleSince >= IDLE_RESET_MS) this.reset()
    this.idleSince = null
    if (key === null) return false
    if (key !== this.key) {
      this.key = key
      this.played = 0
      this.counted = false
      if (!this.fired && this.count === TARGET - 1) {
        this.fired = true
        return true
      }
      return false
    }
    this.played += dt
    if (!this.counted && this.played >= MIN_PLAY_MS) {
      this.counted = true
      this.count++
    }
    return false
  }
}

// ---------- what is on screen ----------

interface EggStageState {
  popup69: boolean
  /** the owner's media is showing; `anchor` is the lyric time the edit starts at */
  media: { egg: EggId; files: EggFile[]; anchor: number } | null
  /** no media file for this egg: a small card says so */
  card: { egg: EggId } | null
  /** counts up to play the confetti */
  fx: number
  /** a song that takes the whole screen over while it plays */
  takeover: EggId | null
  /** a badge just won: the big reveal with its ping (Badge in EggStage.tsx) */
  badge: AchievementId | null
}
export const useEggStage = create<EggStageState>(() => ({ popup69: false, media: null, card: null, fx: 0, takeover: null, badge: null }))
// every achievement gets the big reveal, whoever unlocked it
useAchievements.subscribe((s, old) => {
  const won = Object.keys(s.unlocked).find((id) => !old.unlocked[id]) as AchievementId | undefined
  if (won) useEggStage.setState({ badge: won })
})

/** a song that takes over: the screen is its own at once, and the badge is shown big (Ku Lo Sa: on every play) */
function runTakeover(egg: EggId) {
  closeEgg()
  useEggStage.setState({ takeover: egg })
  if (!unlock(EGGS[egg].ach) && egg === 'ku-lo-sa') useEggStage.setState({ badge: EGGS[egg].ach })
}
export const dismissBadge = () => useEggStage.setState({ badge: null })

let token = 0
const timers = new Set<number>()
const later = (fn: () => void, ms: number) => {
  const id = window.setTimeout(() => { timers.delete(id); fn() }, ms)
  timers.add(id)
}

export function closeEgg() {
  token++
  timers.forEach(clearTimeout)
  timers.clear()
  const m = useEggStage.getState().media
  if (m) release(m.files)
  useEggStage.setState({ media: null, card: null, takeover: null })
}

/** play one egg: the chime twice, then the media (or the official video); `anchor` is lyric time, null to start now */
async function runEgg(egg: EggId, anchor: number | null) {
  closeEgg()
  const my = token
  const def = EGGS[egg]
  const lead = chimeMs(2)
  const wait = anchor == null ? 1200 : Math.max(0, anchor - lead - clock.now())
  const files = def.media ? loadEggFiles(def.media) : Promise.resolve([] as EggFile[])
  later(() => {
    playChime(2)
    later(async () => {
      const got = await files
      if (my !== token) return release(got)
      unlock(def.ach)
      if (egg === 'still-dre') {
        // only swap to the video when the song is already playing in HibiQ's own YouTube player: from
        // Spotify or another app it would play a second copy on top (chime and achievement still count)
        if (usePlayback.getState().mode !== 'mix') return
        const { playNow } = await import('@/ui/search/player')
        if (my === token) playNow(STILL_DRE_VIDEO)
      } else if (got.length) useEggStage.setState({ media: { egg, files: got, anchor: anchor ?? clock.now() }, card: null })
      else useEggStage.setState({ card: { egg }, media: null })
    }, lead)
  }, wait)
}

function fire69() {
  playChime(1)
  useEggStage.setState({ popup69: true })
}
export function runItBack() {
  useEggStage.setState((s) => ({ popup69: false, fx: s.fx + 1 }))
  unlock('run-it-back')
}
export const dismiss69 = () => useEggStage.setState({ popup69: false })

// ---------- wiring ----------

/** follow the player: count songs, arm each egg once per play, and start it at the best part */
export function startEggWatch(): () => void {
  const counter = new TrackCounter()
  const latch = new EggLatch()
  let pend: { egg: EggId; since: number } | null = null
  let seen: string | null = null
  let lastPos = 0

  const tick = () => {
    const pb = usePlayback.getState()
    const t = pb.track
    const playing = pb.playing && pb.mode !== 'none'
    if (counter.feed(Date.now(), t?.id ?? null, playing)) fire69()
    const egg = t && pb.mode !== 'none' ? matchEgg(t.title, t.artist, t.artists) : null
    const st = useEggStage.getState()
    // Ku Lo Sa stays up only while the song is still this song (a new id for the same song keeps it, and a film)
    const kulosa = st.takeover === 'ku-lo-sa'
    if (kulosa && egg !== 'ku-lo-sa') closeEgg()
    if (!t || pb.mode === 'none') {
      if (isFilm(st.takeover)) closeEgg()
      seen = null
      pend = null
      latch.arm('', null)
    } else if (t.id !== seen) {
      seen = t.id
      pend = null
      if ((st.media || st.card || st.takeover) && !(st.takeover && egg === st.takeover)) closeEgg()
      if (latch.arm(t.id, egg)) pend = { egg: egg!, since: Date.now() }
    }
    // repeat one keeps the same id: the song starting over is a new play
    const pos = clock.position()
    if (kulosa && egg === 'ku-lo-sa' && lastPos > 30_000 && pos < 5_000) useEggStage.setState({ badge: 'ku-lo-sa' })
    lastPos = pos
    if (!pend || !playing) return
    const { since } = pend
    if (pend.egg === 'still-dre') { pend = null; void runEgg('still-dre', null); return }
    if (isFilm(pend.egg) || pend.egg === 'ku-lo-sa') { const e = pend.egg; pend = null; runTakeover(e); return }
    const egg2 = pend.egg
    const l = pb.lyrics
    let anchor: number | null = null
    if (l.status === 'ready' && !l.lyrics.instrumental) anchor = bestPartMs(l.lyrics.lines) ?? clock.now() + FALLBACK_AHEAD_MS
    else if (l.status === 'loading' || l.status === 'idle') { if (Date.now() - since < LYRICS_WAIT_MS) return; anchor = clock.now() + FALLBACK_AHEAD_MS }
    else anchor = clock.now() + FALLBACK_AHEAD_MS
    pend = null
    if (clock.now() - anchor > MISSED_MS) return
    void runEgg(egg2, anchor)
  }
  const iv = window.setInterval(tick, 500)

  // test hook: honoured only when the shell was started with HIBIQ_TEST_HOOKS=1 (its test_tray answers null otherwise)
  let live = true
  const tauri = (window as unknown as { __TAURI__?: { core?: { invoke?: (c: string, a: object) => Promise<unknown> } } }).__TAURI__
  void tauri?.core?.invoke?.('test_tray', { id: '' }).then((r) => {
    if (!r || !live) return
    ;(window as unknown as { __hibiqEgg?: (id: string) => void }).__hibiqEgg = (id) => {
      if (id === '69') fire69()
      else if (id === 'reset') { counter.reset(); resetAchievements(); closeEgg(); useEggStage.setState({ popup69: false }) }
      else if (isFilm(id as EggId) || id === 'ku-lo-sa') runTakeover(id as EggId)
      else if (id in EGGS) void runEgg(id as EggId, id === 'still-dre' ? null : clock.now() + chimeMs(2))
    }
  }, () => {})
  return () => {
    live = false
    clearInterval(iv)
    delete (window as unknown as { __hibiqEgg?: unknown }).__hibiqEgg
    closeEgg()
  }
}
