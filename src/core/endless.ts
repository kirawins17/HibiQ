/**
 * The endless mix: when the in-app queue runs out, the next song comes from the listener's own
 * taste (3.12 brings back the taste-led mix of 3.8):
 *
 *  1. Their own songs: two picks in three are songs they liked or picked from search (and
 *     their YouTube likes and playlist songs when YouTube is linked), not heard in the last 3 hours,
 *     at a tempo DJMIZ can match where one exists.
 *  2. Widening: the third pick is a related song, from YouTube Music's radio for the song on now
 *     (desktop shell) or from the related picker seeded by one of their own songs. It is kept only
 *     when its artist is one they play or its genre family is one of theirs.
 *  3. Nothing new that fits (a small taste log, or everything in it just heard): one of their own
 *     songs again, the one heard longest ago. The mix never fills with songs outside their taste,
 *     and only stops when even that cannot be found (offline); the player then says so.
 *
 * A new listener with no taste log yet gets the song-on-now radio kept to its genre (3.9). A
 * listen-together room takes turns between its members' tastes. No repeats in a session.
 */
import { within } from './util'
import { keylessSearch } from './ytmsearch'
import { Fairness, SessionHistory, defaultSources, relatedNext, type Seed, type Sources } from './automix'
import { YT_KEY_STORAGE, resolveSong, uploadKind, type SearchItem } from './ytsearch'
import { artistKey, artistWeights, primaryArtist, recentKeys, songKey, useTaste, type TasteEvent } from './taste'
import { closeness, hasRadio, radioPick, shellRadio, type Closeness } from './songRadio'
import { fitOf, gateOf, ownPick, tasteProfile, type TasteProfile } from './tastePick'
import { genreOf } from './intro'
import { bpmFor, energyFor, keyFor } from './tempo'
import type { RadioDeps } from './songRadio'

let tasteSource: () => Record<string, Seed[]> = () => ({})
/** the room supplies each member's played and liked songs */
export const setTasteSource = (f: () => Record<string, Seed[]>) => (tasteSource = f)

let history = new SessionHistory()
let fair = new Fairness()
let turn = 0
let lastBpm = 0
/** tests: start a fresh session */
export function resetEndless() {
  history = new SessionHistory()
  fair = new Fairness()
  turn = 0
  lastBpm = 0
  lastPick = null
}

type Resolve = (s: Seed) => Promise<SearchItem | null>
declare global {
  interface Window {
    /** tests: resolve picks without a YouTube key, and supply sources */
    __hibiqEndlessResolve?: Resolve
    __hibiqEndlessSources?: Sources
  }
}

const resolveYouTube: Resolve = async (s) => {
  const key = localStorage.getItem(YT_KEY_STORAGE) ?? ''
  if (!key && !keylessSearch()) return null
  // remembered per song on this PC, so a mix song costs quota once; picks the album-length upload
  return resolveSong(key, { title: s.title, artist: s.artist, durationMs: (s as Seed & { durationMs?: number }).durationMs }, 'mix')
}

/** everything the picker reads from outside, so a test can stand in for all of it */
export interface EndlessDeps {
  genre: (title: string, artist: string) => Promise<string>
  bpm: (title: string, artist: string) => Promise<number>
  key?: RadioDeps['key']
  energy?: RadioDeps['energy']
  /** YouTube Music's radio for a video, when the desktop shell offers it */
  radio: ((videoId: string) => Promise<SearchItem[]>) | null
  resolve: Resolve
  sources: Sources
  events: TasteEvent[]
  rnd?: () => number
  now?: number
}
const liveDeps = (): EndlessDeps => ({
  genre: genreOf,
  bpm: bpmFor,
  key: keyFor,
  energy: energyFor,
  radio: hasRadio() ? shellRadio : null,
  resolve: window.__hibiqEndlessResolve ?? resolveYouTube,
  sources: window.__hibiqEndlessSources ?? defaultSources(),
  events: useTaste.getState().events,
})

function tasteRules(events: TasteEvent[], now: number) {
  const w = artistWeights(events, now)
  const recent = recentKeys(3 * 3600_000, events, now)
  return {
    // 1 for unknown artists; up to about 3x for favourites; down to about 0.2x after repeated skips
    artistWeight: (a: string) => Math.exp(Math.max(-1.6, Math.min(1.1, (w.get(artistKey(a)) ?? 0) * 0.25))),
    avoid: (c: { title: string; artist: string }) => recent.has(songKey(c.title, primaryArtist(c.artist))),
  }
}

