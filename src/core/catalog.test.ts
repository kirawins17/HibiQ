import { beforeEach, describe, expect, it, vi } from 'vitest'
import { catalogSearch, rankByTaste, recommendations, type CatalogItem } from './catalog'
import { record, useTaste } from './taste'

const it0 = (title: string, artist: string): CatalogItem => ({ id: `${artist}-${title}`, title, artist, album: '', durationMs: 200_000, cover: '', rank: 1 })
beforeEach(() => {
  localStorage.clear()
  useTaste.setState({ events: [] })
})

describe('catalog type-ahead', () => {
  it('caches a query: one lookup, then memory and disk', async () => {
    const f = vi.fn(async () => ({ data: [{ id: 1, title: 'Blinding Lights', duration: 200, rank: 9, artist: { name: 'The Weeknd' }, album: { title: 'After Hours' } }] }))
    const a = await catalogSearch('Blin', f)
    const b = await catalogSearch('blin ', f)
    expect(a[0].title).toBe('Blinding Lights')
    expect(b).toEqual(a)
    expect(f).toHaveBeenCalledTimes(1)
    expect(Object.keys(JSON.parse(localStorage.getItem('hibiq.catalog-cache')!))).toEqual(['blin'])
  })
  it('a refusal is not "no songs": the next try asks again, and an empty answer is not kept', async () => {
    const f = vi.fn<(url: string) => Promise<{ data?: never[] }>>().mockResolvedValueOnce({}).mockResolvedValue({ data: [] })
    expect(await catalogSearch('refused', f)).toEqual([])
    expect(await catalogSearch('refused', f)).toEqual([])
    expect(f).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem('hibiq.catalog-cache')).toBeNull()
  })
  it('ranks taste above popularity: liked artists up, skipped artists down, remixes down', () => {
    record('like', { title: 'X', artist: 'Loved' })
    record('play', { title: 'Y', artist: 'Loved' })
    record('skip', { title: 'Z', artist: 'Skipped' })
    record('skip', { title: 'W', artist: 'Skipped' })
    const out = rankByTaste([it0('Song (Remix)', 'Neutral'), it0('Song', 'Skipped'), it0('Song', 'Neutral'), it0('Song', 'Loved')])
    expect(out.map((x) => x.artist)).toEqual(['Loved', 'Neutral', 'Neutral', 'Skipped'])
    expect(out[1].title).toBe('Song')
  })
  it('suggests songs near liked ones, never liked or recently played songs', async () => {
    record('like', { title: 'Levitating', artist: 'Dua Lipa' })
    record('play', { title: 'Heard Today', artist: 'Doja Cat' })
    const related = async () => [
      { title: 'Heard Today', artist: 'Doja Cat', durationMs: 200_000, rank: 9 },
      { title: 'Levitating', artist: 'Dua Lipa', durationMs: 200_000, rank: 8 },
      { title: 'New One', artist: 'Doja Cat', durationMs: 200_000, rank: 7, cover: 'c.jpg' },
    ]
    const r = await recommendations(6, related)
    expect(r.map((x) => x.title)).toEqual(['New One'])
    expect(r[0].because).toBe('Levitating')
    expect(r[0].cover).toBe('c.jpg')
  })
})
