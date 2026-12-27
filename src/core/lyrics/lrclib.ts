import { delMany, entries, get as idbGet, set as idbSet } from 'idb-keyval'
import { lyricsFromLrc, lyricsFromPlain } from './lrc'
import { lyricOrder, type LyricSource } from './order'
import { pinnedRecord } from './pinned'
import type { Lyrics, LyricsState, Track } from './types'

const BASE = 'https://lrclib.net/api'
const MISS_TTL = 24 * 3600_000

export interface LrclibRecord {
  id: number
  trackName: string
  artistName: string
  albumName: string
  duration: number // seconds
  instrumental: boolean
  plainLyrics: string | null
  syncedLyrics: string | null
}

/**
 * Player titles carry suffixes LRCLIB rarely agrees on: "- Remastered 2011", "(feat. X)", "- Live",
 * and Indian film songs' `(From "Brahmastra")` / `[From "Aashiqui 2"]`.
 */
export function cleanTitle(t: string) {
  return t
    .replace(/&quot;/g, '"')
    .replace(/\s*[([]\s*from\s+(?:the\s+)?[^)\]]*[)\]]/gi, '')
    .replace(/\s*[-–]\s*(\d{4}\s*)?(remaster(ed)?|live|mono|stereo|radio edit|single version|deluxe|bonus track|from .+|.*version.*)(\s*\d{4})?$/i, '')
    .replace(/\s*[([](feat\.?|ft\.?|with)\s[^)\]]+[)\]]/i, '')
    .trim()
}
const primaryArtist = (a: string) => a.split(/,|&| feat\.? | x /i)[0].trim()

/** lower case, Latin accents dropped; Indic vowel signs are kept (they are part of the letter) */
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim()
const acts = (a: string) => a.split(/\s*(?:,|&|\/|;|\bfeat\.?|\bft\.?|\bfeaturing\b|\sx\s|\sand\s)\s*/i).map((n) => n.trim()).filter((n) => norm(n).length > 1)
const names = (a: string) => acts(a).map(norm)

const sameTitle = (a: string, b: string) => norm(cleanTitle(a)) === norm(cleanTitle(b))

/** Any credited act on one side appears on the other ("Pritam, Arijit Singh" vs "Arijit Singh"). */
export function artistMatch(recordArtist: string, trackArtist: string): boolean {
  const rec = norm(recordArtist)
  const want = norm(trackArtist)
  if (!rec || !want) return false
  return names(trackArtist).some((n) => rec.includes(n)) || names(recordArtist).some((n) => want.includes(n))
}

