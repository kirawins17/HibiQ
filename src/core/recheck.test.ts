import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// IndexedDB stand-in so the cache paths really run
const store = new Map<string, unknown>()
vi.mock('idb-keyval', () => ({
  get: async (k: string) => store.get(k),
  set: async (k: string, v: unknown) => void store.set(k, v),
  del: async (k: string) => void store.delete(k),
  delMany: async (ks: string[]) => ks.forEach((k) => store.delete(k)),
  entries: async () => [...store.entries()],
}))

import { forgetLyrics, loadLyrics, type LrclibRecord } from './lyrics/lrclib'
import { clearMetaCache, enrichTrack } from './meta'
import { forgetArtwork } from './artwork'
import { desktopPosition, recheckSong, startExternal, stopSession } from './session'
import { usePlayback } from '@/state/playback'
import { phaseFor } from '@/ui/Recheck'
import type { Track } from './lyrics/types'

const tumHiHo: Track = { id: 'desktop:tum', title: 'Tum Hi Ho', artist: 'Arijit Singh', album: 'Aashiqui 2', durationMs: 262_000 }
const record: LrclibRecord = {
  id: 30373668, trackName: 'Tum Hi Ho', artistName: 'Arijit Singh', albumName: 'Aashiqui 2', duration: 262, instrumental: false,
  plainLyrics: 'Purani cycle chhat par khadi hai', syncedLyrics: '[00:11.20] Purani cycle chhat par khadi hai\n[00:17.60] Chaabi mez ke neeche mili',
}

let lrclibHas = false
let itunesHas = false
let calls: string[] = []
beforeEach(() => {
  store.clear()
  clearMetaCache()
  calls = []
  lrclibHas = false
  itunesHas = false
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    calls.push(u)
    if (u.includes('lrclib.net')) {
      if (u.includes('/get?')) return lrclibHas ? new Response(JSON.stringify(record)) : new Response('', { status: 404 })
      return new Response(JSON.stringify(lrclibHas ? [record] : []))
    }
    if (u.includes('itunes.apple.com'))
      return new Response(JSON.stringify({ results: itunesHas ? [{ artistName: 'Arijit Singh', trackName: 'Tum Hi Ho', collectionName: 'Aashiqui 2', trackTimeMillis: 262_000, artworkUrl100: 'https://x/100x100bb.jpg' }] : [] }))
    if (u.includes('musicbrainz.org')) return new Response(JSON.stringify({ recordings: [] }))
    return new Response('', { status: 404 })
  }))
})
afterEach(() => {
  stopSession()
  vi.unstubAllGlobals()
})

const lrclibCalls = () => calls.filter((u) => u.includes('lrclib.net')).length
const itunesCalls = () => calls.filter((u) => u.includes('itunes.apple.com')).length

