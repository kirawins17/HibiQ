import { describe, expect, it } from 'vitest'
import { clockMs, countOf, mergeYtm, parseYtm } from './ytmsearch'
import allJson from './__fixtures__/ytm-search.json'
import songsJson from './__fixtures__/ytm-songs.json'

describe('keyless YouTube Music search', () => {
  const songs = parseYtm(songsJson)
  const all = parseYtm(allJson)
  it('reads the Songs search with lengths', () => {
    expect(songs.length).toBeGreaterThan(10)
    expect(songs[0]).toMatchObject({ videoId: 'phLb_SoPBlA', title: 'Not Like Us', artist: 'Kendrick Lamar', durationMs: 275_000 })
    expect(songs[0].views).toBeGreaterThan(1e9)
    for (const it of songs) expect(it.durationMs).toBeGreaterThan(0)
  })
  it('reads the general search: top card, songs and videos, no artists', () => {
    expect(all[0]).toMatchObject({ videoId: 'H58vbez_m4E', durationMs: 355_000 })
    expect(all.some((i) => i.videoId === 'Gi5D4UVM5TQ' && /not like us/i.test(i.title))).toBe(true)
    for (const it of all) {
      expect(it.videoId).toMatch(/^[\w-]{11}$/)
      expect(it.thumb).toMatch(/^https:\/\//)
    }
    expect(all.find((i) => i.title === 'Kendrick Lamar' && !i.durationMs && i.channel.startsWith('Artist'))).toBeUndefined()
  })
  it('merges: each video once, album songs first, videos after', () => {
    const m = mergeYtm(songs, all)
    expect(new Set(m.map((i) => i.videoId)).size).toBe(m.length)
    expect(m[0].videoId).toBe('phLb_SoPBlA')
    expect(m.findIndex((i) => i.videoId === 'H58vbez_m4E')).toBeGreaterThanOrEqual(songs.length)
    expect(m.find((i) => i.videoId === 'phLb_SoPBlA')?.durationMs).toBe(275_000)
  })
  it('reads lengths and counts', () => {
    expect(clockMs('4:34')).toBe(274_000)
    expect(clockMs('1:02:03')).toBe(3_723_000)
    expect(clockMs('Song')).toBe(0)
    expect(countOf('1.2B plays')).toBe(1_200_000_000)
    expect(countOf('880K views')).toBe(880_000)
    expect(countOf('Kendrick Lamar')).toBeUndefined()
  })
  it('an empty or odd answer gives no songs', () => {
    expect(parseYtm(null)).toEqual([])
    expect(parseYtm({ contents: {} })).toEqual([])
  })
})
