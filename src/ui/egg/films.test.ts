import { describe, expect, it } from 'vitest'
import type { Line } from '@/core/lyrics/types'
import { sungEnd } from './filmKit'
import { CLIPS } from './dooronClips'
import { FADE, PICTURES, planFilm, themeOf, type Theme, outOf, wordsIn } from './dooronPlan'
import { chorusSpans, planWanna, sceneOf } from './wannaPlan'

// invented lines: only the words the pictures listen for are real
const song = (texts: string[], step = 4000, from = 16_000): Line[] => texts.map((text, i) => ({ index: i, start: from + i * step, end: from + (i + 1) * step, text, words: [], kind: 'main' }))

// one invented line for each thought
const SAYS: Record<Theme, string> = {
  far: 'dooron stand the lamps', watch: 'vekhaan the window', you: 'kahaan tu', me: 'kahaan main', seen: 'a nazar on the stairs', worthy: 'laayak of the moon', near: 'kol the bridge', come: 'aan de the boat',
  tries: 'every jatan of the tide', poison: 'zehar in the cup', thought: 'ishq and then soch', heart: 'dil on the table, dil in the bag', greed: 'laalach of the market', love: 'ishq in the rain', practise: 'sochoon on the train',
  poem: 'shayari in the lift', meets: 'vekhegi the coat', earth: 'mitti here, pari there', lost: 'ishq in the galiyaan', hope: 'one aas, one candle', more: 'something else',
}
const REFRAIN: Theme[] = ['far', 'watch', 'you', 'me']
const near: Theme[] = ['near', 'come', 'tries', 'love']
const story: Theme[] = ['practise', 'poem', 'practise', 'poem', 'meets', 'earth', 'lost', 'hope']
/** a song in the shape of a real one: runs of lines, [first second, seconds a line, thoughts] */
const shape = (runs: [number, number, Theme[]][], end: number): Line[] => {
  const at = runs.flatMap(([from, step, ts]) => ts.map((t, i) => ({ t, start: (from + i * step) * 1000 })))
  return at.map(({ t, start }, i) => ({ index: i, start, end: at[i + 1]?.start ?? end * 1000, text: SAYS[t], words: [], kind: 'main' }))
}
const REAL: Record<string, { lines: Line[]; secs: number }> = {
  'the album, 38 lines': { secs: 216, lines: shape([[15.7, 3.8, [...REFRAIN, ...REFRAIN]], [46.1, 1.9, ['seen', 'seen', 'worthy', 'worthy', ...near]], [61.5, 3.7, REFRAIN], [102.9, 3.8, story], [137.2, 1.9, near], [144.7, 3.7, REFRAIN], [159.9, 3.45, REFRAIN]], 216) },
  'the album, lines in pairs': { secs: 215, lines: shape([[15.9, 7.6, ['far', 'you', 'far', 'you']], [46.3, 3.8, ['seen', 'worthy', 'near', 'tries']], [61.5, 7.2, ['far', 'you']], [103, 3.8, story], [137.1, 3.8, ['near', 'tries']], [144.8, 7.5, ['far', 'you', 'far', 'you']]], 215) },
  'unplugged, 32 lines': { secs: 332, lines: shape([[36, 8, ['far', 'you', 'far', 'you']], [68, 4, ['seen', 'worthy', 'near', 'tries']], [84, 8, ['far', 'you']], [104.9, 5.9, ['poison', 'thought', 'heart', 'greed']], [156, 4.5, story], [196, 4.1, ['near', 'tries']], [204.2, 7.9, ['far', 'you', 'far', 'you']], [267.3, 7.9, ['far', 'you', 'seen', 'worthy']]], 332) },
  'words from the first second': { secs: 216, lines: shape([[0, 4, [...REFRAIN, ...near, ...story, ...REFRAIN]]], 216) },
  'no words': { secs: 216, lines: [] },
}

