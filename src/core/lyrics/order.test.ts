import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, unknown>()
vi.mock('idb-keyval', () => ({
  get: async (k: string) => store.get(k),
  set: async (k: string, v: unknown) => void store.set(k, v),
  delMany: async (ks: string[]) => ks.forEach((k) => store.delete(k)),
  entries: async () => [...store.entries()],
}))

import { DEFAULT_LYRIC_ORDER, moveSource, normalizeOrder } from './order'
import { loadLyrics, type LrclibRecord } from './lrclib'
import type { Track } from './types'

const track: Track = { id: 'x1', title: 'Glass Song', artist: 'Wrong Name', album: '', durationMs: 200_000 }
const rec = (id: number, artistName: string, line: string): LrclibRecord => ({ id, trackName: 'Glass Song', artistName, albumName: '', duration: 200, instrumental: false, plainLyrics: line, syncedLyrics: `[00:05.00]${line}` })
let calls: string[] = []
beforeEach(() => {
  store.clear()
  calls = []
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    calls.push(u)
    // title + artist search finds one upload, title-only search another
    if (u.includes('artist_name=')) return new Response(JSON.stringify([rec(1, 'Wrong Name', 'from match')]))
    if (u.includes('track_name=')) return new Response(JSON.stringify([rec(2, 'Real Act', 'from title')]))
    return new Response('[]')
  }))
})

describe('lyric source order', () => {
  it('normalizes any input to a full order', () => {
    expect(normalizeOrder(undefined)).toEqual([...DEFAULT_LYRIC_ORDER])
    expect(normalizeOrder(['title', 'title', 'nope', 5])).toEqual(['title', 'match', 'edit'])
  })

  it('moves sources up and down within bounds', () => {
    expect(moveSource(['match', 'edit', 'title'], 'title', -1)).toEqual(['match', 'title', 'edit'])
    expect(moveSource(['match', 'edit', 'title'], 'match', -1)).toEqual(['match', 'edit', 'title'])
    expect(moveSource(['match', 'edit', 'title'], 'title', 1)).toEqual(['match', 'edit', 'title'])
  })

  it('the lookup tries sources in the chosen order', async () => {
    const a = await loadLyrics(track, undefined, ['match', 'edit', 'title'])
    expect(a.status === 'ready' && a.lyrics.lines[0].text).toBe('from match')
    store.clear()
    calls = []
    const b = await loadLyrics(track, undefined, ['title', 'match', 'edit'])
    expect(b.status === 'ready' && b.lyrics.lines[0].text).toBe('from title')
    expect(calls.some((u) => u.includes('artist_name='))).toBe(false) // stopped at the first source that answered
  })

  it('a saved answer is reused whatever the order (cache keys do not change)', async () => {
    await loadLyrics(track, undefined, ['match', 'edit', 'title'])
    calls = []
    const again = await loadLyrics(track, undefined, ['title', 'edit', 'match'])
    expect(again.status === 'ready' && again.lyrics.lines[0].text).toBe('from match')
    expect(calls).toEqual([])
  })
})
