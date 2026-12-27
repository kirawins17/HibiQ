import { describe, expect, it } from 'vitest'
import { lyricsFromLrc } from '@/core/lyrics/lrc'
import { bannerWords, revealTimes } from './notifyReveal'

const lines = (s: string) => lyricsFromLrc(s, 'lrclib').lines

describe('notify reveal', () => {
  it('every word of a line-synced line is drawn and revealed before the line ends', () => {
    for (const text of ['one two three four five six seven eight nine ten eleven twelve', 'तेरी मेरी कहानी दिल से दिल तक', '夜明けに君の傘が揺れている', 'hi']) {
      const [l] = lines(`[00:01.00]${text}\n[00:05.00]end`)
      const w = bannerWords(l)
      expect(w.map((x) => x.text).join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''))
      const at = revealTimes(w, l)
      expect(at.length).toBe(w.length)
      expect(Math.max(...at)).toBeLessThan(l.end)
      expect(at.every((t, i) => i === 0 || t >= at[i - 1])).toBe(true)
    }
  })
  it('a late word tag cannot hide the tail of a line', () => {
    const [l] = lines('[00:06.00]<00:06.00>Late <00:20.00>tag <00:21.00>beyond\n[00:10.00]next')
    const at = revealTimes(bannerWords(l), l)
    expect(Math.max(...at)).toBeLessThan(l.end)
  })
  it('partial word tags still draw the whole line', () => {
    const l = { index: 0, start: 0, end: 4000, text: 'a b c d', kind: 'main' as const, words: [{ text: 'a', start: 0, end: 500 }, { text: 'b', start: 500, end: 900 }] }
    expect(bannerWords(l).map((w) => w.text)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('non-finite starts do not hide words', () => {
    const at = revealTimes([{ text: 'a', start: NaN, end: 0 }, { text: 'b', start: 100, end: 200 }], { start: 0, end: 2000 })
    expect(at.every(Number.isFinite)).toBe(true)
  })
})
