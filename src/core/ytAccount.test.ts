import { beforeEach, describe, expect, it } from 'vitest'
import { OAUTH_KEY, syncLikes, ytAccount } from './ytAccount'
import { likedKeys, seeds, useTaste } from './taste'

const vid = (i: number, extra = {}) => ({ snippet: { title: `Artist ${i} - Song ${i}`, channelTitle: `Artist ${i}`, ...extra } })
beforeEach(() => {
  localStorage.clear()
  useTaste.setState({ events: [] })
  localStorage.setItem(OAUTH_KEY, JSON.stringify({ clientId: 'c', refresh: 'r', access: 'a', exp: Date.now() + 3600_000 }))
})

describe('the linked YouTube account', () => {
  it('reads more than one page of likes and the newest playlists, once a day, read-only', async () => {
    const asked: string[] = []
    const f = (async (u: string, o: { headers: Record<string, string> }) => {
      asked.push(u)
      expect(o.headers.authorization).toBe('Bearer a')
      const json = (v: unknown) => ({ ok: true, json: async () => v })
      if (u.includes('/videos') && !u.includes('pageToken')) return json({ items: Array.from({ length: 50 }, (_, i) => vid(i)), nextPageToken: 'p2' })
      if (u.includes('/videos')) return json({ items: Array.from({ length: 20 }, (_, i) => vid(50 + i)) })
      if (u.includes('/playlists?')) return json({ items: [{ id: 'PL1' }, { id: 'PL2' }] })
      if (u.includes('playlistId=PL1')) return json({ items: [{ snippet: { title: 'Fresh Song', channelTitle: 'Me', videoOwnerChannelTitle: 'New Act - Topic', publishedAt: new Date(Date.now() - 86_400_000).toISOString() } }, vid(3), { snippet: { title: 'Deleted video', channelTitle: 'Me' } }] })
      return json({ items: [] })
    }) as unknown as typeof fetch
    const n = await syncLikes(f)
    expect(n).toBe(71) // 70 likes + 1 new playlist song (Song 3 is already a like; the deleted one is skipped)
    expect(asked.every((u) => u.startsWith('https://www.googleapis.com/youtube/v3/') && !/delete|insert|update|rate\?/.test(u))).toBe(true)
    expect(likedKeys().size).toBe(70)
    expect(useTaste.getState().events.some((e) => e.kind === 'search' && e.title === 'Fresh Song' && e.artist === 'New Act')).toBe(true)
    expect(ytAccount().found).toEqual({ likes: 70, playlists: 2, songs: 1 })
    expect(seeds(1)[0].title).toBe('Song 0') // the newest like is still the favourite
    expect(await syncLikes(f)).toBe(0) // not again the same day
  })
  it('keeps nothing when YouTube does not answer', async () => {
    const f = (async () => ({ ok: false, json: async () => ({}) })) as unknown as typeof fetch
    expect(await syncLikes(f)).toBe(0)
    expect(ytAccount().synced).toBe(0)
  })
})