/** how the last pick was made, for the queue panel and the tests */
export interface PickInfo {
  from: 'own' | 'radio' | 'related' | 'again'
  seed: string
  genre?: string
  closeness?: Closeness
  /** how it fits the listener's taste (null: a new listener, no taste yet) */
  fit?: 'artist' | 'genre' | 'near' | null
  bpm: number
  seedBpm: number
  matched?: boolean
  why?: string[]
}
export let lastPick: PickInfo | null = null
/** the song with the two best reasons for it, for the queue */
const because = (item: SearchItem): SearchItem => (lastPick?.why?.length ? { ...item, why: lastPick.why.slice(0, 2).join(', ') } : item)

/** one mix song after `recent` (newest first); everything in `queue` counts as heard */
export async function endlessPick(recent: Seed[], queue: Seed[], deps: EndlessDeps = liveDeps()): Promise<SearchItem | null> {
  for (const q of queue) history.add(q)
  const room = tasteSource()
  const solo = !Object.keys(room).some((k) => room[k].length)
  const now = recent[0] as (Seed & Partial<SearchItem>) | undefined
  // the speed to match is the song on now (its preview is counted when no one lists it)
  if (now) lastBpm = (await within(4000, deps.bpm(now.title, now.artist), 0)) || (solo ? 0 : lastBpm)
  const ids = new Set(queue.map((q) => (q as Partial<SearchItem>).videoId).filter(Boolean))
  const rules = tasteRules(deps.events, deps.now ?? Date.now())
  const heard = (s: { title: string; artist: string; videoId?: string }) => history.has(s) || ids.has(s.videoId) || rules.avoid(s)
  if (!solo) return roomPick(recent, room, heard, rules, deps)
  const profile = await tasteProfile(deps.events, deps.genre, 24, deps.now, (queue as (Seed & Partial<SearchItem>)[]).filter((q) => !q.mix && !q.transition).slice(-6))
  if (profile.empty) return roomPick(recent, {}, heard, rules, deps)
  const nowGenre = now ? await within(4000, deps.genre(now.title, now.artist), '') : ''
  // two picks in three are the listener's own songs; the third widens within their taste
  const order = turn++ % 3 === 2 ? [widen, own] : [own, widen]
  for (const step of order) {
    const item = await step({ recent, now, nowGenre, profile, heard, queued: (s) => ids.has(s.videoId), rules, deps })
    if (item) {
      history.add(item)
      return item
    }
  }
  return again(recent, queue, profile, deps)
}

/** nothing new fits: one of the listener's own songs again, the one heard longest ago (never one of the last five) */
async function again(recent: Seed[], queue: Seed[], profile: TasteProfile, deps: EndlessDeps): Promise<SearchItem | null> {
  const key = (s: Seed) => songKey(s.title, primaryArtist(s.artist))
  const just = new Set(recent.slice(0, Math.max(1, Math.min(5, profile.songs.length - 1))).map(key)) // a small log has fewer to spare
  const lastAt = new Map(queue.map((q, i) => [key(q), i]))
  const list = profile.songs.filter((s) => !just.has(key(s))).sort((a, b) => (lastAt.get(key(a)) ?? -1) - (lastAt.get(key(b)) ?? -1) || a.t - b.t)
  for (const s of list.slice(0, 4)) {
    const item = await deps.resolve(s).catch(() => null)
    if (!item) continue
    lastPick = { from: 'again', seed: s.title, fit: 'artist', bpm: 0, seedBpm: lastBpm }
    return item
  }
  return null
}

/** music videos open with scenes and people talking: the mix plays the song's own recording when there is one */
const asSong = async (it: SearchItem, deps: EndlessDeps): Promise<SearchItem> =>
  uploadKind(it) === 'video' ? ((await within(6000, deps.resolve({ title: it.title, artist: it.artist }).catch(() => null), null)) ?? it) : it

interface Ctx {
  recent: Seed[]
  now: (Seed & Partial<SearchItem>) | undefined
  nowGenre: string
  profile: TasteProfile
  heard: (s: { title: string; artist: string; videoId?: string }) => boolean
  /** this exact video is already in the queue */
  queued: (s: { videoId?: string }) => boolean
  rules: ReturnType<typeof tasteRules>
  deps: EndlessDeps
}

/** one of the listener's own songs, resolved to a video */
async function own(c: Ctx): Promise<SearchItem | null> {
  const tried = new Set<string>()
  for (let n = 0; n < 3; n++) {
    const p = await ownPick({ profile: c.profile, heard: (s) => c.heard(s) || tried.has(songKey(s.title, s.artist)), nowBpm: lastBpm, nowGenre: c.nowGenre, bpm: c.deps.bpm, genre: c.deps.genre, key: c.deps.key, energy: c.deps.energy, now: c.now, rnd: c.deps.rnd, recentArtists: c.recent.map((r) => r.artist) })
    if (!p) return null
    tried.add(songKey(p.song.title, p.song.artist))
    const item = await c.deps.resolve(p.song).catch(() => null)
    if (!item || c.queued(item)) continue
    history.add(p.song)
    lastPick = { from: 'own', seed: p.song.title, genre: p.genre, closeness: p.close, fit: fitOf(c.profile, p.song.artist, p.genre) ?? 'artist', bpm: p.bpm, seedBpm: lastBpm, matched: p.matched, why: p.why }
    return because(item)
  }
  return null
}

