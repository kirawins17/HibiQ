import { describe, expect, it } from 'vitest'
import { isRtl, letterPieces } from './textWidth'
import { setLine } from './spiral'
import { plantGarden } from './garden/grow'

const words = (t: string) => t.split(' ').map((text, i) => ({ text, start: i * 300, end: i * 300 + 280 }))
const garden = (t: string) => plantGarden({ line: { words: words(t), text: t, start: 0, end: 5000 }, box: { x: 0, y: 0, w: 700, h: 1000 }, size: 1, seed: 7, lean: false, measure: (s, px) => Array.from(s).length * px * 0.55 })

describe('right to left', () => {
  it('goes by the first letter', () => {
    expect(isRtl('קמר של נייר')).toBe(true)
    expect(isRtl('"قمر من ورق')).toBe(true)
    for (const t of ['paper قمر', 'चाँद', '紙の月', '🌙 12', '']) expect(isRtl(t)).toBe(false)
  })
  it('keeps joined scripts whole', () => expect(letterPieces('נייר')).toEqual(['נייר']))
  it('sets the first word on the right', () => {
    const at = (t: string) => setLine(words(t), 9, (s) => s.length * 0.5).words.map((w) => w.x)
    const he = at('ירח של נייר'), en = at('moon of paper')
    expect(he[0]).toBeGreaterThan(he[1])
    expect(en[0]).toBeLessThan(en[1])
    const row = garden('ירח של').rows[0].words
    if (row.length > 1) expect(row[0].x).toBeGreaterThan(row[1].x)
  })
})

it('a garden row of only emoji or signs does not throw', () => {
  for (const t of ['🌙 lanterns 🎈 float 🌊🌊', '🎵', '... silver', 'silver lanterns ♪']) expect(() => garden(t)).not.toThrow()
})
