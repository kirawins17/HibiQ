import { contrast, hex, hslToRgb, parseHex, rgbToHsl, type Palette, type RGB } from '@/core/palette'

/**
 * Pigments for Paint's watercolour plates. Each line gets a main wash and a second colour that
 * bleeds into it wet-in-wet, both drawn from the album's hues and their complements, and an ink
 * for the words that always reads on the wash and on bare paper.
 */

export interface Pick {
  wash: string // main pigment, laid down with multiply in many thin glazes
  bleed: string // second pigment that runs into the wash
  ink: string // the words; >= 4.5:1 on `wash` and >= 7:1 on the paper
  family: number // 0-11 hue family of the wash
  source: 'album' | 'complement' | 'split' | 'analogous' | 'accent'
}

export const PAPER = '#f3ede2'
export const FAMILIES = 12
const RECENT = 3 // a wash never repeats a hue family used in the last three plates
const famOf = (h: number) => Math.floor((((h % 1) + 1) % 1) * FAMILIES)
const wrap = (h: number) => ((h % 1) + 1) % 1

/** small seeded random, so a song's colours are repeatable in tests */
export function rng(seed: number) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1
  // a few warm-up steps, so neighbouring seeds do not give neighbouring first values
  for (let i = 0; i < 4; i++) s = (s * 16807) % 2147483647
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}

/** the album's own hues, strongest first, falling back to a warm and a cool when the art is grey */
function albumHues(p: Palette): number[] {
  const hs: number[] = []
  for (const c of [p.vivid, p.vivid2, ...p.colors]) {
    const [h, s, l] = rgbToHsl(parseHex(c))
    if (s > 0.18 && l > 0.08 && !hs.some((x) => Math.abs(((x - h + 1.5) % 1) - 0.5) < 0.04)) hs.push(h)
  }
  return hs.length ? hs : [0.03, 0.58]
}

/** darken until the colour reads on every background given */
function readable(h: number, s: number, l: number, on: [RGB, number][]): RGB {
  let c = hslToRgb(h, s, l)
  for (let i = 0; i < 24 && on.some(([bg, min]) => contrast(c, bg) < min); i++) c = hslToRgb(h, s, (l *= 0.9))
  return c
}

/** pigments are never neon: real watercolours sit in a mid band of chroma and value */
function pigment(h: number, r: () => number): RGB {
  // yellows and greens look sickly if dark; blues and violets look dead if light
  const fam = wrap(h)
  const warmLight = fam > 0.08 && fam < 0.45
  const sat = 0.4 + r() * 0.32
  let l = warmLight ? 0.6 + r() * 0.1 : 0.52 + r() * 0.12
  // blues and violets are lifted until dark ink can still read on them
  while (l < 0.74 && contrast(hslToRgb(fam, sat, l), [0, 0, 0]) < 5.6) l += 0.02
  return hslToRgb(fam, sat, l)
}

export type Picker = () => Pick

export function makePicker(palette: Palette, seed = 1): Picker {
  const r = rng(seed)
  const album = albumHues(palette)
  const paper = parseHex(PAPER)
  const recent: number[] = []
  const last: Pick['source'][] = []
  let ai = Math.floor(r() * album.length)

  return () => {
    for (let attempt = 0; ; attempt++) {
      const roll = r()
      let source: Pick['source'] = roll < 0.48 ? 'album' : roll < 0.62 ? 'complement' : roll < 0.72 ? 'split' : roll < 0.95 ? 'analogous' : 'accent'
      if (source === 'accent' && last.at(-1) === 'accent') source = 'album'
      if (last.length >= 2 && last.at(-1) === source && last.at(-2) === source) source = source === 'album' ? 'analogous' : 'album'
      const base = album[(ai = (ai + 1 + Math.floor(r() * 2)) % album.length)]
      const j = (r() - 0.5) * 0.04
      let h = base + j
      if (source === 'complement') h = base + 0.5 + j
      else if (source === 'split') h = base + (r() < 0.5 ? 5 / 12 : 7 / 12) + j
      else if (source === 'analogous') h = base + (r() < 0.5 ? -1 : 1) * (0.06 + r() * 0.05)
      else if (source === 'accent') h = r()
      let fam = famOf(h)
      if (recent.includes(fam) && attempt < 24) continue
      if (recent.includes(fam)) {
        fam = Array.from({ length: FAMILIES }, (_, d) => (famOf(h) + d) % FAMILIES).find((f) => !recent.includes(f))!
        h = (fam + 0.5) / FAMILIES
      }
      const wash = pigment(h, r)
      // the bleed: a neighbour or the album's own hue, so the two pigments mix rather than fight
      const bh = source === 'album' ? h + (r() < 0.5 ? -1 : 1) * (0.07 + r() * 0.06) : album[Math.floor(r() * album.length)] + (r() - 0.5) * 0.04
      const bleed = pigment(bh, r)
      // ink: a deep pigment (indigo, sepia, oxblood...), from the wash's hue or the album's first hue
      const ih = r() < 0.6 ? h : album[0]
      const ink = readable(wrap(ih), 0.35 + r() * 0.35, 0.22, [[wash, 4.5], [paper, 7]])
      recent.push(fam)
      if (recent.length > RECENT) recent.shift()
      last.push(source)
      if (last.length > 4) last.shift()
      return { wash: hex(wash), bleed: hex(bleed), ink: hex(ink), family: fam, source }
    }
  }
}

/** a plate's pigments for every line of a song; chorus lines all share one, so the refrain returns in the same colour */
export function paintSequence(palette: Palette, chorus: boolean[], seed = 1): Pick[] {
  const next = makePicker(palette, seed)
  let refrain: Pick | null = null
  return chorus.map((c) => (c ? (refrain ??= next()) : next()))
}
