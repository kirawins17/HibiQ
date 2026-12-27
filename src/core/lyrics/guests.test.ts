import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, unknown>()
vi.mock('idb-keyval', () => ({
  get: async (k: string) => store.get(k),
  set: async (k: string, v: unknown) => void store.set(k, v),
  delMany: async (ks: string[]) => ks.forEach((k) => store.delete(k)),
  entries: async () => [...store.entries()],
}))

import { chooseRecord, findRecord, guestCredit, guestsOf, loadLyrics, titleOnly, type LrclibRecord } from './lrclib'
import type { Track } from './types'

// made-up lines: the duet and the solo cut are timed apart, so the vote can tell them apart
const sheet = (shift: number, word: string) => Array.from({ length: 12 }, (_, i) => `[00:${String(10 + i * 4 + shift).padStart(2, '0')}.00]${word} line ${i}`).join('\n')
const SOLO = sheet(0, 'solo')
const DUET = sheet(2, 'duet')
const rec = (id: number, o: Partial<LrclibRecord> = {}): LrclibRecord => ({ id, trackName: 'Paper Boats', artistName: 'Lumo', albumName: 'Paper Boats', duration: 149, instrumental: false, plainLyrics: 'x', syncedLyrics: SOLO, ...o })
const duet = (id: number, o: Partial<LrclibRecord> = {}) => rec(id, { artistName: 'Lumo, Vela Moon', syncedLyrics: DUET, ...o })
// the Windows media controls name the guest only in the title
const withGuest: Track = { id: 'w1', title: 'Paper Boats (with Vela Moon)', artist: 'Lumo', album: '', durationMs: 149_000 }
const solo: Track = { id: 's1', title: 'Paper Boats', artist: 'Lumo', album: '', durationMs: 149_000 }
// more solo uploads than duet ones, the way LRCLIB has them
const crowd = () => [rec(1), rec(2), rec(3), rec(4), duet(5), duet(6, { artistName: 'Lumo & Vela Moon' })]

describe('a guest named by the track', () => {
  it('reads the guest from the title and from a multi-act artist field', () => {
    expect(guestsOf(withGuest)).toEqual(['Vela Moon'])
    expect(guestsOf({ title: 'Paper Boats (feat. Vela Moon)', artist: 'Lumo' })).toEqual(['Vela Moon'])
    expect(guestsOf({ title: 'Paper Boats [ft. Vela Moon & Ark]', artist: 'Lumo' })).toEqual(['Vela Moon', 'Ark'])
    expect(guestsOf({ title: 'Paper Boats', artist: 'Lumo, Vela Moon' })).toEqual(['Vela Moon'])
    expect(guestsOf({ title: 'Paper Boats (with Vela Moon)', artist: 'Lumo, Vela Moon' })).toEqual(['Vela Moon'])
    expect(guestsOf(solo)).toEqual([])
  })

  it('an artist credit needs the guest beside another act; a title or album credit counts for less', () => {
    expect(guestCredit(duet(1), withGuest)).toBe(2)
    expect(guestCredit(rec(1, { artistName: 'Lumo (Ft. Vela Moon)' }), withGuest)).toBe(2)
    expect(guestCredit(rec(1, { artistName: 'Vela Moon' }), withGuest)).toBe(0)
    expect(guestCredit(rec(1, { trackName: 'Paper Boats (with Vela Moon)' }), withGuest)).toBe(1)
    expect(guestCredit(rec(1, { albumName: 'Paper Boats (feat. Vela Moon)' }), withGuest)).toBe(1)
    // a collection named after the act is no credit
    expect(guestCredit(rec(1, { albumName: 'Vela Moon (All Time Hits)' }), withGuest)).toBe(0)
    expect(guestCredit(rec(1), withGuest)).toBe(0)
    // whole names only
    expect(guestCredit(rec(1, { artistName: 'Lumo, Lil Nas X' }), { title: 'Paper Boats (feat. Nas)', artist: 'Lumo' })).toBe(0)
  })

  it('the vote runs among the uploads that credit the guest, even when solo uploads outnumber them', () => {
    expect([5, 6]).toContain(chooseRecord(crowd(), withGuest)?.id)
    expect([5, 6]).toContain(chooseRecord(crowd(), { ...withGuest, title: 'Paper Boats', artist: 'Lumo, Vela Moon' })?.id)
  })

  it('the solo track keeps the solo words', () => {
    expect([1, 2, 3, 4]).toContain(chooseRecord(crowd(), solo)?.id)
  })

  it('an artist credit beats a title credit, and a title-credited upload of another length never counts', () => {
    const titled = rec(7, { trackName: 'Paper Boats (with Vela Moon)' })
    expect(chooseRecord([titled, rec(1), rec(2), duet(5)], withGuest)?.id).toBe(5)
    expect(chooseRecord([rec(7, { trackName: 'Paper Boats (with Vela Moon)', duration: 141 }), rec(1), rec(2), rec(3)], withGuest)?.id).not.toBe(7)
    expect(chooseRecord([titled, rec(1), rec(2), rec(3)], withGuest)?.id).toBe(7)
  })

  it('with no upload crediting the guest, the pick is the same as without one', () => {
    const list = [rec(1), rec(2), rec(3)]
    expect(chooseRecord(list, withGuest)?.id).toBe(chooseRecord(list, solo)?.id)
  })

  it('a video a few seconds longer still finds the duet through the title-only search', async () => {
    // 155 s: too far for the main search (score), close enough for the title-only one (8 s)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(crowd()))))
    expect([5, 6]).toContain((await titleOnly('Paper Boats', 155_000, undefined, { title: 'Paper Boats', artist: 'Lumo, Vela Moon' }))?.id)
  })

  it('the title-only search prefers the guest uploads too', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(crowd()))))
    expect([5, 6]).toContain((await titleOnly('Paper Boats', 149_000, undefined, withGuest))?.id)
    expect([1, 2, 3, 4]).toContain((await titleOnly('Paper Boats', 149_000))?.id)
  })
})

