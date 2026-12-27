import { interpolateWords } from './lrc'
import { romanize } from './romanize'
import type { Line, Lyrics, Word } from './types'

/**
 * Lyrics in English: which lines need it, what the song's own lyrics file already gives, and how the
 * result is put on screen. Two things get mixed up easily, so they have fixed names here:
 *  - `letters`: how a line SOUNDS, written in English letters ("teri galiyon mein")
 *  - `translation`: what a line MEANS, in English ("in your streets")
 * Everything in this file is pure; the lookups live in translate.ts.
 */

/** what the stage shows for a song in another language */
export type LyricLang = 'original' | 'both' | 'english'
export const LYRIC_LANGS: readonly LyricLang[] = ['original', 'both', 'english']

/** scripts we can name a language from. Kana marks a whole song as Japanese, since most lines mix in kanji. */
const SCRIPTS: [code: string, name: string, re: RegExp][] = [
  ['ko', 'Korean', /[가-힣]/],
  ['ja', 'Japanese', /[぀-ヿ]/],
  ['zh-CN', 'Chinese', /[一-鿿]/],
  ['hi', 'Hindi', /[ऀ-ॿ]/],
  ['pa', 'Punjabi', /[਀-੿]/],
  ['bn', 'Bengali', /[ঀ-৿]/],
  ['gu', 'Gujarati', /[઀-૿]/],
  ['ta', 'Tamil', /[஀-௿]/],
  ['te', 'Telugu', /[ఀ-౿]/],
  ['uk', 'Ukrainian', /[іїєґІЇЄҐ]/],
  ['ru', 'Russian', /[Ѐ-ӿ]/],
  ['el', 'Greek', /[Ͱ-Ͽ]/],
  ['ar', 'Arabic', /[؀-ۿ]/],
  ['he', 'Hebrew', /[֐-׿]/],
  ['th', 'Thai', /[฀-๿]/],
]
export const langName = (code: string | null) => SCRIPTS.find(([c]) => c === code)?.[1] ?? null

/** the line is written in a script other than Latin, so an English speaker cannot read it */
export const foreign = (text: string) => SCRIPTS.some(([, , re]) => re.test(text))

/** The song's language, told by its script; null when every line is in Latin letters (no guess is made). */
export function songLang(lines: Pick<Line, 'text'>[]): string | null {
  const n = new Map<string, number>()
  for (const l of lines) {
    const hit = SCRIPTS.find(([, , re]) => re.test(l.text))
    if (hit) n.set(hit[0], (n.get(hit[0]) ?? 0) + 1)
  }
  if (n.has('ja')) n.set('ja', n.get('ja')! + (n.get('zh-CN') ?? 0))
  if (n.has('uk')) n.set('uk', n.get('uk')! + (n.get('ru') ?? 0))
  let best: string | null = null
  for (const [c, k] of n) if (!best || k > n.get(best)!) best = c
  return best
}

// ---------- the second lines a lyrics file can carry ----------

/** consonants only, folded, so casual spellings of one sound compare as equal ("teree" and "teri") */
const bones = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '').replace(/[aeiouyh]/g, '').replace(/w/g, 'v').replace(/(.)\1+/g, '$1')

/** 0 to 1: how close two spellings sound */
export function soundsLike(a: string, b: string): number {
  const x = bones(a), y = bones(b)
  if (!x.length || !y.length) return 0
  let row = Array.from({ length: y.length + 1 }, (_, i) => i)
  for (let i = 1; i <= x.length; i++) {
    const next = [i]
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1))
    row = next
  }
  return 1 - row[y.length] / Math.max(x.length, y.length)
}

/** everyday English words that are not also common syllables in romanised Hindi, Korean or Japanese */
const ENGLISH = /\b(the|and|of|that|this|with|what|when|where|for|was|were|it|it's|i'm|i'll|i've|you're|don't|can't|won't|my|your|our|we|they|her|his|him|she|he|will|would|never|always|love|all|from|like|just|night|heart|if|be|been|not|have|has|every|there|here|how|who|but|only|one|more|down|up|out)\b/i