/** a related song that stays inside the listener's taste */
let widened = 0
async function widen(c: Ctx): Promise<SearchItem | null> {
  const { now, deps } = c
  if (now?.videoId && deps.radio) {
    const pick = await radioPick({
      seed: now as SearchItem,
      heard: c.heard,
      recentArtists: c.recent.map((r) => r.artist),
      seedBpm: lastBpm,
      deps: { radio: deps.radio, genre: deps.genre, bpm: deps.bpm, key: deps.key, energy: deps.energy },
      artistWeight: c.rules.artistWeight,
      taste: gateOf(c.profile),
      rnd: deps.rnd,
    }).catch(() => null)
    if (pick) {
      lastPick = { from: 'radio', seed: now.title, genre: pick.genre, closeness: pick.closeness, fit: fitOf(c.profile, pick.item.artist, pick.genre), bpm: pick.bpm, seedBpm: lastBpm, matched: pick.matched, why: pick.why }
      const song = await asSong(pick.item, deps)
      return because(c.queued(song) ? pick.item : song)
    }
  }
  // the related picker, every second time seeded by one of the listener's own songs (as in 3.8)
  const mine = c.profile.songs.slice(0, 10).map(({ title, artist }) => ({ title, artist }))
  for (let tries = 0; tries < 4; tries++) {
    const pick = await relatedNext({ recent: c.recent, taste: mine.length ? { me: mine } : {}, history, fair, lastBpm, turn: widened++, sources: deps.sources, rnd: deps.rnd, ...c.rules })
    if (!pick) continue
    history.add(pick)
    const genre = await within(4000, deps.genre(pick.title, pick.artist), '')
    const fit = fitOf(c.profile, pick.artist, genre)
    // only the listener's artists and genre families; a neighbouring family only on the last try
    if (!fit || (fit === 'near' && tries < 3)) continue
    const item = await deps.resolve(pick).catch(() => null)
    if (!item || c.queued(item)) continue
    history.add(item)
    lastPick = { from: 'related', seed: pick.by ? 'your taste' : (now?.title ?? ''), genre, fit, bpm: pick.bpm, seedBpm: lastBpm }
    return item
  }
  return null
}

/**
 * A listen-together room (members take turns lending a seed), or a new listener with no taste log:
 * the song-on-now radio kept to its genre, then the related picker. This is the 3.9 picker.
 */
async function roomPick(recent: Seed[], room: Record<string, Seed[]>, heard: Ctx['heard'], rules: ReturnType<typeof tasteRules>, deps: EndlessDeps): Promise<SearchItem | null> {
  const now = recent[0] as (Seed & Partial<SearchItem>) | undefined
  const solo = !Object.keys(room).some((k) => room[k].length)
  if (now?.videoId && deps.radio && (solo || turn % 2 === 0)) {
    const pick = await radioPick({ seed: now as SearchItem, heard, recentArtists: recent.map((r) => r.artist), seedBpm: lastBpm, deps: { radio: deps.radio, genre: deps.genre, bpm: deps.bpm, key: deps.key, energy: deps.energy }, artistWeight: rules.artistWeight, rnd: deps.rnd }).catch(() => null)
    if (pick) {
      turn++
      history.add(pick.item)
      lastPick = { from: 'radio', seed: now.title, genre: pick.genre, closeness: pick.closeness, fit: null, bpm: pick.bpm, seedBpm: lastBpm, matched: pick.matched, why: pick.why }
      return because(await asSong(pick.item, deps))
    }
  }
  const nowGenre = now ? await within(4000, deps.genre(now.title, now.artist), '') : ''
  let spare: SearchItem | null = null
  for (let tries = 0; tries < 3; tries++) {
    const pick = await relatedNext({ recent, taste: room, history, fair, lastBpm, turn, sources: deps.sources, rnd: deps.rnd, ...rules })
    turn++
    if (!pick) continue // a member's seed found nothing new: the next turn follows the last songs
    history.add(pick)
    const item = await deps.resolve(pick).catch(() => null)
    if (!item) continue
    history.add(item)
    // keep to the genre on now when one of the tries can
    if (nowGenre && tries < 2 && closeness(nowGenre, await within(4000, deps.genre(item.title, item.artist), '')) === 'far') {
      spare ??= item
      continue
    }
    lastPick = { from: 'related', seed: now?.title ?? '', fit: null, bpm: pick.bpm, seedBpm: lastBpm }
    return item
  }
  return spare
}
