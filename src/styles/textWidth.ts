/** Text measuring that holds for every script, for layouts worked out before anything is drawn. */

/** rough width in em: full-width scripts take a whole em per character, marks nothing much, the rest a bit over half */
export const emWidth = (text: string) => {
  let w = 0
  for (const ch of text) w += /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60]/.test(ch) ? 1.02 : /\p{M}/u.test(ch) ? 0.12 : 0.58
  return w
}

/** Korean, Chinese and Japanese: every letter fills its square, so rows need a full line each */
export const fullScript = (text: string) => /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60]/.test(text)

/** Scripts that stack marks above and below the letters (Arabic, the Indic family, Thai, Khmer): they need taller lines */
export const tallScript = (text: string) => /[\u0600-\u0fff\u1780-\u17ff]/.test(text)

/** Arabic and Hebrew: the first word stands on the right. Decided by the first letter, as dir="auto" does. */
export const isRtl = (text: string) => /^[^\p{L}]*[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u.test(text)

const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
/** the letters a reader sees: a Hindi syllable or an accented letter is one piece, never split into its marks */
export const graphemes = (text: string): string[] => (seg ? Array.from(seg.segment(text), (s) => s.segment) : Array.from(text))

/** Pieces a word can be taken apart into for per-letter effects. Scripts whose letters join up stay whole. */
export const letterPieces = (word: string): string[] => (/[\u0590-\u0fff\u1780-\u17ff]/.test(word) ? [word] : graphemes(word))
