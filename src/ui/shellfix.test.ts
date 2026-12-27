// @ts-expect-error node types aren't part of the app's own type set
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

describe('shell fixes (round 1)', () => {
  it('the coin sticker has no malformed path numbers', () => {
    const svg = read('../../public/stickers/1fa99.svg')
    expect(svg).not.toContain('12.5824-1.93.4791')
  })
  it('the menu grid for .sp-body is scoped to the menu card', () => {
    expect(read('./menu.css')).not.toMatch(/^\.sp-body \{/m)
  })
  it('the palette height leaves room for its top offset', () => {
    const css = read('./command-palette.css')
    expect(css).toContain('100dvh - var(--cp-top)')
    expect(css).toContain('--cp-top: max(min(16vh, 140px)')
  })
})
