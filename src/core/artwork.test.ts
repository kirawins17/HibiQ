import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isBlankPixels, resolveArtwork, seedPalette, type Deps } from './artwork'
import { clearMetaCache, enrichTrack } from './meta'
import { contrast, parseHex } from './palette'
import type { Track } from './lyrics/types'

const rgba = (n: number, f: (i: number) => [number, number, number, number]) => {
  const d = new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n; i++) d.set(f(i), i * 4)
  return d
}

describe('blank art detection', () => {
  it('flags black, white, flat and transparent pictures', () => {
    expect(isBlankPixels(rgba(100, () => [0, 0, 0, 255]))).toBe(true)
    expect(isBlankPixels(rgba(100, () => [6, 5, 7, 255]))).toBe(true)
    expect(isBlankPixels(rgba(100, () => [255, 255, 255, 255]))).toBe(true)
    expect(isBlankPixels(rgba(100, () => [90, 120, 40, 255]))).toBe(true) // one flat colour
    expect(isBlankPixels(rgba(100, () => [200, 10, 10, 0]))).toBe(true)
  })
  it('keeps real covers, including very dark ones with detail', () => {
    expect(isBlankPixels(rgba(100, (i) => [i * 2, 40, 200 - i, 255]))).toBe(false)
    expect(isBlankPixels(rgba(100, (i) => (i % 10 === 0 ? [90, 90, 100, 255] : [4, 4, 5, 255])))).toBe(false)
  })
})

describe('generated palette', () => {
  it('is stable per song, differs between songs, and keeps text readable', () => {
    expect(seedPalette('a|b')).toEqual(seedPalette('a|b'))
    expect(seedPalette('a|b').vivid).not.toBe(seedPalette('zebra|crossing').vivid)
    const p = seedPalette('kanye west|stronger')
    expect(contrast(parseHex(p.text), parseHex(p.base))).toBeGreaterThan(7)
  })
})

const T = (o: Partial<Track> = {}): Track => ({ id: 'desktop:x', title: 'Stronger', artist: 'Kanye West', album: 'Graduation', durationMs: 311000, ...o }) as Track
const PAL = seedPalette('real')
const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg'
const json = (b: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => b, url: '' }) as Response
const hit = { artistName: 'Kanye West', trackName: 'Stronger', collectionName: 'Graduation', trackTimeMillis: 311000, artworkUrl100: ART }

let calls: string[]
const mockFetch = (route: (u: string, init?: RequestInit) => Response | Promise<Response>) =>
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => (calls.push(u), route(u, init))))
const deps = (blank: Set<string> = new Set()): Deps => ({
  probe: async (u) => ({ ok: !blank.has(u) && u !== 'bad', width: u.includes('big') ? 640 : 300 }),
  palette: async () => PAL,
  enrich: enrichTrack,
})

beforeEach(() => {
  calls = []
  clearMetaCache()
})
afterEach(() => vi.unstubAllGlobals())

describe('resolveArtwork', () => {
  it('uses a looked-up cover when the player has none, upscaled to 600 px', async () => {
    mockFetch((u) => (u.includes('itunes') ? json({ results: [hit] }) : json({ recordings: [] })))
    const seen: string[] = []
    const a = await resolveArtwork(T(), undefined, (x) => seen.push(x.source), deps())
    expect(a.source).toBe('itunes')
    expect(a.url).toBe(ART.replace('100x100', '600x600'))
    expect(a.palette).toBe(PAL)
    expect(seen).toEqual(['generated', 'itunes']) // something to show at once, then the real cover
  })
  it('treats a blank player picture as missing', async () => {
    mockFetch((u) => (u.includes('itunes') ? json({ results: [hit] }) : json({ recordings: [] })))
    const a = await resolveArtwork(T({ artUrl: 'data:image/png;base64,black' }), undefined, undefined, deps(new Set(['data:image/png;base64,black'])))
    expect(a.source).toBe('itunes')
  })
  it('keeps a large player picture and still fills in credits', async () => {
    mockFetch((u) => (u.includes('itunes') ? json({ results: [hit] }) : json({ recordings: [] })))
    const a = await resolveArtwork(T({ artUrl: 'https://x/big.jpg' }), undefined, undefined, deps())
    expect(a.source).toBe('player')
    expect(a.meta?.artists).toContain('Kanye West')
  })
  it('falls back to MusicBrainz + Cover Art Archive when iTunes has no match', async () => {
    mockFetch((u, init) => {
      if (u.includes('itunes')) return json({ results: [] })
      if (u.includes('musicbrainz')) return json({ recordings: [{ score: 100, 'artist-credit': [{ name: 'Kanye West' }], releases: [{ id: 'r1', 'release-group': { id: 'g1' } }] }] })
      if (u.includes('coverartarchive') && init?.method === 'HEAD') return { ok: true, url: 'https://archive.org/g1.jpg' } as Response
      return json({}, false)
    })
    const a = await resolveArtwork(T(), undefined, undefined, deps())
    expect(a.source).toBe('musicbrainz')
    expect(a.url).toBe('https://archive.org/g1.jpg')
  })
  it('ends on a generated cover and palette when nothing is found, and remembers the miss', async () => {
    mockFetch((u) => (u.includes('itunes') ? json({ results: [] }) : json({ recordings: [] })))
    const a = await resolveArtwork(T(), undefined, undefined, deps())
    expect(a.source).toBe('generated')
    expect(a.url).toMatch(/^data:image\/svg\+xml/)
    expect(a.palette.vivid).toMatch(/^#/)
    const n = calls.length
    await resolveArtwork(T(), undefined, undefined, deps())
    expect(calls.length).toBe(n) // cached miss: no new requests
  })
  it('retries a miss after it expires', async () => {
    mockFetch(() => json({ results: [], recordings: [] }))
    await resolveArtwork(T(), undefined, undefined, deps())
    const n = calls.length
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 25 * 3600_000)
    await resolveArtwork(T(), undefined, undefined, deps())
    vi.useRealTimers()
    expect(calls.length).toBeGreaterThan(n)
  })
  it('does not cache a network failure as a miss', async () => {
    mockFetch(() => Promise.reject(new TypeError('offline')))
    const a = await resolveArtwork(T(), undefined, undefined, deps())
    expect(a.source).toBe('generated')
    const n = calls.length
    mockFetch((u) => (u.includes('itunes') ? json({ results: [hit] }) : json({ recordings: [] })))
    expect((await resolveArtwork(T(), undefined, undefined, deps())).source).toBe('itunes')
    expect(calls.length).toBeGreaterThanOrEqual(n)
  })
  it('caches a hit across calls', async () => {
    mockFetch((u) => (u.includes('itunes') ? json({ results: [hit] }) : json({ recordings: [] })))
    await resolveArtwork(T(), undefined, undefined, deps())
    const n = calls.length
    expect((await resolveArtwork(T({ id: 'other' }), undefined, undefined, deps())).source).toBe('itunes')
    expect(calls.length).toBe(n)
  })
  it('aborts when the track changes', async () => {
    const ac = new AbortController()
    mockFetch(async (_u, init) => {
      ac.abort()
      if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError')
      return json({ results: [hit] })
    })
    await expect(resolveArtwork(T(), ac.signal, undefined, deps())).rejects.toMatchObject({ name: 'AbortError' })
  })
  it('never looks up the demo track', async () => {
    mockFetch(() => json({}))
    const a = await resolveArtwork(T({ id: 'demo:1' }), undefined, undefined, deps())
    expect(calls.length).toBe(0)
    expect(a.source).toBe('generated')
  })
})
