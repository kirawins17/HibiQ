import { afterEach, describe, expect, it, vi } from 'vitest'
import { artistMatch, chooseRecord, cleanTitle, findRecord, lineTimes, pickConsensus, score, timingDistance, titleOnly, type LrclibRecord } from './lrclib'
import { buildLines, DEFAULT_PACE, lyricsFromLrc, songPace } from './lrc'
import { parseVideoTitle } from './videoTitle'
import type { Track } from './types'

/** an LRC from [seconds, text] rows */
const lrc = (rows: [number, string][]) =>
  rows.map(([t, x]) => `[${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}] ${x}`).join('\n')

// Kesariya as most LRCLIB uploads have it (first line 9.46 s), and as one upload has it: synced to
// a shorter cut (starts at 2.92 s and runs fast) but labelled with the album's 268 s length.
const KESARIYA: [number, string][] = [
  [9.46, 'छत पर रखी है एक पुरानी साइकिल'], [15.2, 'पड़ोस की बिल्ली दूध पी गई'], [21.8, 'डाकिया आज फिर देर से आया'], [28.1, 'चाबी मेज़ के नीचे मिली'],
  [35.4, 'खिड़की पर नीली पतंग अटकी है'], [45.31, 'चाय में चीनी थोड़ी कम है'], [52.2, 'बस का टिकट जेब में रह गया'], [58.9, 'रसोई में रेडियो धीमे बजता है'],
  [65.7, 'सीढ़ियों पर छाता सूख रहा है'], [72.3, 'कल बाज़ार से नींबू लाना है'], [79.0, 'माली ने गमले में मिट्टी डाली'], [152.56, 'शाम हुई'],
]
const EARLY: [number, string][] = KESARIYA.map(([t, x]) => [Math.max(0, t * 0.58 - 2.6), x])
const rec = (id: number, rows: [number, string][], o: Partial<LrclibRecord> = {}): LrclibRecord => ({
  id, trackName: 'Kesariya (From "Brahmastra")', artistName: 'Pritam, Arijit Singh, Amitabh Bhattacharya', albumName: 'Kesariya (From "Brahmastra")',
  duration: 268, instrumental: false, plainLyrics: rows.map((r) => r[1]).join('\n'), syncedLyrics: lrc(rows), ...o,
})
const kesariya: Track = { id: 'desktop:k', title: 'Kesariya (From "Brahmastra")', artist: 'Pritam, Arijit Singh & Amitabh Bhattacharya', album: 'Kesariya (From "Brahmastra")', durationMs: 268_000 }
const tumHiHo: Track = { id: 'desktop:t', title: 'Tum Hi Ho', artist: 'Arijit Singh', album: '', durationMs: 262_000 }

describe('Hindi film song titles', () => {
  it('drops (From "Film") in every spelling', () => {
    expect(cleanTitle('Kesariya (From "Brahmastra")')).toBe('Kesariya')
    expect(cleanTitle('Kesariya (From “Brahmastra”)')).toBe('Kesariya')
    expect(cleanTitle('Kesariya (From &quot;Brahmastra&quot;)')).toBe('Kesariya')
    expect(cleanTitle('Tum Hi Ho [From "Aashiqui 2"]')).toBe('Tum Hi Ho')
    expect(cleanTitle('Raataan Lambiyan (From the film Shershaah)')).toBe('Raataan Lambiyan')
    expect(cleanTitle('Tum Hi Ho')).toBe('Tum Hi Ho')
  })

  it('matches any credited act, not only the first', () => {
    expect(artistMatch('Arijit Singh', 'Pritam, Arijit Singh & Amitabh Bhattacharya')).toBe(true)
    expect(artistMatch('Pritam/Arijit Singh/Amitabh Bhattacharya', 'Arijit Singh')).toBe(true)
    expect(artistMatch('Via Vallen', 'Arijit Singh')).toBe(false)
  })

  it('scores an LRCLIB title with the film suffix as the same song', () => {
    expect(score(rec(1, KESARIYA, { trackName: 'Kesariya', artistName: 'Arijit Singh' }), kesariya)).toBe(0)
    // another song, another act, same length: never close enough
    expect(score(rec(2, KESARIYA, { trackName: 'Ghoomar', artistName: 'Shreya Ghoshal' }), kesariya)).toBeGreaterThanOrEqual(45)
  })

  it('parses video titles the way Indian labels write them', () => {
    expect(parseVideoTitle('Full Video: Kesariya | Brahmāstra | Ranbir Kapoor | Alia Bhatt | Pritam | Arijit Singh', 'Sony Music India').title).toBe('Kesariya')
    expect(parseVideoTitle('Kesariya - Brahmāstra | Ranbir Kapoor | Alia Bhatt | Pritam | Arijit Singh | 4K', 'Sony Music India').title).toBe('Kesariya')
    expect(parseVideoTitle('Tum Hi Ho Full Song With Lyrics | Aashiqui 2', 'T-Series').title).toBe('Tum Hi Ho')
    expect(parseVideoTitle('Lyrical: Raataan Lambiyan | Shershaah | Jubin Nautiyal', 'Sony Music India').title).toBe('Raataan Lambiyan')
    // YouTube Music's own clean metadata is left alone
    expect(parseVideoTitle('Kesariya (From "Brahmastra")', 'Pritam, Arijit Singh & Amitabh Bhattacharya')).toEqual({ title: 'Kesariya (From "Brahmastra")', artist: 'Pritam, Arijit Singh & Amitabh Bhattacharya' })
  })
})

