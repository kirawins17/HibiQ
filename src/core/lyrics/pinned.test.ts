import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, unknown>()
let noStore = false
vi.mock('idb-keyval', () => ({
  get: (k: string) => { if (noStore) throw new ReferenceError('indexedDB is not defined'); return Promise.resolve(store.get(k)) },
  set: async (k: string, v: unknown) => void store.set(k, v),
  delMany: async (ks: string[]) => ks.forEach((k) => store.delete(k)),
  entries: async () => [...store.entries()],
}))

import { loadLyrics, type LrclibRecord } from './lrclib'
import { KULOSA_RECORD, pinnedRecord } from './pinned'
import type { Track } from './types'

const rec = (id: number, word: string): LrclibRecord => ({ id, trackName: 'KU LO SA (with Camila Cabello)', artistName: 'Oxlade, Camila Cabello', albumName: '', duration: 149, instrumental: false, plainLyrics: null, syncedLyrics: `[00:02.00]${word} one\n[00:06.00]${word} two` })
const collab: Track = { id: 'k1', title: 'KU LO SA (with Camila Cabello)', artist: 'Oxlade', album: '', durationMs: 148_800 }
const first = async (t: Track) => { const s = await loadLyrics(t); return s.status === 'ready' ? s.lyrics.lines[0].text : s.status }
let calls: string[] = []
const lrclib = (pinned: unknown) => vi.fn(async (u: string) => { calls.push(u); return new Response(JSON.stringify(/\/get\/\d+$/.test(u) ? pinned : /\/search/.test(u) ? [rec(1, 'vote')] : rec(1, 'vote'))) })

beforeEach(() => { store.clear(); noStore = false; calls = []; vi.stubGlobal('fetch', lrclib(rec(KULOSA_RECORD, 'picked'))) })

describe('the lyrics the owner picked for Ku Lo Sa', () => {
  it('only the collab at its own length', () => {
    expect(pinnedRecord(collab)).toBe(KULOSA_RECORD)
    expect(pinnedRecord({ ...collab, title: 'KU LO SA', artist: 'Oxlade, Camila Cabello' })).toBe(KULOSA_RECORD)
    expect(pinnedRecord({ ...collab, durationMs: 0 })).toBe(KULOSA_RECORD)
    expect(pinnedRecord({ ...collab, title: 'KU LO SA' })).toBeNull()
    expect(pinnedRecord({ ...collab, title: 'KU LO SA (with Camila Cabello) - Sped Up' })).toBeNull()
    expect(pinnedRecord({ ...collab, durationMs: 170_000 })).toBeNull()
  })

  it('replaces an answer saved before, then stays saved', async () => {
    store.set('lrclib:v3:k1', { at: Date.now(), record: rec(1, 'old'), guest: true })
    expect(await first(collab)).toBe('picked one')
    calls = []
    expect(await first(collab)).toBe('picked one')
    expect(calls).toEqual([])
  })

  it('works without any storage', async () => {
    noStore = true
    expect(await first(collab)).toBe('picked one')
  })

  it('offline keeps the saved answer; another record under that address is refused', async () => {
    store.set('lrclib:v3:k1', { at: Date.now(), record: rec(1, 'old'), guest: true })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    expect(await first(collab)).toBe('old one')
    store.clear()
    vi.stubGlobal('fetch', lrclib(rec(7, 'wrong')))
    expect(await first(collab)).toBe('vote one')
  })
})
