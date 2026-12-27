import { describe, expect, it } from 'vitest'
import { STYLES } from '@/styles'
import { CREDIT_PAGES } from '@/ui/CreditCards'
import { OTHER_CREDITS, STYLE_CREDITS } from '@/ui/credits'

describe('credits', () => {
  it('has its own entry for every style', () => {
    for (const s of STYLES) expect(STYLE_CREDITS[s.id], s.id).toBeTruthy()
  })
  it('names the makers whose work or look is in a style', () => {
    const names = (id: keyof typeof STYLE_CREDITS) => STYLE_CREDITS[id].who.map((p) => p.name).join(' ')
    for (const n of ['needlemac', 'needledesktop', 'vybora.lyrics']) expect(names('constellation')).toContain(n)
    expect(names('scrawl')).toContain('Bill Bjornstad') // Scrawl opens on the same night sky as Aurora
    expect(names('ipod')).toContain('Poly Haven')
  })
  it('gives every other group its own id', () => {
    const ids = OTHER_CREDITS.map((g) => g.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('shows every group on exactly one page', () => {
    expect(CREDIT_PAGES.flatMap((p) => [...p.of]).sort()).toEqual(OTHER_CREDITS.map((g) => g.id).sort())
  })
  it('writes no dashes and links only over https', () => {
    const all = [...Object.values(STYLE_CREDITS), ...OTHER_CREDITS.map((g) => g.credit)]
    for (const c of all) {
      expect(c.note).not.toMatch(/[\u2013\u2014]/)
      for (const p of c.who) if (p.href) expect(p.href).toMatch(/^https:\/\//)
    }
  })
})
