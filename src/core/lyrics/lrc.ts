import type { Line, Lyrics, Timing, Word } from './types'

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g
const WORD_TAG = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g
const OFFSET_TAG = /^\[offset:\s*([+-]?\d+)\s*\]/im

function toMs(m: string, s: string, frac?: string): number {
  const f = frac ? Number(frac.padEnd(3, '0').slice(0, 3)) : 0
  return Number(m) * 60_000 + Number(s) * 1000 + f
}

interface RawLine {
  start: number
  text: string
  words?: Word[]
}

/** Parse standard and enhanced (A2 `<mm:ss.xx>`) LRC. Empty lines are kept as gap markers. */
export function parseLrc(src: string): { raw: RawLine[]; wordTimed: boolean } {
  const offset = Number(OFFSET_TAG.exec(src)?.[1] ?? 0)
  const raw: RawLine[] = []
  let wordTimed = false

  for (const physical of src.split(/\r?\n/)) {
    const stamps: number[] = []
    TIME_TAG.lastIndex = 0
    let m: RegExpExecArray | null
    let lastIdx = 0
    while ((m = TIME_TAG.exec(physical)) && m.index === lastIdx) {
      stamps.push(toMs(m[1], m[2], m[3]) - offset)
      lastIdx = TIME_TAG.lastIndex
    }
    if (!stamps.length) continue
    const body = physical.slice(lastIdx)

    let words: Word[] | undefined
    if (/<\d{1,3}:\d{1,2}/.test(body)) {
      wordTimed = true
      words = []
      const parts = body.split(WORD_TAG)
      if (parts[0].trim()) words.push({ text: parts[0].trim(), start: stamps[0], end: stamps[0] })
      // split with 3 capture groups: [lead, m, s, f, text, m, s, f, text...]
      for (let i = 1; i < parts.length; i += 4) {
        const t = toMs(parts[i], parts[i + 1], parts[i + 2]) - offset
        const text = parts[i + 3] ?? ''
        if (text.trim()) words.push({ text: text.trim(), start: t, end: t })
        else if (words.length) words[words.length - 1].end = t
      }
    }
    const text = body.replace(WORD_TAG, '').replace(/\s+/g, ' ').trim()
    for (const start of stamps) raw.push({ start, text, words: words?.map((w) => ({ ...w })) })
  }
  raw.sort((a, b) => a.start - b.start)
  return { raw, wordTimed }
}

const isBacking = (t: string) => /^\(.*\)$/.test(t.trim())

// Hiragana/Katakana, CJK ext A, CJK unified, compatibility ideographs (Hangul uses spaces, so it stays whole)
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/

/** Whitespace tokens; Han/Kana runs (no spaces in the script) become one unit per character. */
function tokenize(text: string): { text: string; sp: boolean }[] {
  const out: { text: string; sp: boolean }[] = []
  for (const tok of text.split(/\s+/).filter(Boolean)) {
    if (CJK.test(tok) && tok.length > 1) {
      const chars = Array.from(tok)
      chars.forEach((c, i) => {
        // keep trailing punctuation attached to the character before it
        if (i > 0 && /[、。，．！？!?,.」』）)]/.test(c)) out[out.length - 1].text += c
        else out.push({ text: c, sp: false })
      })
      out[out.length - 1].sp = true
    } else out.push({ text: tok, sp: true })
  }
  return out
}

/** Sung length of a line in "units": letters (a Han/Kana character counts 2) plus a little per word. */
function lineUnits(text: string): number {
  const toks = tokenize(text).map((t) => t.text)
  return toks.reduce((n, t) => n + (CJK.test(t) ? 2 : t.length), 0) + toks.length * 0.63
}

/** ms per unit for a song with no measured pace (a brisk pop delivery) */
export const DEFAULT_PACE = 95

/**
 * The song's own singing pace: the median of line length / line span over lines that are followed
 * closely by the next one. Hindi film songs and ballads run near 200 ms a letter, rap near 75; a
 * fixed guess made slow songs finish each line's words halfway through it.
 */
export function songPace(raw: { start: number; text: string }[]): number {
  const rates: number[] = []
  for (let i = 0; i < raw.length - 1; i++) {
    if (!raw[i].text) continue
    let n = i + 1
    while (raw[n] && raw[n].start === raw[i].start) n++
    if (!raw[n]) break
    const span = raw[n].start - raw[i].start
    const units = lineUnits(raw[i].text)
    if (span >= 800 && span <= 15_000 && units >= 3) rates.push(span / units)
  }
  if (rates.length < 5) return DEFAULT_PACE
  rates.sort((a, b) => a - b)
  return Math.max(60, Math.min(320, rates[rates.length >> 1]))
}

