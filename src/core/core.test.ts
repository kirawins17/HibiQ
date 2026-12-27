import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildLines, interpolateWords, lineAt, lyricsFromLrc, lyricsFromPlain, parseLrc } from './lyrics/lrc'
import { Clock } from './clock'
import { cleanTitle, findRecord, lyricsFromRecord, type LrclibRecord } from './lyrics/lrclib'
import { contrast, paletteFromPixels, parseHex, type RGB } from './palette'
import { parsePreset, sanitize } from '@/state/settings'
import type { Track } from './lyrics/types'

describe('LRC parsing', () => {
  it('parses standard, repeated stamps, offsets and gaps', () => {
    const src = `[ar:X]\n[offset:+500]\n[00:01.00]one two\n[00:05.50][00:20.00]chorus line\n[00:09.00]\n[00:12.345]three`
    const l = lyricsFromLrc(src, 'local', 30000)
    expect(l.timing).toBe('line')
    expect(l.lines.map((x) => x.text)).toEqual(['one two', 'chorus line', 'three', 'chorus line'])
    expect(l.lines[0].start).toBe(500) // offset +500 shifts earlier
    expect(l.lines[1].end).toBe(7740) // capped by length before the blank gap line at 8.5 s
    expect(l.lines[2].start).toBe(11845)
  })

  it('parses enhanced word tags', () => {
    const src = '[00:10.00]<00:10.00>Hello <00:10.50>bright <00:11.20>world<00:12.00>\n[00:13.00]next'
    const l = lyricsFromLrc(src, 'local')
    expect(l.timing).toBe('word')
    expect(l.lines[0].words.map((w) => [w.text, w.start, w.end])).toEqual([
      ['Hello', 10000, 10500],
      ['bright', 10500, 11200],
      ['world', 11200, 12000],
    ])
  })

  it('interpolates words monotonically inside the line, weighted by length', () => {
    const ws = interpolateWords('a tremendous b', 1000, 4000)
    expect(ws[0].start).toBe(1000)
    for (let i = 1; i < ws.length; i++) expect(ws[i].start).toBeGreaterThanOrEqual(ws[i - 1].end - 1)
    expect(ws.at(-1)!.end).toBeLessThanOrEqual(4000)
    expect(ws[1].end - ws[1].start).toBeGreaterThan(ws[0].end - ws[0].start)
  })

  it('caps a line before a long instrumental gap', () => {
    const lines = buildLines([{ start: 0, text: 'short' }, { start: 60000, text: 'after solo' }])
    expect(lines[0].end).toBeLessThan(5000)
  })

  it('estimates timing from plain lyrics across the song', () => {
    const l = lyricsFromPlain('first\nsecond line\n\nthird', 200000, 'lrclib')
    expect(l.timing).toBe('estimated')
    expect(l.lines).toHaveLength(3)
    expect(l.lines[0].start).toBeGreaterThan(5000)
    expect(l.lines.at(-1)!.start).toBeLessThan(200000)
  })

  it('finds the active line by binary search', () => {
    const l = lyricsFromLrc('[00:01.00]a\n[00:02.00]b\n[00:03.00]c', 'local').lines
    expect(lineAt(l, 0)).toBe(-1)
    expect(lineAt(l, 2500)).toBe(1)
    expect(lineAt(l, 99999)).toBe(2)
  })

  it('times Japanese per character and folds same-time translation lines', () => {
    const l = lyricsFromLrc(['[00:01.00]朝のパン、まだ熱い', '[00:01.00] The bread is still warm', '[00:05.00]next'].join('\n'), 'lrclib').lines
    expect(l).toHaveLength(2)
    expect(l[0].translation).toBe('The bread is still warm')
    expect(l[0].words.map((w) => w.text).join('')).toBe('朝のパン、まだ熱い')
    expect(l[0].words.length).toBe(8) // punctuation rides with the character before it
    expect(l[0].words.slice(0, -1).every((w) => w.sp === false)).toBe(true)
    expect(l[0].end).toBeGreaterThan(3000) // not cut to zero by the duplicate stamp
  })

  it('marks parenthetical lines as backing vocals', () => {
    expect(parseLrc('[00:01.00](ooh)').raw[0].text).toBe('(ooh)')
    expect(lyricsFromLrc('[00:01.00](ooh)', 'local').lines[0].kind).toBe('backing')
  })
})