/** a "(with X)" / "(feat. X)" / "[ft. X]" credit in a title or an album name; an album named after an act ("X (All Time Hits)") is not one */
const FEAT = /[([]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]/gi
const featured = (field: string | null | undefined) => [...(field ?? '').matchAll(FEAT)].flatMap((m) => names(m[1]))

/** The acts a track names besides its main one: "(with X)", "(feat. X)", "[ft. X]" in the title, and the rest of the artist field. */
export function guestsOf(t: Pick<Track, 'title' | 'artist'>): string[] {
  const credited = acts(t.artist ?? '')
  const fromTitle = [...(t.title ?? '').matchAll(FEAT)].flatMap((m) => acts(m[1]))
  const seen = new Set([norm(credited[0] ?? '')])
  const out: string[] = []
  for (const g of [...credited.slice(1), ...fromTitle]) {
    if (!seen.has(norm(g))) out.push(g)
    seen.add(norm(g))
  }
  return out
}

/** a credited act is the name, or begins or ends with it ("Oxlade (2)", "Oxlade • Camila Cabello"); "Nas" is not "Lil Nas X" */
const credits = (field: string | null | undefined, n: string) => {
  const k = norm(n)
  return names(field ?? '').some((a) => a === k || a.startsWith(`${k} `) || a.endsWith(` ${k}`))
}

/**
 * 2: the record's artist credits a guest beside another act of the track; 1: only its title or album
 * credits a guest (one such upload held the solo words); 0: no credit.
 */
export function guestCredit(r: LrclibRecord, track: Pick<Track, 'title' | 'artist'>, guests = guestsOf(track)): 0 | 1 | 2 {
  if (!guests.length) return 0
  const all = [acts(track.artist ?? '')[0] ?? '', ...guests].filter(Boolean)
  if (guests.some((g) => credits(r.artistName, g)) && all.filter((a) => credits(r.artistName, a)).length >= 2) return 2
  const inBrackets = [...featured(r.trackName), ...featured(r.albumName)]
  return guests.some((g) => inBrackets.includes(norm(g))) ? 1 : 0
}

/**
 * A track that names a guest: only synced uploads of the same title that credit the guest vote, artist
 * credits before title or album ones. The caller has already judged the length; a title credit alone must
 * also be within 4 s (one at 141 s of a 149 s song held the solo words). Many feat. uploads leave the guest
 * out, so with none of those the list is returned as it is.
 */
function guestTier(list: LrclibRecord[], track: Pick<Track, 'title' | 'artist' | 'durationMs'>): LrclibRecord[] {
  const guests = guestsOf(track)
  if (!guests.length) return list
  const same = list.filter((r) => r.syncedLyrics && sameTitle(r.trackName ?? '', track.title))
  const byArtist = same.filter((r) => guestCredit(r, track, guests) === 2)
  if (byArtist.length) return byArtist
  const close = (r: LrclibRecord) => !track.durationMs || Math.abs((r.duration ?? 0) * 1000 - track.durationMs) <= 4000
  const byTitle = same.filter((r) => close(r) && guestCredit(r, track, guests) === 1)
  return byTitle.length ? byTitle : list
}

/** Lower is better. Prefers synced lyrics, close duration, matching title and artist. */
export function score(r: LrclibRecord, track: Track): number {
  // a player may not know the length yet: then it says nothing about the match
  const dd = track.durationMs ? Math.abs((r.duration ?? 0) - track.durationMs / 1000) : 0
  let s = dd > 4 ? 40 + dd : dd
  if (!r.syncedLyrics) s += r.instrumental ? 6 : 15
  const titleOk = sameTitle(r.trackName ?? '', track.title)
  const artistOk = artistMatch(r.artistName ?? '', track.artist)
  if (!titleOk) s += 10
  if (!artistOk) s += 12
  if (!titleOk && !artistOk) s += 30 // a same-length record of another song by another act
  return s
}

/* ---------------- consensus between duplicate uploads ---------------- */

/** Start times of the sung (non-empty) lines of an LRC, sorted. */
export function lineTimes(lrc: string): number[] {
  const out: number[] = []
  for (const m of lrc.matchAll(/^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\][^\S\n]*\S/gm)) {
    out.push(Number(m[1]) * 60_000 + Number(m[2]) * 1000 + (m[3] ? Number(m[3].padEnd(3, '0').slice(0, 3)) : 0))
  }
  return out.sort((a, b) => a - b)
}

/** Median gap from each line in `a` to the nearest line in `b`, both ways (ms). */
export function timingDistance(a: number[], b: number[]): number {
  const one = (x: number[], y: number[]) => {
    const d = x.map((t) => {
      let lo = 0
      let hi = y.length - 1
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (y[mid] < t) lo = mid + 1
        else hi = mid
      }
      return Math.min(Math.abs(y[lo] - t), lo > 0 ? Math.abs(y[lo - 1] - t) : Infinity)
    })
    d.sort((p, q) => p - q)
    return d[d.length >> 1] ?? Infinity
  }
  if (!a.length || !b.length) return Infinity
  return Math.max(one(a, b), one(b, a))
}

/** two uploads whose lines sit this close are the same sync */
const AGREE_MS = 700

/**
 * Popular songs (Hindi film songs most of all) have many uploads of the same length, and some are
 * synced to another cut: seconds early, or drifting. `ranked` is best-first; the pick is the upload
 * the most others agree with, ties going to the better-ranked one.
 */
