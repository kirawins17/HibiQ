import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findMashup, mashupPartner, MASHUP_VIEWS } from './transitions'
import { VIDEOS_PARAMS } from './ytmsearch'

const vid = (id: string, title: string, channel: string, views: number, channelId = 'UC1') => ({ id: { videoId: id }, snippet: { title, channelTitle: channel, channelId } , views })

function fakeYouTube(items: ReturnType<typeof vid>[], subs: number) {
  return vi.fn(async (url: string) => {
    const u = String(url)
    const body = u.includes('/search?')
      ? { items: items.map(({ id, snippet }) => ({ id, snippet })) }
      : u.includes('/videos?')
        ? { items: items.map((i) => ({ id: i.id.videoId, contentDetails: { duration: 'PT4M' }, snippet: i.snippet, statistics: { viewCount: String(i.views) } })) }
        : { items: [{ statistics: { subscriberCount: String(subs) } }] }
    return new Response(JSON.stringify(body), { status: 200 })
  })
}

beforeEach(() => localStorage.clear())

describe('popular mashups of one song', () => {
  it('reads the other song from a mashup title', () => {
    expect(mashupPartner('Calm Down X One Dance [Jr Stit Mashup]', 'One Dance')).toBe('Calm Down')
    expect(mashupPartner('Levitating x Woh Ladki Jo (Mashup)', 'Levitating')).toBe('Woh Ladki Jo')
    expect(mashupPartner('Dua Lipa - Levitating vs Blinding Lights - The Weeknd (Mashup)', 'Levitating')).toBe('Blinding Lights')
  })
  it('turns down titles that are no clear pair', () => {
    expect(mashupPartner('Levitating (Official Video)', 'Levitating')).toBeNull()
    expect(mashupPartner('Levitating x Physical x New Rules mashup', 'Levitating')).toBeNull()
    expect(mashupPartner('Levitating x Physical mashup karaoke', 'Levitating')).toBeNull()
    expect(mashupPartner('Calm Down x One Dance mashup', 'Levitating')).toBeNull()
  })
  it('finds a mashup and its other song, caches it, and skips one already heard', async () => {
    const f = fakeYouTube([vid('mmmmmmmmmmm', 'Levitating x Physical (Mashup)', 'Big Mashups', 4e6), vid('ppppppppppp', 'Physical', 'Dua Lipa - Topic', 9e6)], 250_000)
    const song = { title: 'Levitating', artist: 'Dua Lipa' }
    const m = await findMashup('k', song, [], f as unknown as typeof fetch)
    expect(m?.mashup.videoId).toBe('mmmmmmmmmmm')
    expect(m?.partner.videoId).toBe('ppppppppppp')
    const calls = f.mock.calls.length
    expect(await findMashup('k', song, [{ videoId: 'ppppppppppp', title: 'Physical' }], f as unknown as typeof fetch)).toBeNull()
    expect(f.mock.calls.length).toBe(calls)
  })
  it('leaves out mashups with few views', async () => {
    const f = fakeYouTube([vid('mmmmmmmmmmm', 'Houdini x Physical (Mashup)', 'Big Mashups', MASHUP_VIEWS - 1), vid('ppppppppppp', 'Physical', 'Dua Lipa - Topic', 9e6)], 250_000)
    expect(await findMashup('k', { title: 'Houdini', artist: 'Dua Lipa' }, [], f as unknown as typeof fetch)).toBeNull()
  })
})

describe('popular mashups without a key', () => {
  afterEach(() => void delete (window as { hibiq?: unknown }).hibiq)
  it('asks the Videos search, whose rows carry the length', async () => {
    const row = (id: string, title: string, sub: string) => ({ musicResponsiveListItemRenderer: { playlistItemData: { videoId: id }, flexColumns: [title, sub].map((t) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: t }] } } })) } })
    const answer = (...rows: unknown[]) => ({ contents: { tabbedSearchResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: rows } }] } } } }] } } })
    ;(window as { hibiq?: unknown }).hibiq = {
      ytmSearch: async (q: string, params?: string) =>
        params === VIDEOS_PARAMS
          ? answer(row('vvvvvvvvvvv', 'Faded x Closer (Mashup)', 'Big Mashups • 4M views • 3:05'), row('wwwwwwwwwww', 'Faded x Closer Mashup 1 HOUR', 'Loops • 9M views • 1:00:00'))
          : /mashup/.test(q) ? answer(row('vvvvvvvvvvv', 'Faded x Closer (Mashup)', 'Video • Big Mashups • 4M views')) : answer(row('ccccccccccc', 'Closer', 'Song • The Chainsmokers • Collage • 4:05')),
    }
    const m = await findMashup('', { title: 'Faded', artist: 'Alan Walker' })
    expect(m?.mashup).toMatchObject({ videoId: 'vvvvvvvvvvv', durationMs: 185_000, channel: 'Big Mashups', views: 4_000_000 })
    expect(m?.partner.videoId).toBe('ccccccccccc')
  })
})