describe('Clock sync', () => {
  it('keeps drift under 150 ms with 1 s polls, jittery latency and a slightly fast local clock', () => {
    let now = 0
    const c = new Clock(() => now)
    const truth = (t: number) => t * 1.002 // device clock 0.2 % faster than ours
    let rng = 7
    const rand = () => ((rng = (rng * 16807) % 2147483647) / 2147483647)
    let worst = 0
    for (let t = 0; t <= 300_000; t += 16) {
      now = t
      if (t % 1000 < 16) {
        const rtt = 40 + rand() * 260 // 40-300 ms round trips
        const serverAt = t - rtt * (0.3 + rand() * 0.4) // server measured somewhere in the trip
        c.sync(truth(serverAt) + rtt / 2, true, t) // what the poller does: progress + rtt/2
      }
      if (t > 2000) worst = Math.max(worst, Math.abs(c.position(t) - truth(t)))
    }
    expect(worst).toBeLessThan(150)
  })

  it('snaps on seek and on pause, slews small corrections', () => {
    let now = 0
    const c = new Clock(() => now)
    c.sync(0, true, 0, true)
    now = 1000
    c.sync(1080, true, 1000) // 80 ms disagreement: slewed
    expect(c.position(1000)).toBeCloseTo(1000, 0)
    expect(c.position(1000 + 400)).toBeCloseTo(1480, 0)
    c.sync(60_000, true, 1400) // seek: snapped
    expect(c.position(1400)).toBe(60_000)
    c.sync(60_500, false, 1900) // pause: frozen
    now = 5000
    expect(c.position()).toBe(60_500)
  })

  it('applies the user offset (positive = lyrics later)', () => {
    const c = new Clock(() => 0)
    c.sync(10_000, false, 0, true)
    c.offset = 250
    expect(c.now()).toBe(9_750)
  })
})

describe('LRCLIB matching', () => {
  afterEach(() => vi.unstubAllGlobals())
  const track: Track = { id: 't', title: 'Song (feat. Guest) - Remastered 2011', artist: 'Band, Guest', album: 'Album', durationMs: 200_000 }
  const rec = (o: Partial<LrclibRecord>): LrclibRecord => ({ id: 1, trackName: 'Song', artistName: 'Band', albumName: 'Album', duration: 200, instrumental: false, plainLyrics: 'a\nb', syncedLyrics: '[00:01.00]a\n[00:02.00]b', ...o })

  it('cleans Spotify title suffixes', () => {
    expect(cleanTitle('Song (feat. Guest) - Remastered 2011')).toBe('Song')
    expect(cleanTitle('Yesterday - Remastered 2009')).toBe('Yesterday')
    expect(cleanTitle('Hello - Live')).toBe('Hello')
    expect(cleanTitle('Plain Title')).toBe('Plain Title')
  })

  it('falls back to search and prefers synced lyrics with the closest duration', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(url)
      if (url.includes('/get?')) return new Response('', { status: 404 })
      return new Response(JSON.stringify([rec({ id: 2, duration: 260 }), rec({ id: 3, syncedLyrics: null }), rec({ id: 4, duration: 201 })]))
    }))
    const r = await findRecord(track)
    expect(r?.id).toBe(4)
    expect(urls[1]).toContain('track_name=Song')
    expect(urls[1]).toContain('artist_name=Band')
  })

  it('turns records into the right lyric states', () => {
    expect(lyricsFromRecord(rec({}), track).status).toBe('ready')
    const plain = lyricsFromRecord(rec({ syncedLyrics: null }), track)
    expect(plain.status === 'ready' && plain.lyrics.timing).toBe('estimated')
    expect(lyricsFromRecord(rec({ syncedLyrics: null, plainLyrics: null, instrumental: true }), track).status).toBe('instrumental')
    expect(lyricsFromRecord(rec({ syncedLyrics: null, plainLyrics: '' }), track).status).toBe('none')
  })
})