export function pickConsensus(ranked: LrclibRecord[]): LrclibRecord | undefined {
  const synced = ranked.filter((r) => r.syncedLyrics)
  if (synced.length < 3) return ranked[0]
  const times = synced.map((r) => lineTimes(r.syncedLyrics!))
  // uploads with broken timestamps lose most of their lines; never pick one of those
  const counts = times.map((t) => t.length).sort((a, b) => a - b)
  const typical = counts[counts.length >> 1]
  let best = -1
  let bestSupport = -1
  times.forEach((t, i) => {
    if (t.length < typical * 0.6) return
    let support = 0
    times.forEach((u, j) => {
      if (i !== j && timingDistance(t, u) < AGREE_MS) support++
    })
    if (support > bestSupport) {
      best = i
      bestSupport = support
    }
  })
  return best >= 0 ? synced[best] : ranked[0]
}

/** The best record for the track from a candidate list, or undefined when none is close enough. */
export function chooseRecord(list: LrclibRecord[], track: Track): LrclibRecord | undefined {
  const ranked = list
    .map((r) => [score(r, track), r] as const)
    .filter(([s]) => s < 45)
    .sort((a, b) => a[0] - b[0])
    .map(([, r]) => r)
  if (!ranked.length) return undefined
  // synced beats plain whenever a synced one qualifies at all
  const synced = ranked.filter((r) => r.syncedLyrics)
  return synced.length ? pickConsensus(guestTier(synced, track)) : ranked[0]
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  // a server that never answers must not keep the lyrics loading for ever
  const limit = AbortSignal.timeout(15_000)
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, limit]) : limit })
  if (res.status === 404 || res.status === 400) return null
  if (!res.ok) throw new Error(`LRCLIB ${res.status}`)
  return (await res.json()) as T
}

/** Exact signature plus title-and-artist search; `exact` is the signature hit even when it lost the vote. */
async function matchRecord(track: Track, signal?: AbortSignal): Promise<{ best: LrclibRecord | null; exact: LrclibRecord | null }> {
  const dur = Math.round(track.durationMs / 1000)
  const q = (p: Record<string, string | number>) => new URLSearchParams(Object.entries(p).map(([k, v]) => [k, String(v)]))

  // 1. exact signature (LRCLIB tolerates ±2 s duration); it needs every field, so skip when any is missing.
  // It returns one upload, which may be synced to another cut, so it is checked against the others below.
  const exact =
    track.title && track.artist && track.album && dur
      ? await getJson<LrclibRecord>(`${BASE}/get?${q({ track_name: track.title, artist_name: track.artist, album_name: track.album, duration: dur })}`, signal)
      : null

  // 2. search: cleaned title + primary artist, then a loose query
  const title = cleanTitle(track.title)
  const artist = primaryArtist(track.artist)
  let results = artist ? ((await getJson<LrclibRecord[]>(`${BASE}/search?${q({ track_name: title, artist_name: artist })}`, signal)) ?? []) : []
  if (!results.length) results = (await getJson<LrclibRecord[]>(`${BASE}/search?${q({ q: `${title} ${artist}` })}`, signal)) ?? []
  // the main act's search can be all solo uploads: ask for the guest's too
  const guests = guestsOf(track)
  if (guests.length && !results.some((r) => guestCredit(r, track, guests) === 2)) {
    const more = (await getJson<LrclibRecord[]>(`${BASE}/search?${q({ track_name: title, artist_name: guests[0] })}`, signal)) ?? []
    results = [...results, ...more.filter((r) => !results.some((x) => x.id === r.id))]
  }
  const pool = exact ? [exact, ...results.filter((r) => r.id !== exact.id)] : results
  return { best: chooseRecord(pool, track) ?? null, exact }
}

export async function findRecord(track: Track, signal?: AbortSignal): Promise<LrclibRecord | null> {
  const { best, exact } = await matchRecord(track, signal)
  if (best) return best
  // 3. the song's name alone: players and video titles often get the artist wrong or messy
  const loose = await titleOnly(cleanTitle(track.title), track.durationMs, signal, track)
  return loose ?? exact // plain-only exact match, or null
}

/**
 * Last resort, the way you'd search by hand: the title alone, then just its first few letters.
 * Length guards it: a result more than ~8 s longer or shorter than the playing track is another
 * song with the same name. Among the rest, exact titles and the closest length come first, and
 * duplicate uploads are put to the same consensus vote as the main search.
 */