describe('the Dooron Dooron film', () => {
  it('knows what a line is about, in any of its scripts', () => {
    for (const [t, text] of Object.entries(SAYS)) expect(themeOf(text), text).toBe(t)
    expect(['ਦੂਰੋਂ lamp', 'ਵੇਖਾਂ lamp', 'ਕਹਾਂ ਤੂੰ', 'ਕਹਾਂ ਮੈਂ', 'ਜ਼ਹਿਰ lamp', 'ਇਸ਼ਕ lamp ਸੋਚ', 'ਦਿਲ lamp ਦਿਲ ਲਾਲਚ', 'ਲਾਲਚ lamp', 'ਇਸ਼ਕ ਗਲੀਆਂ', 'ਮਿੱਟੀ lamp', 'ਵੇਖੇਗੀ lamp', 'ਸ਼ਾਇਰੀ lamp', 'ਆਸ lamp'].map(themeOf))
      .toEqual(['far', 'watch', 'you', 'me', 'poison', 'thought', 'heart', 'greed', 'lost', 'earth', 'meets', 'poem', 'hope'])
    expect(['दूरों lamp', 'कहां तू', 'कहां मैं', 'ज़हर lamp', 'जहर lamp', 'इश्क़ lamp सोच', 'दिल lamp दिल लालच', 'लालच lamp', 'इश्क़ गलियों', 'मिट्टी lamp', 'नज़र lamp', 'लायक lamp', 'जतन lamp'].map(themeOf))
      .toEqual(['far', 'you', 'me', 'poison', 'poison', 'thought', 'heart', 'greed', 'lost', 'earth', 'seen', 'worthy', 'tries'])
  })
  for (const [name, { lines, secs }] of Object.entries(REAL)) describe(name, () => {
    const p = planFilm(lines, secs * 1000)
    const parts = p.shots.map((s) => {
      const c = CLIPS[s.take]; const from = Math.max(0, s.from)
      const play = Math.min(c.secs - s.skip / 1000, ((Math.min(s.to, secs * 1000) - from + FADE) / 1000) * s.rate)
      return { s, c, play, from }
    })
    it('never shows the same moment twice', () => {
      const seen = parts.flatMap(({ s, c, play }) => c.raw.map(([id, a, b]) => ({ id, a: a + ((b - a) * s.skip) / 1000 / c.secs, b: a + ((b - a) * (s.skip / 1000 + play)) / c.secs, take: s.take })))
      for (const [i, x] of seen.entries()) for (const y of seen.slice(i + 1)) expect(x.id === y.id && x.a < y.b - 0.02 && y.a < x.b - 0.02, `${x.take} ${y.take} ${x.id}`).toBe(false)
    })
    it('never holds a picture longer than its clip moves, nor plays one too slowly', () => {
      for (const { s, c, from } of parts.slice(0, -1)) {
        expect(s.skip / 1000 + ((s.to - from) / 1000) * s.rate, s.take).toBeLessThanOrEqual(c.secs)
        expect(s.rate).toBeGreaterThan(0.75)
      }
      const end = parts[parts.length - 1]
      expect(secs - end.from / 1000).toBeLessThanOrEqual(CLIPS[end.s.take].secs)
    })
    it('leaves no hole, and no picture is only a flash', () => {
      expect(p.shots[0].from).toBe(-Infinity)
      for (let i = 1; i < p.shots.length; i++) expect(p.shots[i].from).toBeCloseTo(p.shots[i - 1].to, 3)
      expect(p.shots[p.shots.length - 1].to).toBe(Infinity)
      for (const { s, from } of parts) expect(s.to - from, s.take).toBeGreaterThan(1900)
    })
    it('gives every line its words and a picture that means it, and ends on light', () => {
      expect(p.cues.map((c) => c.line)).toEqual(lines.map((l) => l.index))
      for (const c of p.cues.slice(0, -1)) {
        const on = p.shots.filter((s) => s.from < c.to - 1 && s.to > c.from + 1).map((s) => s.take)
        const pair = { watch: 'far', you: 'me', me: 'you', // where are you, where am I: one thought, often one line
           come: 'near', love: 'tries' }[c.theme as string] as Theme | undefined
        const mine = [...PICTURES[c.theme], ...(pair ? PICTURES[pair] : [])] as string[]
        expect(on.some((x) => mine.includes(x)), `${c.line} ${c.theme}: ${on}`).toBe(true)
      }
      if (lines.length) { expect(p.cues[p.cues.length - 1].words).toBe('light'); expect(p.shots.find((s) => s.from >= p.cues[p.cues.length - 1].from - 1)!.take).toBe('light') }
    })
  })
  it('tells the poison in pictures when no line says it', () => {
    const takes = planFilm(REAL['the album, 38 lines'].lines, 216_000).shots.map((s) => s.take)
    expect(takes).toEqual(expect.arrayContaining(['offer', 'heart', 'price', 'brow']))
  })
  it('begins quietly, then the post, then the title, before the first word', () => {
    const p = planFilm(REAL['the album, 38 lines'].lines, 216_000)
    expect(p.quiet).toBeGreaterThan(3500); expect(p.post).toBeGreaterThan(p.quiet + 3000); expect(p.dive).toBeGreaterThan(p.post); expect(p.titleEnd).toBeGreaterThan(p.dive + 3000)
    expect(p.titleEnd).toBeLessThanOrEqual(p.first)
  })
})

