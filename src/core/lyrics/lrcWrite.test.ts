import { describe, expect, it } from 'vitest'
import { lyricsFromLrc } from './lrc'
import { lrcFileName, lrcStamp, toLrc } from './lrcWrite'

const track = { title: 'Song [Live]', artist: 'Band', album: 'Record', durationMs: 215_400 }

describe('LRC writer', () => {
  it('formats stamps in hundredths', () => {
    expect(lrcStamp(0)).toBe('00:00.00')
    expect(lrcStamp(61_234)).toBe('01:01.23')
    expect(lrcStamp(-500)).toBe('00:00.00')
    expect(lrcStamp(600_005)).toBe('10:00.01')
  })

  it('writes standard tags and applies the saved offset', () => {
    const l = lyricsFromLrc('[00:10.00]first line\n[00:14.50]second line', 'lrclib', 215_400)
    const out = toLrc(l, track, 300)
    expect(out.split('\n').slice(0, 5)).toEqual(['[ti:Song (Live)]', '[ar:Band]', '[al:Record]', '[length:03:35]', '[re:HibiQ]'])
    expect(out).toContain('[00:10.30]first line')
    expect(out).toContain('[00:14.80]second line')
  })

  it('round-trips through the parser, translations and word timing included', () => {
    const src = '[00:01.00]<00:01.00>hello <00:01.50>world\n[00:01.00]bonjour monde\n[00:20.00]<00:20.00>again <00:20.40>now'
    const l = lyricsFromLrc(src, 'lrclib', 30_000)
    const back = lyricsFromLrc(toLrc(l, track), 'local', 30_000)
    expect(back.timing).toBe('word')
    expect(back.lines.map((x) => [x.start, x.text, x.translation])).toEqual(l.lines.map((x) => [x.start, x.text, x.translation]))
    expect(back.lines[0].words.map((w) => w.start)).toEqual([1000, 1500])
  })

  it('makes safe file names', () => {
    expect(lrcFileName({ title: 'What/Is: This?', artist: 'AC/DC' })).toBe('AC DC - What Is This.lrc')
    expect(lrcFileName({ title: '', artist: '' })).toBe('lyrics.lrc')
  })
})