export async function titleOnly(title: string, durationMs: number, signal?: AbortSignal, from?: Pick<Track, 'title' | 'artist'>): Promise<LrclibRecord | null> {
  const q = (p: Record<string, string>) => new URLSearchParams(p)
  const want = norm(title)
  if (!want) return null
  const dd = (r: LrclibRecord) => (durationMs ? Math.abs((r.duration ?? 0) * 1000 - durationMs) : 0)
  const fits = (r: LrclibRecord) => !durationMs || dd(r) <= 8000
  const firstGood = (list: LrclibRecord[]) => {
    const ok = list.filter((r) => fits(r) && (r.syncedLyrics || r.plainLyrics || r.instrumental))
    const rank = (r: LrclibRecord) => (norm(cleanTitle(r.trackName ?? '')) === want ? 0 : 100_000) + dd(r)
    ok.sort((a, b) => rank(a) - rank(b)) // stable: equal ranks keep LRCLIB's order
    const synced = ok.filter((r) => r.syncedLyrics)
    return synced.length ? pickConsensus(from ? guestTier(synced, { ...from, durationMs }) : synced) : ok[0]
  }
  const byTitle = (await getJson<LrclibRecord[]>(`${BASE}/search?${q({ track_name: title })}`, signal)) ?? []
  const a = firstGood(byTitle)
  if (a) return a
  // the first word or ~6 letters, matched against the start of each result's title
  const head = want.split(' ')[0].length >= 5 ? want.split(' ')[0] : want.slice(0, 6).trim()
  if (head.length < 3) return null
  const byHead = (await getJson<LrclibRecord[]>(`${BASE}/search?${q({ q: head })}`, signal)) ?? []
  return firstGood(byHead.filter((r) => norm(r.trackName ?? '').startsWith(head))) ?? null
}

/**
 * A mashup's own synced sheet, if someone made one: LRCLIB searched by the video's title, kept only
 * when the record says mashup (or names two songs) and its length is within 3 s of the video. Never a
 * guess: when there is none, the mashup plays without lyrics.
 */
export async function mashupRecord(videoTitle: string, durationMs: number, signal?: AbortSignal): Promise<LrclibRecord | null> {
  const clean = videoTitle.replace(/[([][^)\]]*(official|video|audio|lyric|visualizer|hd|4k)[^)\]]*[)\]]/gi, ' ').replace(/\s+/g, ' ').trim()
  if (!clean || !durationMs) return null
  const list = (await getJson<LrclibRecord[]>(`${BASE}/search?${new URLSearchParams({ q: clean })}`, signal).catch(() => null)) ?? []
  const two = (r: LrclibRecord) => /mash\s*-?up|transition|\bx\b|\bvs\.?\b/i.test(`${r.trackName ?? ''} ${r.albumName ?? ''}`)
  const fits = list.filter((r) => r.syncedLyrics && two(r) && Math.abs((r.duration ?? 0) * 1000 - durationMs) <= 3000)
  fits.sort((a, b) => Math.abs((a.duration ?? 0) * 1000 - durationMs) - Math.abs((b.duration ?? 0) * 1000 - durationMs))
  return fits[0] ?? null
}

export function lyricsFromRecord(r: LrclibRecord, track: Track): LyricsState {
  if (r.syncedLyrics) {
    const lyrics = lyricsFromLrc(r.syncedLyrics, 'lrclib', track.durationMs)
    if (lyrics.lines.length) return { status: 'ready', lyrics: { ...lyrics, credit: r.artistName, ...(r.duration ? { recordMs: Math.round(r.duration * 1000) } : {}) } }
  }
  if (r.plainLyrics?.trim()) return { status: 'ready', lyrics: { ...lyricsFromPlain(r.plainLyrics, track.durationMs, 'lrclib'), credit: r.artistName } }
  if (r.instrumental) return { status: 'instrumental' }
  return { status: 'none' }
}

interface EditEntry {
  at: number
  lyrics: Lyrics
}
interface CacheEntry {
  at: number
  record: LrclibRecord | null
  /** looked up with the track's guest in mind */
  guest?: true
}
// v3: picks made before the consensus check (some were synced to another cut) are looked up again
const editKey = (t: Track) => `lrclib:edit:v1:${t.id}`
const key = (t: Track) => `lrclib:v3:${t.id}`

/* ---------------- sped-up / slowed / nightcore edits ---------------- */

