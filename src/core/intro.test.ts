import { beforeEach, describe, expect, it } from 'vitest'
import { introShift, parseChapters, pickVersion, uploadKind, type SearchItem } from './ytsearch'
import { albumLength, prepareYouTube, setIntroSource } from './intro'

const it0 = (o: Partial<SearchItem>): SearchItem => ({ videoId: 'v', title: 'Song', artist: 'Act', rawTitle: 'Act - Song', channel: 'Act', thumb: '', durationMs: 200_000, ...o })

describe('chapters and kinds', () => {
  it('reads chapter marks only when they start at 0:00', () => {
    expect(parseChapters('0:00 Intro\n0:42 Song\n3:10 Outro')).toEqual([{ t: 0, label: 'Intro' }, { t: 42_000, label: 'Song' }, { t: 190_000, label: 'Outro' }])
    expect(parseChapters('Lyrics below\n1:02 something')).toEqual([])
  })
  it('tells uploads apart', () => {
    expect(uploadKind(it0({ channel: 'Act - Topic', rawTitle: 'Song' }))).toBe('topic')
    expect(uploadKind(it0({ rawTitle: 'Act - Song (Official Audio)' }))).toBe('audio')
    expect(uploadKind(it0({ rawTitle: 'Act - Song (Official Music Video)' }))).toBe('video')
    expect(uploadKind(it0({ rawTitle: 'Act - Song (Live at Wembley)' }))).toBe('live')
    expect(uploadKind(it0({ rawTitle: 'Act - Song (sped up)' }))).toBe('cover')
  })
})

describe('picking the upload that matches the album track', () => {
  const want = { title: 'Song', artist: 'Act', durationMs: 200_000 }
  it('prefers a Topic or official audio upload within 2 s over a longer music video', () => {
    const mv = it0({ videoId: 'mv', rawTitle: 'Act - Song (Official Music Video)', durationMs: 262_000 })
    const topic = it0({ videoId: 'tp', channel: 'Act - Topic', rawTitle: 'Song', durationMs: 201_000 })
    const live = it0({ videoId: 'lv', rawTitle: 'Act - Song (Live)', durationMs: 200_000 })
    expect(pickVersion([mv, live, topic], want)?.videoId).toBe('tp')
    expect(pickVersion([mv, live], want)?.videoId).toBe('mv')
  })
  it('skips other songs and very long uploads', () => {
    expect(pickVersion([it0({ title: 'Other', rawTitle: 'Act - Other' })], want)).toBeNull()
    expect(pickVersion([it0({ durationMs: 20 * 60_000 })], want)).toBeNull()
  })
})

describe('intro shift', () => {
  it('uses the chapter where the song starts', () => {
    const v = it0({ durationMs: 260_000, rawTitle: 'Act - Song (Official Video)', chapters: [{ t: 0, label: 'Intro' }, { t: 58_000, label: 'Song' }] })
    expect(introShift(v, 200_000)).toEqual({ ms: 58_000, sure: true })
  })
  it('without chapters, a music video shifts by all the extra so no line is early', () => {
    expect(introShift(it0({ durationMs: 230_000, rawTitle: 'Act - Song (Official Music Video)' }), 200_000)).toEqual({ ms: 30_000, sure: false })
  })
  it('does nothing within 2 s, or for audio uploads whose extra is at the end', () => {
    expect(introShift(it0({ durationMs: 201_500 }), 200_000)).toBeNull()
    expect(introShift(it0({ durationMs: 240_000, rawTitle: 'Act - Song (Official Audio)' }), 200_000)).toBeNull()
  })
})

describe('album length and prepare', () => {
  beforeEach(() => localStorage.clear())
  const itunes = (ms: number) => (async () => ({ ok: true, json: async () => ({ results: [{ trackName: 'Song', artistName: 'Act', trackTimeMillis: ms }] }) })) as unknown as typeof fetch
  it('looks the album length up once and remembers it', async () => {
    expect(await albumLength('Song', 'Act', undefined, itunes(200_000))).toBe(200_000)
    expect(await albumLength('Song', 'Act', undefined, (async () => { throw new Error('no network') }) as unknown as typeof fetch)).toBe(200_000)
  })
  it('matches lyrics to the album length and suggests the shift', async () => {
    setIntroSource(() => ({ videoId: 'abc', title: 'Song', rawTitle: 'Act - Song (Official Music Video)', channel: 'ActVEVO', durationMs: 245_000, trackMs: 200_000 }))
    const r = await prepareYouTube({ id: 'yt:abc', title: 'Song', artist: 'Act', album: '', durationMs: 245_000 })
    expect(r.lyricTrack.durationMs).toBe(200_000)
    expect(r.shift).toEqual({ ms: 45_000, sure: false })
  })
})
