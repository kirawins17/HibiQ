/** Whiplash layout and colour logic, kept free of React so it can be unit tested. */
import { heroWord } from '@/core/lyrics/analysis'
import type { Line } from '@/core/lyrics/types'
import { contrast, DEFAULT_PALETTE, hex, hslToRgb, parseHex, rgbToHsl, type Palette, type RGB } from '@/core/palette'
import { FILLER, seeded } from './emphasis'

export type Role = 'tiny' | 'mid' | 'key'
type Ink = 'navy' | 'teal' | 'red'

export interface Tok {
  /** text as displayed (caps, title case or the playful mixed case) */
  text: string
  start: number
  end: number
  role: Role
  ink: Ink
  /** which way it leans as it shoots up into place */
  dir: 1 | -1
  /** a script without italics or caps (Devanagari, CJK): set upright */
  plain: boolean
}

const bare = (w: string) => w.replace(/[^\p{L}\p{N}']/gu, '')
const cased = (s: string) => /[\p{Lu}\p{Ll}]/u.test(s) && s.toLocaleUpperCase() !== s.toLocaleLowerCase()
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
/** longest run of space-less words kept as one token (Japanese phrases arrive one character per word) */
const MAX_RUN = 8
/** never start a token on these (small kana, long vowel mark, closing punctuation) */
const NO_START = /^[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮー、。！？」』）]/u

/** "might" -> "MiGhT": alternate case from an upper first letter */
export const mixedCase = (s: string) => {
  let k = 0
  return [...s].map((c) => (cased(c) ? (k++ % 2 ? c.toLocaleLowerCase() : c.toLocaleUpperCase()) : c)).join('')
}

const title = (s: string) => {
  const i = [...s].findIndex((c) => cased(c))
  if (i < 0) return s
  const a = [...s]
  a[i] = a[i].toLocaleUpperCase()
  return a.join('')
}

/** Splits a line into word tokens and gives each a typographic role, ink and lean. */
export function tokens(line: Line, seed: number): Tok[] {
  // a stretch without word tags arrives as one 'word' with spaces in it: spread it out evenly
  const words = line.words.flatMap((w) => {
    const parts = w.text.trim().split(/\s+/).filter(Boolean)
    if (parts.length <= 1) return parts.length ? [w] : []
    const step = (w.end - w.start) / parts.length
    return parts.map((text, i) => ({ text, start: w.start + step * i, end: w.start + step * (i + 1), sp: i < parts.length - 1 ? true : w.sp }))
  })
  if (!words.length) return []
  const hero = heroWord(words)
  const groups: { text: string; start: number; end: number; from: number; to: number }[] = []
  let cur: (typeof groups)[number] | null = null
  let run = 0
  words.forEach((w, i) => {
    if (!cur) {
      cur = { text: w.text, start: w.start, end: w.end, from: i, to: i }
      run = 1
    } else {
      cur.text += w.text
      cur.end = w.end
      cur.to = i
      run++
    }
    const next = words[i + 1]
    if (w.sp !== false || (run >= MAX_RUN && !NO_START.test(next?.text ?? '')) || !next) {
      groups.push(cur)
      cur = null
    }
  })
  const r = seeded(seed)
  const raw = groups.map((g) => g.text.trim())
  // the hero, else the line's last token: every line gets its red word
  let keyAt = groups.findIndex((g) => hero >= g.from && hero <= g.to)
  if (keyAt < 0) keyAt = groups.length - 1
  const keys = new Set([keyAt])
  // long lines earn a second key: a shout, else the longest remaining content word
  if (groups.length >= 7) {
    let best = -1, score = 6
    raw.forEach((t, i) => {
      const b = bare(t)
      if (keys.has(i) || FILLER.has(b.toLowerCase()) || Math.abs(i - keyAt) < 2) return
      const s = b.length + (cased(b) && b === b.toLocaleUpperCase() && b.length > 1 ? 4 : 0)
      if (s > score) (score = s), (best = i)
    })
    if (best >= 0) keys.add(best)
  }
  // one playful mixed-case word on some lines, never the red key
  const mids = raw.map((_, i) => i).filter((i) => !keys.has(i) && !FILLER.has(bare(raw[i]).toLowerCase()) && cased(raw[i]) && bare(raw[i]).length >= 3 && bare(raw[i]).length <= 8)
  const mixAt = mids.length && r() < 0.3 ? mids[Math.floor(r() * mids.length)] : -1
  let dir: 1 | -1 = r() < 0.5 ? 1 : -1
  return groups.map((g, i) => {
    const t = raw[i]
    const b = bare(t)
    const small = FILLER.has(b.toLowerCase()) || (b.length <= 2 && !CJK.test(b) && groups.length > 1)
    const role: Role = keys.has(i) ? 'key' : small ? 'tiny' : 'mid'
    // the lean alternates mostly, with the odd repeat so it never feels mechanical
    if (r() < 0.72) dir = dir === 1 ? -1 : 1
    let ink: Ink = 'navy'
    if (role === 'key') ink = 'red'
    else if (!cased(t)) ink = r() < 0.25 ? 'teal' : 'navy'
    else if (role === 'tiny') ink = r() < 0.5 ? 'teal' : 'navy'
    else if (r() < 0.16 || i === mixAt) ink = r() < 0.6 ? 'red' : 'navy'
    const text = role === 'key' ? t.toLocaleUpperCase() : i === mixAt ? mixedCase(t) : role === 'mid' ? title(t) : t
    return { text, start: g.start, end: g.end, role, ink, dir, plain: !cased(t) }
  })
}

/** em width of a token at the row's base size (rough; the component measures the real thing) */
export const SIZE: Record<Role, number> = { tiny: 0.5, mid: 0.8, key: 1 }
function tokWidth(t: Tok) {
  let w = 0
  for (const c of t.text) w += CJK.test(c) ? 1 : c === ' ' ? 0.3 : 0.6
  return w * SIZE[t.role] * (t.role === 'key' ? 0.86 : 1) + 0.3
}

/**
 * A line as short rows, the way the reference stacks them: one to three words each, so every row can
 * be set large on its own while the ones before it climb away. Narrow screens take shorter rows.
 */
export function layoutRows(toks: Tok[], aspect: number): number[][] {
  if (!toks.length) return []
  const ws = toks.map(tokWidth)
  const room = aspect < 1 ? 4.4 : 7
  const total = ws.reduce((a, b) => a + b, 0)
  return partition(ws, Math.max(Math.ceil(toks.length / 2.6), Math.ceil(total / room)))
}

/** a row by how long ago it was sung: 0 is the one being sung, the rest climb, shrink and then go */
const CLIMB = [1, 0.62, 0.44] as const

export interface Place { y: number; scale: number; on: boolean }
/**
 * Where each row sits, as offsets from the resting line (px, up is negative), while row `at` is sung.
 * Older rows stack upward by their own shrunken heights and drop out when they would pass `ceiling`
 * (the room above the resting line) or fall off the end of CLIMB. Rows still to come wait below.
 */
export function climb(heights: number[], at: number, ceiling: number, gap: number): Place[] {
  const out: Place[] = heights.map((h) => ({ y: h * 0.7, scale: 1, on: false }))
  let top = 0
  for (let i = Math.min(at, heights.length - 1); i >= 0; i--) {
    const age = at - i
    const scale = CLIMB[age] ?? CLIMB[CLIMB.length - 1]
    const h = heights[i] * scale
    const y = age === 0 ? 0 : top - gap - h / 2
    const edge = y - h / 2
    const on = age < CLIMB.length && (age === 0 || -edge <= ceiling)
    out[i] = { y, scale, on }
    top = edge
  }
  return out
}

/** Splits tokens into `rows` contiguous rows, keeping the widest row as narrow as possible. */
export function partition(widths: number[], rows: number): number[][] {
  const n = widths.length
  rows = Math.max(1, Math.min(rows, n))
  const pre = [0]
  for (const w of widths) pre.push(pre[pre.length - 1] + w)
  const cost = Array.from({ length: rows + 1 }, () => new Array<number>(n + 1).fill(Infinity))
  const cut = Array.from({ length: rows + 1 }, () => new Array<number>(n + 1).fill(0))
  cost[0][0] = 0
  for (let k = 1; k <= rows; k++)
    for (let j = k; j <= n; j++)
      for (let i = k - 1; i < j; i++) {
        const c = Math.max(cost[k - 1][i], pre[j] - pre[i])
        if (c < cost[k][j]) (cost[k][j] = c), (cut[k][j] = i)
      }
  const out: number[][] = []
  let j = n
  for (let k = rows; k > 0; k--) {
    const i = cut[k][j]
    out.unshift(Array.from({ length: j - i }, (_, x) => i + x))
    j = i
  }
  return out
}

export interface Inks {
  /** the key word's colour: red where it contrasts with the album, otherwise the far side of the wheel */
  red: string
  navy: string
  teal: string
  /** the lit screen: hot centre, body, falloff, edge */
  hot: string
  body: string
  fall: string
  edge: string
  /** the darkest part of the screen a word can sit on; every ink is checked against this one too */
  under: string
}

const LAVENDER = 257 / 360
const turn = (h: number) => ((h % 1) + 1) % 1
/** distance between two hues, 0 to 0.5 of the wheel */
export const apart = (a: number, b: number) => Math.abs(((a - b + 1.5) % 1) - 0.5)
const rgb = (h: number, s: number, l: number) => hslToRgb(turn(h), s, l)
const mk = (h: number, s: number, l: number) => hex(rgb(h, s, l))
/** darkens an ink until it reads at `min`:1 on every colour it can land on */
function deepen(h: number, s: number, l: number, on: RGB[], min: number) {
  while (l > 0.03 && on.some((b) => contrast(rgb(h, s, l), b) < min)) l -= 0.01
  return mk(h, s, Math.max(0.03, l))
}

/** inks for the key and the connectors, in order of preference: red and teal first, as in the reference */
const KEYS = [0.975, 0.62, 0.8]
const SECONDS = [0.46, 0.62, 0.82]
/** at least this far round the wheel from the screen, so a word never wears the cover's own colour */
export const FAR = 0.2

/**
 * The lit display takes its colour from the album; the words never do. The screen is the cover's hue
 * as a pale light, and the three inks are picked from the far side of the wheel: a red key where the
 * cover is not red itself, then blue or violet, with a second ink that differs from both.
 * Without a cover colour it is the reference's lavender, with red, near-black and teal.
 */
export function inks(p: Palette, accent?: string): Inks {
  const [vh, vs] = /^#[0-9a-f]{6}$/i.test(p.vivid) ? rgbToHsl(parseHex(p.vivid)) : [LAVENDER, 0]
  const neutral = vs < 0.25 || p.vivid === DEFAULT_PALETTE.vivid
  const h = neutral ? LAVENDER : vh
  const s = neutral ? 0.66 : Math.min(0.74, 0.42 + vs * 0.34)
  const body = mk(h, s, 0.8), fall = mk(h, s * 0.85, 0.62)
  const a = parseHex(body), b = parseHex(fall)
  const under = hex([0, 1, 2].map((i) => Math.round((a[i] + b[i]) / 2)) as unknown as RGB)
  const on = [a, parseHex(under)]
  const far = (list: number[], from: number[]) =>
    list.find((k) => from.every((f) => apart(k, f) >= FAR)) ?? [...list].sort((x, y) => Math.min(...from.map((f) => apart(y, f))) - Math.min(...from.map((f) => apart(x, f))))[0]
  let key = far(KEYS, [h]), ks = 0.8
  if (accent && /^#[0-9a-f]{6}$/i.test(accent)) {
    const [ah, as] = rgbToHsl(parseHex(accent))
    if (as > 0.2) (key = ah), (ks = Math.max(0.6, as))
  }
  return {
    hot: mk(h, 1, 0.965), body, fall, under,
    edge: mk(h, 0.7, 0.07),
    red: deepen(key, ks, 0.4, on, 4.5),
    navy: deepen(h, 0.45, 0.14, on, 7),
    teal: deepen(far(SECONDS, [h, key]), 0.8, 0.34, on, 4.5),
  }
}

/** the colour sets to pick from; with none of them the screen follows the album (`inks`) */
export const WHIPLASH_SETS: { id: string; name: string; inks: Omit<Inks, 'under'>; sky?: [string, string, string] }[] = [
  { id: 'rave', name: 'Rave', inks: { hot: '#1d2309', body: '#11140a', fall: '#0a0c06', edge: '#030402', red: '#c8ff1f', navy: '#f4f7e8', teal: '#ff6a45' } },
  { id: 'stage', name: 'Stage red', inks: { hot: '#c01c0a', body: '#b31506', fall: '#8f0d03', edge: '#1c0201', red: '#ffe14a', navy: '#fff3e4', teal: '#ffdccf' } },
  { id: 'lemon', name: 'Lemon', inks: { hot: '#fffbe0', body: '#ffe14a', fall: '#f2c21a', edge: '#241a00', red: '#b50f19', navy: '#17130a', teal: '#1d48a8' } },
  { id: 'ocean', name: 'Ocean', inks: { hot: '#e6fbff', body: '#8fd8ee', fall: '#5cb4d4', edge: '#03141c', red: '#930c21', navy: '#06202b', teal: '#43248f' } },
  { id: 'mint', name: 'Mint', inks: { hot: '#f0fff6', body: '#a5ecc4', fall: '#6cc79a', edge: '#04170d', red: '#a01152', navy: '#0a2216', teal: '#2a3a9c' } },
  { id: 'midnight', name: 'Midnight', inks: { hot: '#22326a', body: '#101a40', fall: '#0a1029', edge: '#03050f', red: '#ff8573', navy: '#f4f6ff', teal: '#8fd0ff' } },
  { id: 'sunset', name: 'Sunset', inks: { hot: '#fff0dc', body: '#ffb37c', fall: '#f0855a', edge: '#230a05', red: '#820c36', navy: '#2a0d12', teal: '#342278' } },
  { id: 'mono', name: 'Mono', inks: { hot: '#ffffff', body: '#ececec', fall: '#c4c4c4', edge: '#0a0a0a', red: '#000000', navy: '#2e2e2e', teal: '#545454' } },
  // gradients: three colours flow over the whole screen, and every word reads on each of them
  { id: 'dusk', name: 'Dusk', sky: ['#2b1058', '#8a1a5e', '#b0341c'], inks: { hot: '#7a1f5a', body: '#661a5c', fall: '#8a2440', edge: '#12031d', red: '#ffe45c', navy: '#fff4ea', teal: '#ffd3df' } },
  { id: 'aurora', name: 'Aurora', sky: ['#0a2a4a', '#0d5a5c', '#4a1d7c'], inks: { hot: '#145a68', body: '#0f4458', fall: '#2c2f68', edge: '#040b18', red: '#8dffcf', navy: '#f2fbff', teal: '#ffc7f2' } },
  { id: 'ember', name: 'Ember', sky: ['#14060b', '#5c1020', '#8f3208'], inks: { hot: '#6a1a18', body: '#4c1119', fall: '#6e2212', edge: '#0a0204', red: '#ffc247', navy: '#fff1e6', teal: '#ffb9c6' } },
  { id: 'candy', name: 'Candy', sky: ['#ffc4e2', '#cdbcff', '#a6ecff'], inks: { hot: '#f4e6ff', body: '#dcc8ff', fall: '#bfd6ff', edge: '#170a26', red: '#a3103f', navy: '#1f1033', teal: '#33269e' } },
  { id: 'citrus', name: 'Citrus', sky: ['#fff08f', '#ffc561', '#ff9f8a'], inks: { hot: '#fff3cf', body: '#ffd884', fall: '#ffb685', edge: '#241004', red: '#840f2c', navy: '#24130a', teal: '#173679' } },
  { id: 'lagoon', name: 'Lagoon', sky: ['#b4ffe4', '#74dcff', '#a9b8ff'], inks: { hot: '#e2fbff', body: '#a0ebf6', fall: '#95cdfb', edge: '#031220', red: '#8f0d3e', navy: '#061f33', teal: '#421a92' } },
]

export interface Pose { x: number; y: number; rot: number; k: number; blur: number; op: number }

/**
 * Samples a motion into linear keyframes for two nested boxes: the outer one moves and stretches K
 * times on y under the blur, the inner one squeezes the type back by 1/K. Sampling keeps k x 1/k
 * exact at every keyframe, so the type keeps its height while the blur smears along y only: the
 * words streak the way they travel, which is up.
 */
function sampled(n: number, f: (p: number) => Pose) {
  const outer: Keyframe[] = []
  const inner: Keyframe[] = []
  for (let i = 0; i <= n; i++) {
    const p = i / n
    const q = f(p)
    outer.push({
      offset: p,
      transform: `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) rotate(${q.rot.toFixed(2)}deg) scaleY(${q.k.toFixed(3)})`,
      filter: `blur(${Math.max(0, q.blur).toFixed(2)}px)`,
      opacity: Math.max(0, Math.min(1, q.op)),
    })
    inner.push({ offset: p, transform: `scaleY(${(1 / q.k).toFixed(4)})` })
  }
  return { outer, inner }
}

/** a word shooting up into its place from `dy` px below: it arrives fast and streaked, then stops dead */
export function riseIn(dy: number, lean: number, K: number, blur: number) {
  return sampled(12, (p) => {
    const left = (1 - p) ** 3, v = (1 - p) ** 2
    return { x: 0, y: dy * left, rot: lean * left, k: 1 + (K - 1) * v, blur: blur * v, op: p / 0.16 }
  })
}

/** a finished line shooting on up by `dy` px, streaking more the faster it goes */
export function riseOut(dy: number, lean: number, K: number, blur: number) {
  return sampled(8, (p) => ({ x: 0, y: -dy * p ** 2.2, rot: lean * p, k: 1 + (K - 1) * p ** 1.5, blur: blur * p ** 1.2, op: 1 - p ** 3 }))
}