const EDIT_RE = /\s*[-–([]?\s*\b(?:super\s+)?(?:sped\s*up|speed\s*up|slowed(?:\s*(?:\+|and|&)\s*reverb(?:ed)?)?|nightcore|daycore|reverb(?:ed)?)\b(?:\s*version)?\s*[)\]]?/gi

/** The original song's title if this title marks a sped-up / slowed / nightcore edit. */
export function editBaseTitle(title: string): string | null {
  if (!new RegExp(EDIT_RE.source, 'i').test(title)) return null
  const base = title.replace(EDIT_RE, ' ').replace(/\s+[-–]\s*$/, '').replace(/\s{2,}/g, ' ').trim()
  return base && base.toLowerCase() !== title.toLowerCase() ? base : null
}

/** Stretch every timestamp by `factor` (edit length / original length). */
export function scaleLyrics(l: Lyrics, factor: number): Lyrics {
  const s = (t: number) => Math.round(t * factor)
  return {
    ...l,
    speed: 1 / factor,
    lines: l.lines.map((ln) => ({ ...ln, start: s(ln.start), end: s(ln.end), words: ln.words.map((w) => ({ ...w, start: s(w.start), end: s(w.end) })) })),
  }
}

/** Original record for an edit: synced lyrics with the same base title, by the same act when possible. */
async function findOriginal(track: Track, base: string, signal?: AbortSignal): Promise<LrclibRecord | null> {
  const q = (p: Record<string, string>) => new URLSearchParams(p)
  const artist = primaryArtist(track.artist)
  const want = norm(cleanTitle(base))
  let res = (await getJson<LrclibRecord[]>(`${BASE}/search?${q({ track_name: cleanTitle(base), artist_name: artist })}`, signal)) ?? []
  if (!res.some((r) => r.syncedLyrics)) res = (await getJson<LrclibRecord[]>(`${BASE}/search?${q({ q: cleanTitle(base) })}`, signal)) ?? []
  const ok = res.filter((r) => r.syncedLyrics && norm(cleanTitle(r.trackName)) === want && !editBaseTitle(r.trackName))
  // edits are uploaded under the uploader's name, so the original act is unknown: prefer a matching
  // artist, then the act with the most copies of this song on LRCLIB (popular originals are duplicated)
  const copies = new Map<string, number>()
  for (const r of res) if (norm(cleanTitle(r.trackName)) === want) copies.set(norm(r.artistName), (copies.get(norm(r.artistName)) ?? 0) + 1)
  const rank = (r: LrclibRecord) => (norm(r.artistName).includes(norm(artist)) ? 1000 : 0) + (copies.get(norm(r.artistName)) ?? 0)
  ok.sort((a, b) => rank(b) - rank(a))
  // the edit must actually be faster (sped up, nightcore) or slower (slowed, daycore) than the candidate
  const faster = /sped|speed|nightcore/i.test(track.title)
  const slower = /slowed|daycore|reverb/i.test(track.title) && !faster
  return (
    ok.find((r) => {
      // unknown original act: only trust one that LRCLIB lists more than once for this title
      if (rank(r) < 2) return false
      const speed = (r.duration * 1000) / track.durationMs
      if (speed < 1 / 1.7 || speed > 1.8) return false
      if (faster) return speed > 1.04
      if (slower) return speed < 0.96
      return true
    }) ?? null
  )
}

/** drop every cached answer for the track, misses too (Retry, Re-check) */
export const forgetLyrics = (t: Track) => delMany([key(t), `lrclib:v2:${t.id}`, editKey(t)]).catch(() => {})

/** every song played stays readable offline, up to this many; the oldest go first */
const MAX_SONGS = 2000
let saves = 0
async function keep(k: string, v: CacheEntry | EditEntry) {
  await idbSet(k, v)
  if (saves++ % 50) return // look now and then, not on every song
  const all = (await entries<string, { at: number }>()).filter(([x]) => String(x).startsWith('lrclib:'))
  if (all.length > MAX_SONGS) await delMany(all.sort((a, b) => a[1].at - b[1].at).slice(0, all.length - MAX_SONGS).map(([x]) => x))
}