describe('duplicate uploads: consensus timing', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('measures timing disagreement between uploads', () => {
    const good = lineTimes(lrc(KESARIYA))
    expect(good[0]).toBe(9460)
    expect(timingDistance(good, lineTimes(lrc(KESARIYA.map(([t, x]) => [t + 0.08, x]))))).toBeLessThan(100)
    expect(timingDistance(good, lineTimes(lrc(EARLY)))).toBeGreaterThan(3000)
  })

  it('skips the upload synced to another cut even when it ranks first', () => {
    const list = [rec(2646759, EARLY), rec(5956011, KESARIYA), rec(3106253, KESARIYA.map(([t, x]) => [t - 0.06, x])), rec(8248205, KESARIYA.map(([t, x]) => [t + 0.02, x]))]
    expect(pickConsensus(list)?.id).toBe(5956011)
    expect(chooseRecord(list, kesariya)?.id).toBe(5956011)
  })

  it('does not trust the exact-signature answer on its own (YouTube Music Kesariya)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      // LRCLIB /get hands back the early upload for the full YouTube Music signature
      if (url.includes('/get?')) return new Response(JSON.stringify(rec(2646759, EARLY)))
      return new Response(JSON.stringify([rec(8248205, KESARIYA), rec(3106253, KESARIYA), rec(2646759, EARLY), rec(23581874, KESARIYA, { duration: 197 })]))
    }))
    const r = await findRecord(kesariya)
    expect(r?.id).toBe(8248205)
    const l = lyricsFromLrc(r!.syncedLyrics!, 'lrclib', kesariya.durationMs)
    expect(l.lines[0].start).toBe(9460)
  })

  it('never picks an upload with broken timestamps (Tum Hi Ho "[00:4028]")', () => {
    const rows: [number, string][] = Array.from({ length: 20 }, (_, i) => [11.2 + i * 6.5, `Purani cycle chhat par khadi hai ${i}`])
    const broken = lrc(rows).split('\n').map((l, i) => (i > 1 ? l.replace(/\[(\d\d):(\d\d)\.(\d\d)\]/, '[$1:$2$3]') : l)).join('\n')
    const t = (id: number, synced: string, o: Partial<LrclibRecord> = {}): LrclibRecord => ({ ...rec(id, rows), trackName: 'Tum Hi Ho', artistName: 'Arijit Singh', duration: 262, syncedLyrics: synced, ...o })
    const list = [t(19728412, broken), t(19674048, broken), t(30373668, lrc(rows)), t(30502686, lrc(rows))]
    expect([30373668, 30502686]).toContain(chooseRecord(list, tumHiHo)?.id)
  })

  it('title-only search prefers the exact title at the closest length', async () => {
    const rows: [number, string][] = [[11.2, 'Purani cycle chhat par khadi hai'], [17.5, 'Chaabi mez ke neeche mili']]
    const t = (id: number, o: Partial<LrclibRecord>): LrclibRecord => ({ ...rec(id, rows), artistName: 'Arijit Singh', ...o })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([
      t(1, { trackName: 'Tum Hi Ho (Unplugged)', duration: 262 }),
      t(2, { trackName: 'Tum Hi Ho', duration: 268 }),
      t(3, { trackName: 'Tum Hi Ho', duration: 262.01 }),
      t(4, { trackName: 'Tum Hi Ho', duration: 346 }),
    ]))))
    expect((await titleOnly('Tum Hi Ho', 262_000))?.id).toBe(3)
  })
})

describe('word timing follows the song pace', () => {
  // a slow Hindi line: ~6.5 s for 30 letters
  const slow: [number, string][] = Array.from({ length: 12 }, (_, i) => [10 + i * 6.5, 'Dal mein ab namak kam hai bhai'])
  it('measures a slow song as slow and a sparse list as default', () => {
    const raw = slow.map(([t, x]) => ({ start: t * 1000, text: x }))
    expect(songPace(raw)).toBeGreaterThan(150)
    expect(songPace(raw.slice(0, 3))).toBe(DEFAULT_PACE)
  })
  it('spreads the words of a slowly sung line over most of the line', () => {
    const lines = lyricsFromLrc(lrc(slow), 'lrclib', 262_000).lines
    const l = lines[3]
    const sungTo = l.words.at(-1)!.end
    expect((sungTo - l.start) / (lines[4].start - l.start)).toBeGreaterThan(0.85)
  })
  it('still keeps a short line short before a long instrumental gap', () => {
    const raw = [...slow.map(([t, x]) => ({ start: t * 1000, text: x })), { start: 200_000, text: 'Aaj ka din' }, { start: 260_000, text: 'end' }]
    const lines = buildLines(raw)
    const solo = lines.at(-2)!
    expect(solo.end - solo.start).toBeLessThan(15_000)
    expect(solo.words.at(-1)!.end - solo.start).toBeLessThan(6000)
  })
})
