import { afterEach, describe, expect, it, vi } from 'vitest'
import { mashupRecord } from './lrclib'

const rec = (id: number, trackName: string, duration: number, synced = true) => ({ id, trackName, artistName: 'Someone', albumName: '', duration, instrumental: false, plainLyrics: 'x', syncedLyrics: synced ? '[00:01.00] line' : null })
afterEach(() => vi.unstubAllGlobals())

describe('mashup lyrics', () => {
  it('takes a synced sheet made for the mashup itself, at the video\'s length', async () => {
    let asked = ''
    vi.stubGlobal('fetch', async (u: string) => {
      asked = u
      return { ok: true, status: 200, json: async () => [rec(1, 'One Dance', 174), rec(2, 'Calm Down x One Dance (Mashup)', 175, false), rec(3, 'Calm Down x One Dance Mashup', 191), rec(4, 'One Dance x Calm Down Mashup', 176)] }
    })
    const r = await mashupRecord('Calm Down X One Dance [Mashup] (Official Video)', 175_500)
    expect(r?.id).toBe(4)
    expect(decodeURIComponent(asked.replace(/\+/g, ' '))).toContain('q=Calm Down X One Dance [Mashup]')
    expect(asked).not.toMatch(/Official/)
  })
  it('shows nothing rather than a guess', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => [rec(1, 'One Dance', 175), rec(2, 'Calm Down', 175)] }))
    expect(await mashupRecord('Calm Down X One Dance Mashup', 175_000)).toBeNull()
    vi.stubGlobal('fetch', async () => { throw new Error('offline') })
    expect(await mashupRecord('Calm Down X One Dance Mashup', 175_000)).toBeNull()
  })
})
