import { describe, expect, it } from 'vitest'
import { STYLES } from '@/styles'
import { STYLE_IDS } from '@/state/settings'
import { MENU_GROUPS, MENU_SECTIONS, groupOfPart, rank, rankAll, songEntries, styleEntries } from './paletteItems'
import { SHORTCUTS, KEYS } from './Shortcuts'

describe('palette items', () => {
  it('lists every style once with a family and the 1-9 keys', () => {
    const e = styleEntries(STYLES, STYLE_IDS)
    expect(e).toHaveLength(STYLES.length)
    expect(new Set(e.map((x) => x.value)).size).toBe(STYLES.length)
    expect(e.every((x) => x.family.length > 0)).toBe(true)
    expect(e.filter((x) => x.key).map((x) => x.key)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9'])
  })
  it('keeps section ids unique', () => {
    expect(new Set(MENU_SECTIONS.map((s) => s.id)).size).toBe(MENU_SECTIONS.length)
  })
  it('folds every part into exactly one of five groups (3.12)', () => {
    expect(MENU_GROUPS).toHaveLength(5)
    const parts = MENU_GROUPS.flatMap((g) => g.parts)
    expect([...parts].sort()).toEqual(MENU_SECTIONS.map((s) => s.id).sort())
    expect(groupOfPart('edge')).toBe('light')
    expect(groupOfPart('sync')).toBe('text')
    expect(groupOfPart('presets')).toBe('style')
    expect(groupOfPart('game')).toBe('app')
    expect(groupOfPart('pest')).toBe('pest')
  })
  it('skips the playing song in recents', () => {
    const t = (id: string) => ({ id, title: id, artist: 'A', album: '', durationMs: 1 })
    expect(songEntries([t('a'), t('b')], 'a').map((s) => s.id)).toEqual(['b'])
  })
  it('documents the palette key', () => {
    expect(SHORTCUTS.some(([k]) => k === KEYS.palette)).toBe(true)
  })
  it('ranks name prefixes above name hits above search words', () => {
    expect(rank('vin', 'Vinyl room')).toBe(4)
    expect(rank('nyl', 'Vinyl room')).toBe(3)
    expect(rank('vinyl', 'Vinyl room')).toBeGreaterThan(rank('vinyl', 'Boarding pass', ['vinyl record']))
    expect(rank('dl', 'Drive & Listen')).toBeGreaterThan(0)
    expect(rank('vnl', 'Vinyl room')).toBeGreaterThan(0)
    expect(rank('zzqq', 'Vinyl room', ['retro'])).toBe(0)
  })
  it('needs every typed word to hit', () => {
    expect(rank('vinyl nope', 'Vinyl room')).toBe(0)
  })
  it('finds a style by its name first', () => {
    const e = styleEntries(STYLES, STYLE_IDS)
    const top = rankAll('vinyl', e, (x) => ({ name: x.name, words: x.keywords }))[0]
    expect(top.id).toBe('vinyl')
    expect(rankAll('', e, (x) => ({ name: x.name }))).toHaveLength(e.length)
  })
})
