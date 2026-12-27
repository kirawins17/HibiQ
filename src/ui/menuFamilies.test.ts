import { describe, expect, it } from 'vitest'
import { STYLES, type StyleDef } from '@/styles'
import { GROUPS, groupOf, grouped, searchStyles } from './menuFamilies'

describe('menu families', () => {
  it('puts every style in exactly one known family', () => {
    const ids = new Set(GROUPS.map((g) => g.id))
    for (const d of STYLES) expect(ids.has(groupOf(d))).toBe(true)
    expect(grouped(STYLES).reduce((a, g) => a + g.items.length, 0)).toBe(STYLES.length)
  })
  it('reads the group from the registry entry, and every style has one', () => {
    const d = { ...STYLES[0], id: 'future-style', group: 'players' } as unknown as StyleDef
    expect(groupOf(d)).toBe('players')
    for (const s of STYLES) expect(GROUPS.map((g) => g.id)).toContain(groupOf(s))
  })
  it('leaves empty families out', () => {
    expect(grouped([STYLES[0]]).length).toBe(1)
  })
})

describe('style search', () => {
  const names = (q: string) => searchStyles(STYLES, q).map((d) => d.name)
  it('ranks name prefixes first', () => {
    expect(names('neo')[0]).toBe('Neon')
    expect(names('vinyl')).toEqual(['Vinyl room'])
  })
  it('finds by family, mood words and initials', () => {
    expect(names('nature')).toContain('Aurora')
    expect(names('phone')).toContain('Messages')
    expect(names('dl')[0]).toBe('Drive & Listen')
  })
  it('needs every word to hit, and ignores case and accents', () => {
    expect(names('KOI pond')).toEqual(['Koi pond'])
    expect(names('koi zzz')).toEqual([])
    expect(names('')).toEqual([])
  })
})