export type SecondLine = 'translation' | 'letters' | 'unknown'

/**
 * What a song's extra lines are. Judged over the whole song, because one short line proves nothing.
 * Uploads of Hindi songs often carry Hinglish here, and that is not a translation.
 */
export function judgeSecond(pairs: { text: string; second: string }[]): SecondLine {
  if (!pairs.length) return 'unknown'
  let sim = 0, n = 0, english = 0, originalEnglish = 0
  for (const { text, second } of pairs) {
    const r = romanize(text)
    if (r) { sim += soundsLike(r, second); n++ }
    if (ENGLISH.test(second) && !foreign(second)) english++
    if (ENGLISH.test(text)) originalEnglish++
  }
  if (n && sim / n >= 0.6) return 'letters'
  const rate = english / pairs.length
  // a song already in English gains nothing from its own extra lines
  if (rate >= 0.3 && originalEnglish / pairs.length < 0.5) return 'translation'
  if (n || pairs.some((p) => foreign(p.text))) return pairs.every((p) => !foreign(p.second)) && rate < 0.12 && pairs.length >= 4 ? 'letters' : 'unknown'
  return 'unknown'
}

export interface EnglishPlan {
  /** the song with each line's `letters` filled in and no translation */
  base: Lyrics
  lang: string | null
  /** English already in the lyrics file, line by line */
  own: (string | null)[]
  /** lines that still need a translation */
  need: boolean[]
}

/** Work out what a song needs. Pure and cheap enough to run once per song. */
export function planEnglish(lyrics: Lyrics): EnglishPlan {
  const { lines } = lyrics
  const parts = lines.map((l) => l.translation?.split(' / ') ?? [])
  const cols = Math.max(0, ...parts.map((p) => p.length))
  const kinds = Array.from({ length: cols }, (_, c) => judgeSecond(lines.flatMap((l, i) => (parts[i][c] ? [{ text: l.text, second: parts[i][c] }] : []))))
  const pick = (i: number, kind: SecondLine) => parts[i].find((_, c) => kinds[c] === kind) ?? null
  const own = lines.map((_, i) => pick(i, 'translation'))
  const changed = lines.some((l) => l.translation || romanize(l.text))
  return {
    base: changed ? { ...lyrics, lines: lines.map((l, i) => { const { translation: _drop, ...rest } = l; const letters = romanize(l.text) ?? pick(i, 'letters'); return letters ? { ...rest, letters } : rest }) } : lyrics,
    lang: songLang(lines),
    own,
    need: lines.map((l, i) => !own[i] && foreign(l.text)),
  }
}

// ---------- putting it on screen ----------

/** English words across the time the original line is sung, longer words held longer */
export function spreadWords(text: string, from: number, to: number): Word[] {
  const ws = interpolateWords(text, 0, 10_000)
  const total = ws.at(-1)?.end || 1
  const at = (t: number) => Math.round(from + (t / total) * Math.max(1, to - from))
  return ws.map((w) => ({ ...w, start: at(w.start), end: at(w.end) }))
}

/** Original lines with the English carried along, for styles that set it in their own layout. */
export const withEnglish = (base: Lyrics, english: (string | null)[]): Lyrics =>
  english.some(Boolean) ? { ...base, lines: base.lines.map((l, i) => (english[i] ? { ...l, translation: english[i] } : l)) } : base

/**
 * The song in English. Lines keep the original's start and end. Word styles need word times, which a
 * translation does not have, so its words share out the time the original line was sung in, and the
 * song is marked as timed by line. A line with no English stays as it was written.
 */
export function inEnglish(base: Lyrics, english: (string | null)[]): Lyrics {
  if (!english.some(Boolean)) return base
  return {
    ...base,
    timing: base.timing === 'word' ? 'line' : base.timing,
    lines: base.lines.map((l, i) => {
      const text = english[i]
      if (!text) return l
      const { letters: _sound, ...rest } = l
      return { ...rest, text, words: spreadWords(text, l.words[0]?.start ?? l.start, l.words.at(-1)?.end ?? l.end) }
    }),
  }
}