/**
 * Spread words across the sung portion of a line, weighted by length so long words hold longer.
 * The sung portion follows the song's pace, so a line followed by a long gap does not crawl and a
 * slowly sung line is not rushed.
 */
export function interpolateWords(text: string, start: number, end: number, pace = DEFAULT_PACE): Word[] {
  const toks = tokenize(text)
  const tokens = toks.map((t) => t.text)
  if (!tokens.length) return []
  // a typical line fills its span; 1.15 leaves room for lines a little slower than the median
  const sung = Math.min((end - start) * 0.94, Math.max(500, lineUnits(text) * pace * (pace === DEFAULT_PACE ? 1 : 1.15)))
  const weights = tokens.map((t) => (CJK.test(t) ? 3 : t.length + 2))
  const total = weights.reduce((a, b) => a + b, 0)
  let t = start
  return tokens.map((tok, i) => {
    const d = (weights[i] / total) * sung
    const w: Word = { text: tok, start: Math.round(t), end: Math.round(t + d), sp: toks[i].sp }
    t += d
    return w
  })
}

/** Max time a line stays "active" when the next line is far away (e.g. before a solo). */
function lineCap(text: string, pace: number) {
  return Math.max(2600, text.length * 140 + 1200, pace > DEFAULT_PACE ? lineUnits(text) * pace * 1.6 + 1200 : 0)
}

export function buildLines(raw: RawLine[], durationMs?: number): Line[] {
  const lines: Line[] = []
  const pace = songPace(raw)
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i]
    if (!r.text) continue
    const prev = lines[lines.length - 1]
    if (prev && r.start === prev.start) {
      // same timestamp as the line before: a translation/romanisation, not a new sung line
      prev.translation = prev.translation ? `${prev.translation} / ${r.text}` : r.text
      continue
    }
    let n = i + 1
    while (raw[n] && raw[n].start === r.start) n++
    const nextStart = raw[n]?.start ?? (durationMs ?? r.start + lineCap(r.text, pace))
    const end = Math.min(nextStart, r.start + lineCap(r.text, pace))
    let words = r.words?.length ? r.words : interpolateWords(r.text, r.start, end, pace)
    if (r.words?.length) {
      // close open word ends: each word ends where the next starts, the last at line end
      words = words.map((w, j) => ({
        ...w,
        end: w.end > w.start ? w.end : (words[j + 1]?.start ?? Math.min(end, w.start + 900)),
      }))
    }
    lines.push({ index: lines.length, start: r.start, end, text: r.text, words, kind: isBacking(r.text) ? 'backing' : 'main' })
  }
  return lines
}

export function lyricsFromLrc(src: string, source: Lyrics['source'], durationMs?: number): Lyrics {
  const { raw, wordTimed } = parseLrc(src)
  const timing: Timing = wordTimed ? 'word' : 'line'
  return { lines: buildLines(raw, durationMs), timing, instrumental: false, source }
}

/**
 * Plain lyrics only: estimate timing by spreading lines over the song, skipping a typical intro
 * and outro, weighting by length. Blank lines in the source become short breaths.
 */
export function lyricsFromPlain(plain: string, durationMs: number, source: Lyrics['source']): Lyrics {
  const rows = plain.split(/\r?\n/).map((l) => l.trim())
  const intro = Math.min(15_000, durationMs * 0.07)
  const outro = Math.min(12_000, durationMs * 0.05)
  const span = Math.max(10_000, durationMs - intro - outro)
  const weights = rows.map((r) => (r ? r.length + 14 : 10))
  const total = weights.reduce((a, b) => a + b, 0)
  const raw: RawLine[] = []
  let t = intro
  rows.forEach((r, i) => {
    raw.push({ start: Math.round(t), text: r })
    t += (weights[i] / total) * span
  })
  return { lines: buildLines(raw, durationMs), timing: 'estimated', instrumental: false, source }
}

/** Binary search: index of the line active at t, or the last line that started; -1 before the first. */
export function lineAt(lines: Line[], t: number): number {
  let lo = 0
  let hi = lines.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid].start <= t) {
      ans = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return ans
}

/** 0..1 progress of a word at t. */
export const wordProgress = (w: Word, t: number) =>
  t <= w.start ? 0 : t >= w.end ? 1 : (t - w.start) / Math.max(1, w.end - w.start)
