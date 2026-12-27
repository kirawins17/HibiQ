import { interpolateWords } from '@/core/lyrics/lrc'
import type { Line, Word } from '@/core/lyrics/types'

const squash = (s: string) => s.replace(/\s+/g, '')

/**
 * The words a banner draws. Normally the line's own words; when they do not spell the whole line
 * (partial word tags, a stray tag) the text is re-split so no word of the line can be missing.
 */
export function bannerWords(line: Pick<Line, 'text' | 'words' | 'start' | 'end'>): Word[] {
  const have = squash(line.words.map((w) => w.text).join(''))
  if (line.words.length && have === squash(line.text)) return line.words
  return interpolateWords(line.text, line.start, Math.max(line.end, line.start + 600))
}

/**
 * When each word fades in. Starts follow the word timing but are made monotone, finite, and never
 * later than the last moment the banner is likely to still be up, so a late or missing timestamp
 * cannot leave a word hidden. `sooner` pulls the last word in for fast lines.
 */
export function revealTimes(words: Word[], line: Pick<Line, 'start' | 'end'>): number[] {
  const span = Math.max(300, line.end - line.start)
  const latest = line.start + Math.min(span * 0.8, 6000)
  let prev = line.start
  return words.map((w) => {
    const s = Number.isFinite(w.start) ? w.start : prev
    prev = Math.max(prev, Math.min(s - 30, latest))
    return prev
  })
}
