import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SearchError, clearSearchCache, parseDuration, parseSong, searchSongs, splitFeat } from './ytsearch'

describe('title parsing', () => {
  it('strips noise and splits Artist - Title', () => {
    expect(parseSong('The Weeknd - Blinding Lights (Official Video)', 'TheWeekndVEVO')).toEqual({ artist: 'The Weeknd', title: 'Blinding Lights' })
    expect(parseSong('Adele - Hello [Lyrics]', 'Adele')).toEqual({ artist: 'Adele', title: 'Hello' })
  })
  it('moves ft. into the artist', () => {
    expect(parseSong('Drake - Popstar (ft. DJ Khaled) (Official Music Video)', 'Drake')).toEqual({ artist: 'Drake, DJ Khaled', title: 'Popstar' })
    expect(splitFeat('Song ft. Someone')).toEqual({ title: 'Song', feat: 'Someone' })
  })
  it('decodes entities and falls back to the channel', () => {
    expect(parseSong('Tom &amp; Jerry', 'Some Artist - Topic')).toEqual({ artist: 'Some Artist', title: 'Tom & Jerry' })
    expect(parseSong('A &amp;lt; B', 'Some Artist - Topic').title).toBe('A &lt; B')
  })
  it('parses ISO durations', () => {
    expect(parseDuration('PT3M45S')).toBe(225000)
    expect(parseDuration('PT1H2M')).toBe(3720000)
    expect(parseDuration('P0D')).toBe(0)
  })
})

const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b }) as Response
const search = { items: [{ id: { videoId: 'abc12345678' }, snippet: { title: 'A - B (Official Audio)', channelTitle: 'A', thumbnails: { medium: { url: 'https://i.ytimg.com/x.jpg' } } } }, { id: {}, snippet: { title: 'channel', channelTitle: 'x' } }] }
const vids = { items: [{ id: 'abc12345678', contentDetails: { duration: 'PT2M5S' } }] }

describe('searchSongs', () => {
  beforeEach(() => clearSearchCache())
  it('queries search then videos, maps and caches', async () => {
    const f = vi.fn().mockResolvedValueOnce(ok(search)).mockResolvedValueOnce(ok(vids))
    const r = await searchSongs('KEY', ' a   b ', f as unknown as typeof fetch)
    expect(r).toEqual([{ videoId: 'abc12345678', title: 'B', artist: 'A', rawTitle: 'A - B (Official Audio)', channel: 'A', thumb: 'https://i.ytimg.com/x.jpg', durationMs: 125000 }])
    expect(f.mock.calls[0][0]).toContain('videoCategoryId=10')
    expect(f.mock.calls[0][0]).toContain('q=a%20b')
    await searchSongs('KEY', 'A B', f as unknown as typeof fetch)
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('needs a key and 3 chars without calling the API', async () => {
    const f = vi.fn()
    await expect(searchSongs('', 'abc', f as unknown as typeof fetch)).rejects.toMatchObject({ kind: 'no-key' })
    expect(await searchSongs('K', 'ab', f as unknown as typeof fetch)).toEqual([])
    expect(f).not.toHaveBeenCalled()
  })
  it('maps quota, bad key and network failures', async () => {
    const err = (status: number, reason: string) => ({ ok: false, status, json: async () => ({ error: { errors: [{ reason }] } }) }) as Response
    await expect(searchSongs('K', 'abc', (async () => err(403, 'quotaExceeded')) as unknown as typeof fetch)).rejects.toMatchObject({ kind: 'quota' })
    await expect(searchSongs('K', 'abd', (async () => err(400, 'keyInvalid')) as unknown as typeof fetch)).rejects.toMatchObject({ kind: 'bad-key' })
    const e = await searchSongs('K', 'abe', (async () => { throw new TypeError('x') }) as unknown as typeof fetch).catch((x) => x)
    expect(e).toBeInstanceOf(SearchError)
    expect(e.kind).toBe('network')
  })
})