describe('searching and caching with a guest', () => {
  let calls: string[] = []
  // the main act's search finds only solo uploads; the guest's search finds the duet
  const lrclib = (duets: LrclibRecord[]) => vi.fn(async (u: string) => {
    calls.push(u)
    if (u.includes('/get?')) return new Response('', { status: 404 })
    if (u.includes('artist_name=Vela')) return new Response(JSON.stringify([...duets, rec(2)]))
    return new Response(JSON.stringify([rec(1), rec(2), rec(3), rec(4)]))
  })
  beforeEach(() => {
    store.clear()
    calls = []
    vi.stubGlobal('fetch', lrclib([duet(5), duet(6)]))
  })

  it('also searches by the guest, and only when the first search has no guest upload', async () => {
    expect([5, 6]).toContain((await findRecord(withGuest))?.id)
    expect(calls.some((u) => u.includes('artist_name=Vela+Moon'))).toBe(true)
    calls = []
    expect([1, 2, 3, 4]).toContain((await findRecord(solo))?.id)
    expect(calls.some((u) => u.includes('Vela'))).toBe(false)
  })

  it('a solo answer cached before guests counted is looked up again, once', async () => {
    store.set('lrclib:v3:w1', { at: Date.now(), record: rec(1) })
    const a = await loadLyrics(withGuest, undefined, ['match', 'edit', 'title'])
    expect(a.status === 'ready' && a.lyrics.lines[0].text).toMatch(/^duet/)
    expect((store.get('lrclib:v3:w1') as { guest?: true }).guest).toBe(true)
    calls = []
    await loadLyrics(withGuest, undefined, ['match', 'edit', 'title'])
    expect(calls).toEqual([])
  })

  it('when no upload credits the guest, the new answer is kept and not looked up again', async () => {
    vi.stubGlobal('fetch', lrclib([]))
    store.set('lrclib:v3:w1', { at: Date.now(), record: rec(1) })
    const a = await loadLyrics(withGuest, undefined, ['match', 'edit', 'title'])
    expect(a.status === 'ready' && a.lyrics.lines[0].text).toMatch(/^solo/)
    calls = []
    await loadLyrics(withGuest, undefined, ['match', 'edit', 'title'])
    expect(calls).toEqual([])
  })

  it('offline, the old answer still shows (and is asked about again next time)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    store.set('lrclib:v3:w1', { at: Date.now(), record: rec(1) })
    const a = await loadLyrics(withGuest, undefined, ['match', 'edit', 'title'])
    expect(a.status === 'ready' && a.lyrics.lines[0].text).toMatch(/^solo/)
    expect((store.get('lrclib:v3:w1') as { guest?: true }).guest).toBeUndefined()
  })

  it('other songs keep their cached answers', async () => {
    store.set('lrclib:v3:s1', { at: Date.now(), record: rec(3) })
    store.set('lrclib:v3:w2', { at: Date.now(), record: duet(9, { id: 9 }) })
    await loadLyrics(solo, undefined, ['match', 'edit', 'title'])
    await loadLyrics({ ...withGuest, id: 'w2' }, undefined, ['match', 'edit', 'title'])
    expect(calls).toEqual([])
  })
})
