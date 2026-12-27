/**
 * Popular mashups of the song on now (off by default, inside DJMIZ). One search per song a month:
 * results, hits and misses, are cached on this PC, and the quota is logged under "transitions".
 */
import { readJson } from './util'
import { keylessSearch, ytmVideos } from './ytmsearch'
import { create } from 'zustand'
import { canSpend } from './quota'
import { searchSongs, type SearchItem } from './ytsearch'

export interface Pair { from: { title: string; artist: string }; to: { title: string; artist: string } }
const TTL = 30 * 24 * 3600_000

const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** the track ids now playing as a transition, with the two songs, for the lyrics area */
export const useTransitions = create<{ byId: Record<string, Pair> }>(() => ({ byId: {} }))
export const transitionFor = (trackId: string): Pair | undefined => useTransitions.getState().byId[trackId]
export const markTransition = (videoId: string, p: Pair) => useTransitions.setState((s) => ({ byId: { ...s.byId, [`yt:${videoId}`]: p } }))

const REUPLOAD = /nightcore|sped ?up|slowed|8d|bass ?boost|lyrics?\b|karaoke|reverb/i
/** without a key, search videos: the general search leaves out their lengths, and few mashups come up in it */
const findVideos = (key: string, q: string, f: typeof fetch) => (key ? searchSongs(key, q, f, 'transitions') : ytmVideos(q))

/* ---------------- popular mashups of the song on now ---------------- */

export const MASHUP_VIEWS = 500_000
const JUNK = /gymnast|floor music|reaction|reacts|lyrics?\b|karaoke|nightcore|sped ?up|slowed|8d|16d|bass ?boost|status|whatsapp|comparison|plagiar|dance cover|choreo|fitness|workout/i

/** "Calm Down X One Dance [Mashup]" heard from One Dance -> "Calm Down"; null when it is no clear pair */
export function mashupPartner(rawTitle: string, title: string): string | null {
  const t = rawTitle.normalize('NFKC')
  if (!/mash\s*-?up|transition/i.test(t) || JUNK.test(t)) return null
  const core = t.replace(/[([][^)\]]*[)\]]/g, ' ').replace(/\|.*$/, ' ').replace(/[-–—]?\s*\b(tiktok |official |original )?(mash\s*-?up|transition)\b.*$/i, ' ')
  const sides = core.split(/\s+(?:x|×|vs\.?|&)\s+|\s*\/\s*/i).map((s) => s.trim()).filter(Boolean)
  if (sides.length !== 2) return null
  const want = words(title)
  // "Song - Artist" or "Artist - Song": one part of a side has to be the song itself
  const parts = (s: string) => s.split(/\s+[-–—]\s+/).map(words)
  const mine = sides.findIndex((s) => parts(s).includes(want))
  if (mine < 0 || !want) return null
  const other = sides[1 - mine].split(/\s+[-–—]\s+/)[0].trim()
  return words(other) && words(other) !== want ? other : null
}

const MASH = 'hibiq.mashups'
export interface Mashup { mashup: SearchItem; partner: SearchItem }
/** a popular mashup of this song with another one, plus that other song; searched once a month per song */
export async function findMashup(key: string, song: { title: string; artist: string }, heard: { videoId: string; title: string }[] = [], f: typeof fetch = (...a) => fetch(...a)): Promise<Mashup | null> {
  const k = `${words(song.artist)}|${words(song.title)}`
  const all = readJson<Record<string, { t: number; list: Mashup[] }>>(MASH, {})
  let list = all[k] && Date.now() - all[k].t < TTL ? all[k].list : null
  if (!list) {
    if (key ? !canSpend('transitions', 202) : !keylessSearch()) return null
    // without a key the searches cost nothing, so look under the names mashups go by on TikTok and
    // Instagram too; with a key, one search (each costs 100 of the day's units)
    const qs = key ? [`${song.title} ${song.artist} mashup`] : [`${song.title} ${song.artist} mashup`, `${song.title} tiktok mashup`, `${song.title} transition`, `${song.title} remix mashup`]
    const seen = new Set<string>()
    const answers = await Promise.allSettled(qs.map((q) => findVideos(key, q, f)))
    // nothing answered (refused, offline): not a "no mashup", so nothing is remembered
    if (!answers.some((x) => x.status === 'fulfilled')) throw new Error('no answer')
    const found = answers.flatMap((x) => (x.status === 'fulfilled' ? x.value : [])).filter((v) => !seen.has(v.videoId) && !!seen.add(v.videoId))
    const good = found
      .filter((v) => (v.views ?? 0) >= MASHUP_VIEWS && v.durationMs > 60_000 && v.durationMs < 420_000 && !REUPLOAD.test(v.channel))
      .map((v) => ({ v, other: mashupPartner(v.rawTitle, song.title) }))
      .filter((x): x is { v: SearchItem; other: string } => !!x.other)
      .sort((a, b) => (b.v.views ?? 0) - (a.v.views ?? 0))
    list = []
    for (const { v, other } of good.slice(0, 2)) {
      // the other half has to be a real song of that name, or the mashup would lead nowhere
      const p = (await searchSongs(key, other, f, 'transitions').catch(() => [] as SearchItem[])).find((s) => words(s.title) === words(other) && !/mash\s*-?up/i.test(s.rawTitle) && s.durationMs > 90_000)
      // the title names only this song: the other one is a surprise until it plays
      if (p) list.push({ mashup: { ...v, title: `${song.title} (mashup)`, artist: v.channel }, partner: p })
    }
    all[k] = { t: Date.now(), list }
    const keys = Object.keys(all).sort((a, b) => all[b].t - all[a].t)
    for (const x of keys.slice(150)) delete all[x]
    try {
      localStorage.setItem(MASH, JSON.stringify(all))
    } catch {
      /* full */
    }
  }
  return list.find((m) => !heard.some((h) => h.videoId === m.mashup.videoId || words(h.title) === words(m.partner.title))) ?? null
}
