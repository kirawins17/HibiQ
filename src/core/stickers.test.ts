import { describe, expect, it } from 'vitest'
import { parseSticker, stickerFile, stickerFor, stickerPicker, stickersFor } from './stickers'
import { GROUPS } from './stickerWords'

const bundled = new Set(Object.keys(import.meta.glob('../../public/stickers/*.svg')).map((p) => p.split('/').pop()))

describe('sticker matching', () => {
  it('maps lyric words, inflections and slang included', () => {
    expect(stickerFor('Porsche')).toBe('🚗')
    expect(stickerFor('butterflies,')).toBe('🦋')
    expect(stickerFor('disco')).toBe('🪩')
    expect(stickerFor("Dancin'")).toBe('💃')
    expect(stickerFor('Rolexes')).toBe('⌚')
    expect(stickerFor('bankroll')).toBe('💰')
    expect(stickerFor('GUAP')).toBe('💰')
    expect(stickerFor('king’s')).toBe('👑')
  })
  it('lets one word take several emoji', () => {
    expect(stickersFor('honey')).toEqual(expect.arrayContaining(['💖', '🍯']))
    expect(stickersFor('baby').length).toBeGreaterThan(1)
  })
  it('does not fire on unrelated words or substrings', () => {
    for (const w of ['the', 'and', 'first', 'late', 'stop', 'real', 'bear', 'private', 'range', 'will', 'like', 'mind', 'carpet', 'scarfed', 'cartoon', 'catch', 'hatred', 'dogma', 'moonshine', 'firefly', 'its', 'is', 'siné']) expect(stickerFor(w), w).toBeNull()
    expect(stickerFor('ghost')).toBe('👻')
    expect(stickerFor('watch')).toBe('👀')
  })
  it('has a large vocabulary with no repeats inside a word', () => {
    const words = GROUPS.flatMap(([, w]) => w.split(' '))
    expect(new Set(words).size).toBeGreaterThan(1500)
    for (const [e, w] of GROUPS) expect(new Set(w.split(' ')).size, e).toBe(w.split(' ').length)
    const per = new Map<string, string[]>()
    for (const [e, w] of GROUPS) for (const x of w.split(' ')) per.set(x, [...(per.get(x) ?? []), e])
    for (const [w, es] of per) { expect(new Set(es).size, w).toBe(es.length); expect(es.length, w).toBeLessThanOrEqual(4) }
  })
  it('every mapped emoji has its bundled file, and no stray files ship', () => {
    const want = new Set(GROUPS.map(([e]) => `${stickerFile(e)}.svg`))
    for (const f of want) expect(bundled.has(f), f).toBe(true)
    expect([...bundled].filter((f) => !want.has(f!))).toEqual([])
  })
  it('parses a sticker file', () => {
    expect(parseSticker('<svg xmlns="x" viewBox="1 2 30.5 30.5"><g class="cl"><path d="M0 0"/></g></svg>')).toEqual({ viewBox: [1, 2, 30.5, 30.5], body: '<g class="cl"><path d="M0 0"/></g>' })
    expect(parseSticker('nope')).toBeNull()
  })
})

describe('sticker picker', () => {
  it('rotates a word’s emoji without back-to-back repeats', () => {
    const pick = stickerPicker({}, () => 0)
    const pool = ['A', 'B', 'C']
    const got = [0, 1, 2, 3].map((i) => pick(pool, i * 3000))
    expect(got.slice(0, 3)).toEqual(['A', 'B', 'C'])
    expect(got[3]).toBeNull() // all three are still on cooldown
  })
  it('never picks the last emoji twice running, and holds off while one is on screen', () => {
    const pick = stickerPicker({ repeatMs: 1000 }, Math.random)
    let prev = ''
    for (let i = 0; i < 40; i++) {
      const e = pick(['A', 'B'], i * 3000)
      if (e) { expect(e).not.toBe(prev); prev = e }
    }
    const q = stickerPicker()
    expect(q(['A'], 0)).toBe('A')
    expect(q(['B'], 1000)).toBeNull()
    expect(q(['B'], 3000)).toBe('B')
  })
})
