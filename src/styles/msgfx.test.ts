import { describe, expect, it } from 'vitest'
import { CATS, LEX, LEXICON_SIZE, SCREEN_GAP, VARIANTS, detect, fxFor, planFx, type Cat, type ScreenFx } from './msglex'

const W = (s: string) => s.split(' ').map((text) => ({ text }))
const L = (s: string) => ({ words: W(s) })

describe('lexicon', () => {
  it('is large', () => {
    expect(LEXICON_SIZE).toBeGreaterThanOrEqual(400)
  })
  it('every category has an emoji pool of at least 3', () => {
    for (const c of CATS) expect(LEX[c].e.length, c).toBeGreaterThanOrEqual(3)
  })
  it('has no em dashes', () => {
    expect(JSON.stringify(LEX)).not.toContain('—')
  })
})

describe('phrase matching', () => {
  it('matches multi word phrases across words', () => {
    expect(detect(W('no cap'))?.cat).toBe('lit')
    expect(detect(W('on god'))?.cat).toBe('lit')
    expect(detect(W("let's go"))?.cat).toBe('hype')
    expect(detect(W('I miss you so much'))?.cat).toBe('missing')
  })
  it('ignores punctuation and case inside phrases', () => {
    expect(detect(W('No, CAP!'))?.cat).toBe('lit')
    expect(detect(W('Let’s GO!'))?.cat).toBe('hype')
  })
  it('does not match a phrase when the words are not adjacent', () => {
    expect(detect(W('no way cap'))?.cat).not.toBe('lit')
  })
})

describe('slang', () => {
  it.each([['bussin', 'lit'], ['lit', 'lit'], ['slay', 'vibe'], ['periodt', 'vibe'], ['vibe', 'vibe'], ['lowkey', 'vibe'], ['goat', 'flex'], ['drip', 'flex']])('%s -> %s', (w, cat) => {
    expect(detect(W(`yeah ${w} yeah`))?.cat).toBe(cat)
  })
})

describe('categories', () => {
  const cases: [string, Cat][] = [
    ['I love you', 'love'], ['so happy today', 'joy'], ['tears and sorrow', 'sad'], ['so angry and furious', 'angry'],
    ['scared of the dark', 'fear'], ['alone in an empty room', 'lonely'], ['I miss you', 'missing'],
    ['stacks of cash', 'money'], ['fast cars on the highway', 'car'], ['text my phone', 'phone'], ['put a ring on it', 'ring'],
    ['diamonds everywhere', 'diamond'], ['red roses', 'rose'], ['pour the champagne', 'drink'],
    ['downtown city lights', 'city'], ['sand on the beach', 'beach'], ['in the club', 'club'], ['take me home', 'home'],
    ['angels in heaven', 'heaven'], ['the moon tonight', 'moon'], ['deep blue ocean', 'ocean'], ['a birthday party', 'party'],
    ['dancing dancing', 'dance'], ['running away', 'run'], ['soaring wings', 'fly'], ['crying crying', 'cry'],
    ['one more kiss', 'kiss'], ['call me', 'call'], ['ride or die', 'ride'], ['falling down', 'fall'], ['jump jump jump', 'jump'],
    ['shooting stars', 'stars'], ['laughing hysterical', 'laugh'], ['burning flames', 'fire'], ['a whispered secret', 'secret'], ['sweet dreams', 'sleep'],
  ]
  it.each(cases)('%s -> %s', (line, cat) => {
    expect(detect(W(line))?.cat).toBe(cat)
  })
  it('every category is reachable by its own words', () => {
    for (const c of CATS) {
      const first = LEX[c].w.split(/\s+/).find((w) => detect(W(w))?.cat === c)
      expect(first, c).toBeTruthy()
    }
  })
  it('gives nothing for lines without keywords', () => {
    expect(detect(W('the quick brown fox'))).toBeNull()
    const [fx] = planFx([L('the quick brown fox')])
    expect(fx).toMatchObject({ cat: null, screen: null, bubble: null, tap: null })
  })
  it('shouted lines land loud even with no keyword', () => {
    expect(fxFor(W('STAND HERE')).bubble).toBe('loud')
    expect(fxFor(W('hello there!')).bubble).toBe('loud')
  })
})

const SONG = [
  'I love you', 'dance all night', 'stacks of cash', 'in the club tonight', 'happy birthday party',
  'kiss me', 'hearts forever', 'no cap', 'lets go', 'fly away', 'shooting stars', 'miss you', 'champagne toast',
  'the quick brown fox', 'take me to heaven', 'roses red', 'diamonds shine', 'on the beach', 'city lights', 'cars on the road',
  'celebrate', 'falling in love', 'angels above', 'dreaming of you', 'secret kiss', 'party time', 'love love love', 'dance dance dance',
].map(L)