describe('re-check bypasses the caches', () => {
  it('a remembered lyric miss is served from cache until forgotten', async () => {
    expect((await loadLyrics(tumHiHo)).status).toBe('none')
    const n = lrclibCalls()
    expect(n).toBeGreaterThan(0)
    lrclibHas = true // LRCLIB now has it, but the miss is remembered for a day
    expect((await loadLyrics(tumHiHo)).status).toBe('none')
    expect(lrclibCalls()).toBe(n)
    await forgetLyrics(tumHiHo)
    expect((await loadLyrics(tumHiHo)).status).toBe('ready')
    expect(lrclibCalls()).toBeGreaterThan(n)
  })

  it('a remembered cover miss is served from cache until forgotten', async () => {
    expect((await enrichTrack(tumHiHo)).artUrl).toBeUndefined()
    const n = itunesCalls()
    itunesHas = true
    expect((await enrichTrack(tumHiHo)).artUrl).toBeUndefined()
    expect(itunesCalls()).toBe(n)
    await forgetArtwork(tumHiHo)
    expect((await enrichTrack(tumHiHo)).artUrl).toBe('https://x/600x600bb.jpg')
    expect(itunesCalls()).toBeGreaterThan(n)
  }, 20_000)

  it('recheckSong looks the playing song up again and applies the lyrics live', async () => {
    startExternal({ track: tumHiHo, position: () => 0, playing: () => true, toggle: () => {}, seek: () => {} })
    await vi.waitFor(() => expect(usePlayback.getState().lyrics.status).toBe('none'), { timeout: 10_000 })
    lrclibHas = true
    const r = await recheckSong()
    expect(r.lyrics).toBe(true)
    expect(r.art).toBe(false) // no cover anywhere: the generated one stays
    const l = usePlayback.getState().lyrics
    expect(l.status === 'ready' && l.lyrics.lines[0].start).toBe(11_200)
  }, 20_000)

  it('re-checking only the lyrics leaves the cover alone, and only the cover leaves the lyrics alone', async () => {
    startExternal({ track: tumHiHo, position: () => 0, playing: () => true, toggle: () => {}, seek: () => {} })
    await vi.waitFor(() => expect(usePlayback.getState().lyrics.status).toBe('none'), { timeout: 10_000 })
    await recheckSong() // lets the first cover lookup finish: one still loading would be run again
    lrclibHas = true
    itunesHas = true
    const it0 = itunesCalls(), lr0 = lrclibCalls()
    const r1 = await recheckSong('lyrics')
    expect(r1.lyrics).toBe(true)
    expect(itunesCalls()).toBe(it0) // no cover lookup
    expect(lrclibCalls()).toBeGreaterThan(lr0)
    const lr1 = lrclibCalls()
    const it1 = itunesCalls()
    const r2 = await recheckSong('art')
    expect(itunesCalls()).toBeGreaterThan(it1) // the cover was looked up again (the picture itself can't load here)
    expect(r2.lyrics).toBe(true) // the lyrics found a moment ago still show
    expect(lrclibCalls()).toBe(lr1) // no lyric lookup
    expect(usePlayback.getState().lyrics.status).toBe('ready')
  }, 30_000)

  it('a half asked for alone is judged alone: a cover on screen does not turn missing lyrics into a tick', () => {
    expect(phaseFor({ art: true, lyrics: false }, 'lyrics')).toBe('fail')
    expect(phaseFor({ art: false, lyrics: true }, 'art')).toBe('fail')
    expect(phaseFor({ art: false, lyrics: true }, 'lyrics')).toBe('ok')
    expect(phaseFor({ art: true, lyrics: false })).toBe('partial')
  })

  it('re-checking one half while the other still loads looks that one up again too', async () => {
    lrclibHas = true
    startExternal({ track: tumHiHo, position: () => 0, playing: () => true, toggle: () => {}, seek: () => {} })
    expect(usePlayback.getState().lyrics.status).toBe('loading')
    await recheckSong('art')
    expect(usePlayback.getState().lyrics.status).toBe('ready') // not left on "loading"
    stopSession()
    clearMetaCache()
    store.clear()
    startExternal({ track: tumHiHo, position: () => 0, playing: () => true, toggle: () => {}, seek: () => {} })
    const n = itunesCalls()
    await recheckSong('lyrics')
    expect(itunesCalls()).toBeGreaterThan(n) // the cancelled cover lookup ran again
  }, 30_000)

  it('a cover check that finds nothing keeps the real cover on screen', async () => {
    startExternal({ track: tumHiHo, position: () => 0, playing: () => true, toggle: () => {}, seek: () => {} })
    await recheckSong()
    const st = usePlayback.getState()
    const before = st.track!.artUrl
    const seen: (string | undefined)[] = []
    const off = usePlayback.subscribe((s) => seen.push(s.track?.artUrl ?? undefined))
    expect((await recheckSong('art')).art).toBe(false)
    off()
    expect(seen.every((u) => u === before)).toBe(true)
  }, 30_000)

  it('a full check asked for during a lyrics check looks the cover up too', async () => {
    startExternal({ track: tumHiHo, position: () => 0, playing: () => true, toggle: () => {}, seek: () => {} })
    await recheckSong()
    const first = recheckSong('lyrics')
    const n = itunesCalls()
    const both = recheckSong('both')
    await first
    await both
    expect(itunesCalls()).toBeGreaterThan(n)
  }, 30_000)

  it('recheckSong does nothing without a real track', async () => {
    expect(await recheckSong()).toEqual({ art: false, lyrics: false, skipped: true })
  })
})

describe('desktop position', () => {
  it('extrapolates at the reported playback rate', () => {
    const m = { positionMs: 30_000, durationMs: 200_000, updatedAt: 1_000_000, playing: true }
    expect(desktopPosition({ ...m, rate: 1.25 }, 1_004_000)).toBe(35_000)
    expect(desktopPosition({ ...m, rate: 0 }, 1_004_000)).toBe(34_000) // nonsense rate: assume 1x
  })
})
