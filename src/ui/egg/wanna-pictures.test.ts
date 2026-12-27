import { describe, expect, it } from 'vitest'
import type { Line } from '@/core/lyrics/types'
import { crawl, CRAWL_STRIDE, STRIDE, walk } from './people'
import { planWanna } from './wannaPlan'
import { WORLD } from './wannaWorld'

// the shape of the real song: its length, when each line starts, and which picture-word each invented line carries
const AT = [29.2, 34.2, 37.8, 42.1, 45.7, 48.7, 53.3, 57.2, 61.9, 68.8, 72.9, 78.5, 84.1, 89.6, 94.5, 97.8, 103.4, 106.7, 109.1, 114.9, 117.4, 120.2, 125, 128.1, 133.1, 136.1, 141.1, 146.2, 154.2, 157.9, 160.1, 163.3, 168.9, 174.4, 179.8, 185, 188.2, 193.9, 197.1, 199.7, 205.3, 207.6, 208.6, 214, 219.7, 225.1, 230.9, 236.6, 242.6, 248.1]
const CHORUS = ['crawl one', 'chorus two', 'chorus three', 'chorus four', 'chorus five', 'chorus six', 'crawl seven']
const REFRAIN = ['it flows a', 'sad to b', 'both know c', 'tomorrow d']
const WORDS = ['cheeks a', 'fear b', 'teeth c', 'sleeve d', 'deep e', 'week f', 'secret g', 'tune h', 'repeat i', 'spill j', ...REFRAIN, ...CHORUS,
  'guts k', 'heart l', 'shuts m', 'simmer n', 'cusp o', 'kiss p', 'feel the same q', 'together r', '', 'wanted to s', ...REFRAIN, ...CHORUS, ...REFRAIN, 'busy t', 'darling u', 'want me crawling v', '']
const real: Line[] = AT.map((s, i) => ({ index: i, start: s * 1000, end: (AT[i + 1] ?? 252) * 1000, text: WORDS[i], words: [], kind: 'main' }))

describe('the pictures of Do I Wanna Know?', () => {
  const cues = planWanna(real, 272_000)
  it('every sung line outside the choruses has the picture its words ask for', () => {
    expect(cues.filter((c) => c.line >= 0 && c.scene !== 'chorus').map((c) => c.scene)).toEqual(['cheeks', 'stuck', 'teeth', 'sleeve', 'deep', 'week', 'secrets', 'tune', 'repeat', 'spill', 'flow', 'leaving', 'pair', 'morning',
      'guts', 'heart', 'clock', 'simmer', 'edge', 'kiss', 'mirror', 'together', 'door', 'flow', 'leaving', 'pair', 'morning', 'flow', 'leaving', 'pair', 'morning', 'busy', 'receiver', 'last'])
  })
  it('a picture that comes back is never the same take, and never follows itself', () => {
    const own = cues.filter((c) => c.scene !== 'chorus'), ids = own.map((c) => `${c.scene} ${c.take}`)
    expect(new Set(ids).size).toBe(ids.length)
    for (let i = 1; i < own.length; i++) expect(own[i].scene).not.toBe(own[i - 1].scene)
  })
  it('without words there is still a story, from the first second to past the last', () => {
    for (const d of [272_000, 0]) {
      const run = planWanna([], d)
      expect(run[0].from).toBe(-Infinity); expect(run.length).toBeGreaterThan(18); expect(run.at(-1)!.scene).toBe('outro'); expect(run.at(-1)!.to).toBeGreaterThan(d)
      for (let i = 1; i < run.length; i++) { expect(run[i].from).toBe(run[i - 1].to); expect(run[i].scene).not.toBe(run[i - 1].scene) }
      expect(new Set(run.map((c) => `${c.scene} ${c.take}`)).size).toBe(run.length)
    }
  })
  it('every picture can be drawn at any moment, in any window, without a wrong number', () => {
    let bad = 0
    const g = new Proxy({}, { get: () => (...a: unknown[]) => { if (a.some((x) => typeof x === 'number' && !Number.isFinite(x))) bad++ }, set: (_o, _k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad++; return true } }) as unknown as CanvasRenderingContext2D
    const pen = { a: 'red', b: 'black', deep: 'brown' }
    for (const [name, draw] of Object.entries(WORLD)) for (const w of [560, 1000, 1778, 2400]) for (let take = 0; take < 4; take++) for (const u of [0, 0.01, 0.35, 0.5, 0.77, 0.9, 1]) for (const still of [false, true]) {
      const at = draw(g, { w, t: 40_000 + u * 4000, s: u * 4000, u, still }, pen, take)
      expect(at.w > 0 && at.h > 0 && at.x >= 0 && at.x <= w, name).toBe(true)
    }
    expect(bad).toBe(0)
  })
})

it('feet and knees do not slide: on the ground they go back exactly as fast as the body goes on', () => {
  for (const [body, stride, ground] of [[walk, STRIDE, 0], [crawl, CRAWL_STRIDE, 1]] as const) for (let i = 0; i < 20; i++) {
    const a = body(i * stride / 20), b = body((i + 0.2) * stride / 20)
    for (const k of ['fa', 'fb'] as const) if (a[k][1] === ground && b[k][1] === ground) expect(a[k][0] - b[k][0]).toBeCloseTo((0.2 * stride * 100) / 20, 3)
  }
})