describe('anti repetition', () => {
  const plan = planFx(SONG)
  it('never repeats a screen effect twice in a row', () => {
    const seq = plan.map((p) => p.screen).filter(Boolean)
    expect(seq.length).toBeGreaterThan(2)
    for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1])
  })
  it('rate limits screen effects', () => {
    const at = plan.map((p, i) => (p.screen ? i : -1)).filter((i) => i >= 0)
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(SCREEN_GAP)
    expect(at.length).toBeLessThanOrEqual(Math.ceil(SONG.length / SCREEN_GAP))
  })
  it('never repeats a bubble effect or emoji back to back', () => {
    for (let i = 1; i < plan.length; i++) {
      if (plan[i].bubble) expect(plan[i].bubble).not.toBe(plan[i - 1].bubble)
      if (plan[i].tap && plan[i - 1].tap) expect(plan[i].tap).not.toBe(plan[i - 1].tap)
    }
  })
  it('rotates through an emoji pool', () => {
    const many = planFx(Array.from({ length: 40 }, () => L('stacks of cash')))
    const seen = new Set(many.map((p) => p.tap).filter(Boolean))
    for (const e of seen) expect(LEX.money.e).toContain(e)
    expect(seen.size).toBe(LEX.money.e.length)
  })
  it('tapbacks come from the matching category pool', () => {
    plan.forEach((p) => { if (p.tap) expect(LEX[p.cat!].e).toContain(p.tap) })
  })
  it('keeps some keyword lines without a reaction', () => {
    const many = planFx(Array.from({ length: 40 }, (_, i) => L(i % 2 ? 'stacks of cash' : 'a birthday party')))
    expect(many.some((p) => !p.tap)).toBe(true)
    expect(many.filter((p) => p.tap).length).toBeGreaterThan(20)
  })
})

describe('determinism', () => {
  it('gives identical plans for identical input', () => {
    expect(planFx(SONG)).toEqual(planFx(SONG.map((l) => ({ words: l.words.map((w) => ({ ...w })) }))))
  })
  it('a line plan does not depend on call order or global state', () => {
    planFx(SONG.slice(5))
    expect(planFx(SONG)).toEqual(planFx(SONG))
  })
  it('detect is stable for a given seed', () => {
    expect(detect(W('love party'), 3)).toEqual(detect(W('love party'), 3))
  })
})

describe('variants', () => {
  // a long song of lines that all trigger the same effect
  const hype = planFx(Array.from({ length: 90 }, (_, i) => L(i % 2 ? 'confetti party' : 'lets go party')))
  it('every screen effect carries an in-range variant', () => {
    for (const p of hype) {
      if (p.screen) expect(p.variant).toBeGreaterThanOrEqual(0), expect(p.variant).toBeLessThan(VARIANTS[p.screen])
      else expect(p.variant).toBe(0)
    }
  })
  it('never repeats a look of the same effect back to back and cycles through all of them', () => {
    const by = new Map<ScreenFx, number[]>()
    for (const p of hype) if (p.screen) by.set(p.screen, [...(by.get(p.screen) ?? []), p.variant])
    for (const [fx, seq] of by) {
      for (let i = 1; i < seq.length; i++) expect(seq[i], fx).not.toBe(seq[i - 1])
      if (seq.length >= VARIANTS[fx]) expect(new Set(seq.slice(0, VARIANTS[fx])).size, fx).toBe(VARIANTS[fx])
    }
  })
  it('uses several different effects across a song', () => {
    expect(new Set(hype.map((p) => p.screen).filter(Boolean)).size).toBeGreaterThanOrEqual(3)
  })
  it('every variant count is coprime with the planner stride of 5', () => {
    for (const [fx, n] of Object.entries(VARIANTS)) expect(n % 5, fx).not.toBe(0)
  })
  it('has at least 17 screen effects', () => {
    expect(Object.keys(VARIANTS).length).toBeGreaterThanOrEqual(17)
  })
  it('every screen effect is reachable from some category', () => {
    const all = new Set(CATS.flatMap((c) => LEX[c].s ?? []))
    expect([...all].sort()).toEqual(Object.keys(VARIANTS).sort())
  })
})

describe('word list hygiene', () => {
  const blocked = ['damn', 'hell', 'drunk', 'vodka', 'tequila', 'whiskey', 'twerk', 'devil', 'curse']
  it('keeps the lexicon family friendly', () => {
    const text = CATS.map((c) => LEX[c].w + ' ' + (LEX[c].p ?? '')).join(' ').split(/[\s,]+/)
    for (const b of blocked) expect(text, b).not.toContain(b)
  })
  it('new categories fire', () => {
    expect(detect(W('neon lights electric'))?.cat).toBe('electric')
    expect(detect(W('bravo bravo'))?.cat).toBe('cheer')
    expect(detect(W('the trophy and the medal'))?.cat).toBe('trophy')
    expect(detect(W('twinkling and shimmering'))?.cat).toBe('sparkle')
    expect(detect(W('let it snow'))?.cat).toBe('winter')
    expect(detect(W('thunder and lightning'))?.cat).toBe('storm')
  })
  it('weather words bring weather', () => {
    expect(LEX.winter.s).toContain('snow')
    expect(LEX.storm.s).toContain('lightning')
    expect(LEX.sad.s).toContain('rain')
    expect(LEX.money.s).toContain('money')
    expect(LEX.stars.s).toEqual(expect.arrayContaining(['meteors', 'galaxy']))
  })
})