describe('the Do I Wanna Know? film', () => {
  const chorus = ['crawling under the fence', 'a phone in the hall', 'always the blue door', 'maybe it rains', 'crawling past the gate']
  const lines = song(['colour in the lamp', 'aces on the table', ...chorus, 'have you the guts', 'sad to say it', 'sad to say it', ...chorus, 'do you want me crawling'])
  const cues = planWanna(lines, 120_000)
  it('keeps the choruses for the pictures after hamza.isht', () => {
    expect(chorusSpans(lines)).toEqual([[2, 6], [10, 14]])
    expect(cues.filter((c) => c.scene === 'chorus')).toHaveLength(2)
  })
  it('gives every other line a picture of its own', () => {
    const own = cues.filter((c) => c.scene !== 'chorus')
    expect(new Set(own.map((c) => `${c.scene} ${c.take}`)).size).toBe(own.length)
    expect(own.filter((c) => c.line >= 0).map((c) => c.line)).toEqual([0, 1, 7, 8, 9, 15])
  })
  it('runs from the first second to past the last', () => {
    expect(cues[0].from).toBe(-Infinity)
    for (let i = 1; i < cues.length; i++) expect(cues[i].from).toBeCloseTo(cues[i - 1].to, 5)
    expect(cues[cues.length - 1].to).toBeGreaterThan(120_000)
  })
  it('falls back to the road for a line it does not know', () => expect(sceneOf('entirely new words')).toBe('road'))
})

it('a line is over when it has been sung, not when the next one starts', () => expect(sungEnd(song(['two words'], 30_000)[0]) - 16_000).toBeLessThan(4000))

describe('Dooron Dooron, words in time to be read', () => {
  const line = { index: 0, start: 10_250, end: 12_000, text: 'paper boats float', words: [], kind: 'main' } as unknown as Parameters<typeof wordsIn>[0]
  it('draws guessed words together so the last one stands before the line goes', () => {
    const cue = { from: 10_000, to: 12_000 }
    const ws = wordsIn(line, cue)
    expect(ws.map((w) => w.text)).toEqual(['paper', 'boats', 'float'])
    expect(ws[0].start).toBe(line.start)
    expect(cue.to - outOf(cue) - ws[2].start - 420).toBeGreaterThanOrEqual(700)
  })
  it('leaves the times the lyrics give', () => {
    const words = [{ text: 'paper', start: 10_300, end: 10_900 }, { text: 'boats', start: 11_700, end: 11_950 }]
    expect(wordsIn({ ...line, words } as typeof line, { from: 10_000, to: 12_000 }).map((w) => w.start)).toEqual([10_300, 11_700])
  })
})