describe('Palette readability', () => {
  const fill = (c: RGB, n = 400) => Array.from({ length: n }, () => c)
  it.each([
    ['white cover', [...fill([250, 250, 250], 300), ...fill([255, 230, 0], 100)]],
    ['yellow cover', fill([255, 220, 40])],
    ['pastel cover', [...fill([255, 200, 220]), ...fill([200, 230, 255])]],
    ['dark cover', [...fill([10, 10, 12]), ...fill([180, 20, 60], 100)]],
  ] as [string, RGB[]][])('%s keeps lyric text readable', (_n, px) => {
    const p = paletteFromPixels(px)
    const text = parseHex(p.text)
    expect(contrast(text, parseHex(p.base))).toBeGreaterThanOrEqual(7)
    for (const c of p.colors) expect(contrast(text, parseHex(c))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('Desktop bridge position', () => {
  it('extrapolates from the last reported position while playing, holds while paused', async () => {
    const { desktopPosition } = await import('./session')
    const m = { ok: true, app: true, positionMs: 30_000, durationMs: 200_000, updatedAt: 1_000_000, playing: true }
    expect(desktopPosition(m, 1_004_500)).toBe(34_500)
    expect(desktopPosition({ ...m, playing: false }, 1_004_500)).toBe(30_000)
    expect(desktopPosition(m, 9_000_000)).toBe(200_000) // clamped to duration
    expect(desktopPosition({ ...m, updatedAt: 0 }, 1_004_500)).toBeNull() // no timeline from the app
    expect(desktopPosition({ ...m, durationMs: 0 }, 1_004_500)).toBeNull()
  })
})

describe('Sped-up / slowed edits', () => {
  it('recognises edit titles and recovers the original title', async () => {
    const { editBaseTitle } = await import('./lyrics/lrclib')
    expect(editBaseTitle('Die For You - Sped Up')).toBe('Die For You')
    expect(editBaseTitle('Another Love (slowed + reverb)')).toBe('Another Love')
    expect(editBaseTitle('lovely - slowed & reverbed')).toBe('lovely')
    expect(editBaseTitle('Sweater Weather (Nightcore Version)')).toBe('Sweater Weather')
    expect(editBaseTitle('Speed of Sound')).toBeNull()
    expect(editBaseTitle('Slow Dancing in the Dark')).toBeNull()
  })
  it('stretches every timestamp by the length ratio', async () => {
    const { scaleLyrics } = await import('./lyrics/lrclib')
    const l = lyricsFromLrc('[00:10.00]one two\n[00:20.00]three', 'lrclib', 30000)
    const s = scaleLyrics(l, 0.8) // sped up 1.25x
    expect(s.lines[0].start).toBe(8000)
    expect(s.lines[1].start).toBe(16000)
    expect(s.lines[0].words[1].start).toBe(Math.round(l.lines[0].words[1].start * 0.8))
    expect(s.speed).toBeCloseTo(1.25)
  })
})

describe('Glow looks', () => {
  it('every look and harmony keeps lyric text >= 4.5:1 against all ambient colours', async () => {
    const { stylize, HIBIQ_LOOKS, HARMONIES } = await import('./palette')
    const albums = [
      paletteFromPixels(Array.from({ length: 400 }, () => [255, 220, 40] as RGB)),
      paletteFromPixels(Array.from({ length: 400 }, () => [20, 30, 160] as RGB)),
      paletteFromPixels(Array.from({ length: 400 }, () => [250, 250, 250] as RGB)),
    ]
    for (const album of albums)
      for (const look of [...Object.keys(HIBIQ_LOOKS), 'custom'] as (keyof typeof HIBIQ_LOOKS | 'custom')[])
        for (const h of HARMONIES) {
          const p = stylize(album, look, h, { a: '#ffff00', b: '#ffffff' })
          for (const c of p.colors) expect(contrast(parseHex(p.text), parseHex(c))).toBeGreaterThanOrEqual(4.5)
        }
  })
})

describe('Credits', () => {
  it('splits, merges and formats credits without duplicates or broken act names', async () => {
    const { splitArtists, titleFeatures, mergeArtists, formatArtists } = await import('./meta')
    expect(splitArtists('Kanye West, Dwele')).toEqual(['Kanye West', 'Dwele'])
    expect(splitArtists('Travis Scott feat. Drake & 21 Savage')).toEqual(['Travis Scott', 'Drake', '21 Savage'])
    expect(splitArtists('Tyler, The Creator & Kali Uchis')).toEqual(['Tyler, The Creator', 'Kali Uchis'])
    expect(splitArtists('Simon & Garfunkel')).toEqual(['Simon & Garfunkel'])
    expect(splitArtists('Of Monsters and Men')).toEqual(['Of Monsters and Men'])
    expect(splitArtists('米津玄師')).toEqual(['米津玄師'])
    // Spanish " y " credits, and the stray "y" a list can leave behind
    expect(splitArtists('The Weeknd y Ariana Grande')).toEqual(['The Weeknd', 'Ariana Grande'])
    expect(splitArtists('The Weeknd, y Ariana Grande')).toEqual(['The Weeknd', 'Ariana Grande'])
    expect(formatArtists(splitArtists('The Weeknd, y & Ariana Grande'))).toBe('The Weeknd & Ariana Grande')
    expect(formatArtists(mergeArtists(['The Weeknd', 'y'], ['Ariana Grande']))).toBe('The Weeknd & Ariana Grande')
    expect(splitArtists('Yandel y Feid')).toEqual(['Yandel', 'Feid'])
    expect(titleFeatures('SICKO MODE (feat. Drake)')).toEqual(['Drake'])
    const merged = mergeArtists(['Travis Scott'], ['travis scott', 'Drake'], ['DRAKE', 'Swae Lee'])
    expect(merged).toEqual(['Travis Scott', 'Drake', 'Swae Lee'])
    expect(formatArtists(merged)).toBe('Travis Scott, Drake & Swae Lee')
    expect(formatArtists(['Adele'])).toBe('Adele')
  })
})

describe('Presets', () => {
  it('sanitises imported settings', () => {
    const s = sanitize({ size: 1.4, font: 'evil', glow: '1', border: { thickness: 5, colorA: 3 }, extra: 1 })
    expect(s).toEqual({ size: 1.4, border: { thickness: 5 } })
  })
  it('rejects foreign JSON', () => {
    expect(() => parsePreset('{"app":"x"}')).toThrow()
    expect(parsePreset('{"app":"glow-lyrics","v":1,"style":"neon","settings":{"glow":0.3}}').settings).toEqual({ glow: 0.3 })
  })
})