/** The stretched original for a sped-up / slowed edit, or null. */
async function editLyrics(track: Track, base: string, signal?: AbortSignal): Promise<Lyrics | null> {
  const rec = await findOriginal(track, base, signal)
  if (!rec?.syncedLyrics) return null
  const original = lyricsFromLrc(rec.syncedLyrics, 'lrclib', rec.duration * 1000)
  if (!original.lines.length) return null
  return { ...scaleLyrics(original, track.durationMs / (rec.duration * 1000)), credit: rec.artistName }
}

/**
 * Lyrics for the track, trying the sources in the user's order (see ./order). Saved answers come
 * first, in the same order. For an edit, a source only wins outright with synced lyrics at the
 * edit's own length; anything weaker is kept as the fallback, the first one found winning.
 */
export async function loadLyrics(track: Track, signal?: AbortSignal, order: readonly LyricSource[] = lyricOrder()): Promise<LyricsState> {
  const base = track.durationMs ? editBaseTitle(track.title) : null
  const guests = guestsOf(track)
  // picked before guests counted: a record that leaves the guest out is looked up once more
  let stale: LrclibRecord | null = null
  let failed = false
  // a song with a chosen record uses that one, whatever was saved before; when it can't be had, the usual way below
  const pin = pinnedRecord(track)
  if (pin) {
    // without IndexedDB (a private window) the call itself throws
    const saved = await (async () => idbGet<CacheEntry>(key(track)))().catch(() => undefined)
    if (saved?.record?.id === pin) return lyricsFromRecord(saved.record, track)
    try {
      const rec = await getJson<LrclibRecord>(`${BASE}/get/${pin}`, signal)
      if (rec?.id === pin && rec.syncedLyrics) {
        if (track.durationMs) void keep(key(track), { at: Date.now(), record: rec, guest: true }).catch(() => {})
        return lyricsFromRecord(rec, track)
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      failed = true
    }
  }
  for (const src of order) {
    try {
      if (src === 'edit') {
        if (!base) continue
        const saved = await idbGet<EditEntry>(editKey(track))
        if (saved) return { status: 'ready', lyrics: saved.lyrics }
      } else {
        const cached = await idbGet<CacheEntry>(key(track))
        if (cached?.record && guests.length && !cached.guest && guestCredit(cached.record, track, guests) < 2) stale = cached.record
        else if (cached && (cached.record || Date.now() - cached.at < MISS_TTL)) return cached.record ? lyricsFromRecord(cached.record, track) : { status: 'none' }
      }
    } catch {
      /* IndexedDB unavailable (private mode): fall through to network */
    }
  }

  const strong = (r: LrclibRecord) => !base || (!!r.syncedLyrics && Math.abs(r.duration * 1000 - track.durationMs) < 3000 && !!editBaseTitle(r.trackName))
  let fallback: LrclibRecord | null = null
  let exact: LrclibRecord | null = null
  // an answer found while a source was down, or without knowing the song's length, is a guess: ask again next time
  const save = (record: LrclibRecord | null) => void (!failed && track.durationMs && keep(key(track), { at: Date.now(), record, ...(guests.length ? { guest: true as const } : {}) }).catch(() => {})) // no IndexedDB in a private window
  for (const src of order) {
    try {
      if (src === 'edit') {
        if (!base) continue
        const lyrics = await editLyrics(track, base, signal)
        if (lyrics) {
          await keep(editKey(track), { at: Date.now(), lyrics }).catch(() => {})
          return { status: 'ready', lyrics }
        }
        continue
      }
      let rec: LrclibRecord | null
      if (src === 'match') ({ best: rec, exact } = await matchRecord(track, signal))
      else rec = await titleOnly(cleanTitle(track.title), track.durationMs, signal, track)
      if (rec && strong(rec)) {
        save(rec)
        return lyricsFromRecord(rec, track)
      }
      fallback ??= rec
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      failed = true
    }
  }
  fallback ??= exact ?? stale // a plain-only exact match, or the answer kept from before
  if (!fallback && failed) return { status: 'error', message: navigator.onLine ? 'LRCLIB did not respond' : 'You are offline' }
  save(fallback)
  return fallback ? lyricsFromRecord(fallback, track) : { status: 'none' }
}

export type { Lyrics }
