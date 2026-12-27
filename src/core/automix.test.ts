import { describe, expect, it, vi } from 'vitest'
import { History, deezerBpm, cuePoint, kindOf, normTitle, pickWeighted, type MixTrack } from './automix'
import type { Lyrics } from './lyrics/types'

const t = (key: string, rank: number, base = key): MixTrack => ({ key, title: key, artist: 'a', durationMs: 200000, rank, kind: 'remix', base, baseArtist: 'a' })

describe('automix', () => {
  it('names versions', () => {
    expect(kindOf('Blinding Lights (Sped Up)')).toBe('sped up')
    expect(kindOf('Die For You - Slowed + Reverb')).toBe('slowed')
    expect(kindOf('Lose Yourself (VIP)')).toBe('edit')
    expect(kindOf('Starboy (Kygo Remix)')).toBe('remix')
    expect(kindOf('Starboy')).toBe('original')
  })
  it('normalises titles to the base song', () => {
    expect(normTitle('Blinding Lights (Chromatics Remix)')).toBe('blinding lights')
    expect(normTitle('Die For You - Slowed')).toBe('die for you')
  })
  it('weighted pick favours popular but varies', () => {
    const list = [t('a', 1_000_000), t('b', 300_000), t('c', 100_000)]
    const picks = new Set(Array.from({ length: 200 }, (_, i) => pickWeighted(list, 6, () => ((i * 7919) % 1000) / 1000)!.key))
    expect(picks.size).toBeGreaterThan(1)
    let a = 0
    for (let i = 0; i < 1000; i++) if (pickWeighted(list, 6, Math.random)!.key === 'a') a++
    expect(a).toBeGreaterThan(400)
  })
  it('never repeats within the history window', () => {
    const h = new History(20)
    h.add(t('x', 1, 'Song'))
    expect(h.has(t('y', 1, 'Song (Remix)'))).toBe(true)
    expect(h.has(t('z', 1, 'Other'))).toBe(false)
  })
  it('cues at the end of a chorus past the midpoint', () => {
    const line = (i: number, text: string) => ({ index: i, start: i * 10000, end: i * 10000 + 8000, text, words: [], kind: 'main' as const })
    const texts = ['verse one', 'hook line', 'hook line', 'verse two', 'verse three', 'hook line', 'hook line', 'outro', 'end']
    const lyrics = { lines: texts.map((x, i) => line(i, x)), timing: 'synced' } as unknown as Lyrics
    const c = cuePoint(lyrics, 90000)
    expect(c.at).toBeGreaterThan(90000 * 0.45)
    expect(c.at).toBeLessThan(90000)
  })
})

describe('deezerBpm', () => {
  // answer each jsonp script tag the way Deezer would, and count the requests
  const answer = (reply: (url: string) => unknown | 'fail') => {
    const urls: string[] = []
    const real = document.head.appendChild.bind(document.head)
    const spy = vi.spyOn(document.head, 'appendChild').mockImplementation(((n: Node) => {
      const s = n as HTMLScriptElement
      if (s.tagName !== 'SCRIPT') return real(n)
      urls.push(s.src)
      const cb = /callback=([^&]+)/.exec(s.src)![1]
      const out = reply(s.src)
      queueMicrotask(() => (out === 'fail' ? s.onerror?.(new Event('error')) : (window as unknown as Record<string, (d: unknown) => void>)[cb](out)))
      return n
    }) as typeof document.head.appendChild)
    return { urls, spy }
  }
  it('reads the bpm and asks once per id', async () => {
    const { urls, spy } = answer(() => ({ bpm: 128 }))
    expect(await deezerBpm(9001)).toBe(128)
    expect(await deezerBpm(9001)).toBe(128)
    expect(urls.length).toBe(1)
    expect(urls[0]).toContain('https://api.deezer.com/track/9001')
    spy.mockRestore()
  })
  it('gives 0 when unlisted or when the request fails', async () => {
    const { spy } = answer((u) => (u.includes('/9003') ? 'fail' : {}))
    expect(await deezerBpm(9002)).toBe(0)
    expect(await deezerBpm(9003)).toBe(0)
    spy.mockRestore()
  })
})
