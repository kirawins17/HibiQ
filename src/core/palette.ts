import { findArtBox } from './artBox'

/** Album-art palette. Everything returned is already safe to put behind/around light text. */
export type RGB = [number, number, number]

export interface Palette {
  base: string // near-black, tinted by the art; page background
  colors: string[] // 4 ambient colours, darkened for backgrounds
  vivid: string // most saturated colour, brightened, for glow/border/accent
  vivid2: string // second accent for gradients
  text: string // lyric text colour, >= 7:1 against base and >= 4.5:1 against the brightest ambient colour
  dim: string // inactive lyric text
  glow?: [string, string] // the two colours that light the album view's cover; see glowPair
}

export const DEFAULT_PALETTE: Palette = {
  // HibiQ's own red, the Q's: embers over near-black
  base: '#0a0607',
  colors: ['#4a1017', '#2c0a10', '#472110', '#2a1210'],
  vivid: '#ff4654',
  vivid2: '#ff8a4c',
  text: '#f7efe4',
  dim: 'rgba(247,239,228,0.38)',
}

export function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const dlt = max - min
  const s = l > 0.5 ? dlt / (2 - max - min) : dlt / (max + min)
  const h = max === r ? (g - b) / dlt + (g < b ? 6 : 0) : max === g ? (b - r) / dlt + 2 : (r - g) / dlt + 4
  return [h / 6, s, l]
}

export function hslToRgb(h: number, s: number, l: number): RGB {
  if (s === 0) return [l * 255, l * 255, l * 255].map(Math.round) as RGB
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const f = (t: number) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((x) => Math.round(x * 255)) as RGB
}

export const hex = (c: RGB) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')
export const parseHex = (h: string): RGB => {
  const m = h.replace('#', '')
  const n = parseInt(m.length === 3 ? m.replace(/./g, '$&$&') : m, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminance([r, g, b]: RGB) {
  const ch = (v: number) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
}
export function contrast(a: RGB, b: RGB) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** k-means on a 40x40 downsample. Deterministic seeding (spread over luminance) so the same art gives the same palette. */
function kmeans(px: RGB[], k = 6, iters = 8): { c: RGB; n: number }[] {
  const sorted = [...px].sort((a, b) => luminance(a) - luminance(b))
  let cents: RGB[] = Array.from({ length: k }, (_, i) => sorted[Math.floor(((i + 0.5) / k) * sorted.length)])
  let counts = new Array(k).fill(0)
  for (let it = 0; it < iters; it++) {
    const sums = cents.map(() => [0, 0, 0])
    counts = new Array(k).fill(0)
    for (const p of px) {
      let best = 0, bd = Infinity
      for (let j = 0; j < k; j++) {
        const c = cents[j]
        const dd = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2
        if (dd < bd) { bd = dd; best = j }
      }
      sums[best][0] += p[0]; sums[best][1] += p[1]; sums[best][2] += p[2]
      counts[best]++
    }
    cents = cents.map((c, j) => (counts[j] ? (sums[j].map((s) => s / counts[j]) as RGB) : c))
  }
  return cents.map((c, j) => ({ c, n: counts[j] })).filter((x) => x.n > 0)
}

const shade = (c: RGB, l: number, sMin = 0, sMax = 1) => {
  const [h, s] = rgbToHsl(c)
  return hslToRgb(h, Math.min(sMax, Math.max(sMin, s)), l)
}

/** the colour a person would name when asked "what colour is this cover?" */
const HUE_BINS = 36
function accents(px: RGB[]): { a: RGB; b: RGB | null } | null {
  const bins = Array.from({ length: HUE_BINS }, () => ({ w: 0, c: [0, 0, 0] }))
  for (const p of px) {
    const chroma = (Math.max(...p) - Math.min(...p)) / 255
    if (chroma < 0.12) continue
    const [h, s] = rgbToHsl(p)
    // faces are on most covers: muted orange-browns count for little, or every cover comes out tan
    const skin = h > 0.02 && h < 0.125 && chroma < 0.55 && (s < 0.72 || Math.max(...p) < 170)
    const w = chroma * chroma * (skin ? 0.16 : 1)
    const bin = bins[Math.floor(h * HUE_BINS) % HUE_BINS]
    bin.w += w
    for (let i = 0; i < 3; i++) bin.c[i] += p[i] * w
  }
  // neighbouring bins are the same colour to the eye
  const score = bins.map((x, i) => x.w + 0.6 * (bins[(i + 1) % HUE_BINS].w + bins[(i + HUE_BINS - 1) % HUE_BINS].w))
  const top = score.indexOf(Math.max(...score))
  if (score[top] / px.length < 0.0012) return null // black and white art
  const mean = (i: number): RGB => {
    const near = [i, (i + 1) % HUE_BINS, (i + HUE_BINS - 1) % HUE_BINS].map((k) => bins[k])
    const w = near.reduce((t, x) => t + x.w, 0) || 1
    return [0, 1, 2].map((k) => near.reduce((t, x) => t + x.c[k], 0) / w) as RGB
  }
  const apart = (i: number) => Math.min(Math.abs(i - top), HUE_BINS - Math.abs(i - top))
  let second = -1
  for (let i = 0; i < HUE_BINS; i++) if (apart(i) >= 4 && score[i] > score[top] * 0.1 && (second < 0 || score[i] > score[second])) second = i
  return { a: mean(top), b: second < 0 ? null : mean(second) }
}

/** black and white art keeps a silver accent; a made-up pink would not match the cover */
const SILVER: [RGB, RGB] = [[214, 208, 200], [150, 158, 170]]

export const RED_GLOW: [string, string] = ['#ff2b2b', '#b8001f']
/** the edge light while nothing plays: red going over to orange. With a song it is the album's own colours */
export const WAITING_GLOW: [string, string] = ['#ff2b2b', '#ff8a2b']
export const WARM_GLOW: [string, string] = ['#fff0d9', '#d8c3a5']
/**
 * The light around the cover in the album view. A black cover glows red (the owner's rule, and the
 * app's own colour); a pale colourless one glows warm white. Otherwise it is the cover's own colour,
 * lifted so browns and olives read as light and not as mud, and a second one only a short way round
 * the wheel from it: the cover's own second colour when it is that close, else a step towards it.
 */
function glowPair(px: RGB[], a: RGB | null, b: RGB | null): [string, string] {
  const dark = px.filter((p) => Math.max(...p) < 64).length / px.length
  const coloured = px.filter((p) => Math.max(...p) - Math.min(...p) > 46).length / px.length
  const bright = px.reduce((t, p) => t + Math.max(...p), 0) / px.length / 255
  if (!a || (dark > 0.7 && coloured < 0.02)) return bright < 0.5 ? RED_GLOW : WARM_GLOW
  const first = shade(a, 0.6, 0.75)
  const h = rgbToHsl(a)[0] * 360
  // one colour only: orange leans red, blue leans cyan, green leans teal, purple leans pink; never yellow-green
  const turn = b ? ((rgbToHsl(b)[0] * 360 - h + 540) % 360) - 180 : h < 75 || (h > 180 && h < 265) ? -15 : 15
  return [hex(first), hex(shade(rotate(first, Math.abs(turn) <= 70 ? turn : Math.sign(turn) * 28), 0.52, 0.7))]
}

export function paletteFromPixels(px: RGB[]): Palette {
  if (px.length < 16) return DEFAULT_PALETTE
  const clusters = kmeans(px).sort((a, b) => b.n - a.n)
  const acc = accents(px)
  const vividRgb = acc ? shade(acc.a, 0.62, 0.65) : SILVER[0]
  // one-colour art: the second accent is a near neighbour of the first
  const vivid2Rgb = !acc ? SILVER[1] : acc.b ? shade(acc.b, 0.56, 0.55) : shade(rotate(acc.a, 24), 0.56, 0.5)

  // ambient colours: top clusters, darkened to a band where light text always reads
  // (a grey area has no colour of its own, so it takes the accent's instead of a random tint)
  const colors = clusters.slice(0, 4).map((x) => {
    const l = 0.2 + Math.min(0.12, rgbToHsl(x.c)[2] * 0.15)
    const grey = Math.max(...x.c) - Math.min(...x.c) < 26
    return grey ? shade(vividRgb, l * 0.8, acc ? 0.3 : 0, acc ? 0.5 : 0.1) : shade(x.c, l, 0.35, 0.85)
  })
  while (colors.length < 4) colors.push(shade(vividRgb, 0.16))
  const baseRgb = shade(clusters[0].c, 0.045, 0, 0.5)

  // text: warm white tinted slightly toward the vivid hue, verified for contrast
  let text = shade(vividRgb, 0.95, 0, 0.35)
  const brightest = colors.reduce((a, b) => (luminance(a) > luminance(b) ? a : b))
  if (contrast(text, brightest) < 4.5 || contrast(text, baseRgb) < 7) text = [250, 247, 242]
  // last guard: darken any ambient colour that would still sit too close to the text
  for (let i = 0; i < colors.length; i++) {
    let c = colors[i]
    for (let l = rgbToHsl(c)[2]; contrast(text, c) < 4.6 && l > 0.04; l -= 0.02) c = shade(c, l)
    colors[i] = c
  }
  return {
    base: hex(baseRgb),
    colors: colors.map(hex),
    vivid: hex(vividRgb),
    vivid2: hex(vivid2Rgb),
    text: hex(text),
    dim: `rgba(${text.join(',')},0.36)`,
    glow: glowPair(px, acc?.a ?? null, acc?.b ?? null),
  }
}

/** video thumbnails carry black bars: the box inside them, so the bars do not count as the cover */
function insideBars(d: ArrayLike<number>, n: number): [number, number, number, number] {
  const dark = (x: number, y: number) => {
    const i = (y * n + x) * 4
    return d[i] + d[i + 1] + d[i + 2] < 36
  }
  const row = (y: number) => Array.from({ length: n }, (_, x) => x).every((x) => dark(x, y))
  const col = (x: number) => Array.from({ length: n }, (_, y) => y).every((y) => dark(x, y))
  let [x0, y0, x1, y1] = [0, 0, n, n]
  const most = Math.floor(n * 0.3)
  while (y0 < most && row(y0)) y0++
  while (n - y1 < most && row(y1 - 1)) y1--
  while (x0 < most && col(x0)) x0++
  while (n - x1 < most && col(x1 - 1)) x1--
  return [x0, y0, x1, y1]
}

const cache = new Map<string, Palette>()

export function extractPalette(url: string): Promise<Palette> {
  const hit = cache.get(url)
  if (hit) return Promise.resolve(hit)
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = c.height = 40
        const ctx = c.getContext('2d', { willReadFrequently: true })!
        // the player's padding and logo strip are not the cover's colours
        const b = findArtBox(img, url), w = img.naturalWidth, h = img.naturalHeight
        if (b) ctx.drawImage(img, w * b.l, h * b.t, w * (1 - b.l - b.r), h * (1 - b.t - b.b), 0, 0, 40, 40)
        else ctx.drawImage(img, 0, 0, 40, 40)
        const d = ctx.getImageData(0, 0, 40, 40).data
        const px: RGB[] = []
        const [x0, y0, x1, y1] = insideBars(d, 40)
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const i = (y * 40 + x) * 4
          if (d[i + 3] > 200) px.push([d[i], d[i + 1], d[i + 2]])
        }
        const p = paletteFromPixels(px)
        cache.set(url, p)
        resolve(p)
      } catch {
        resolve(DEFAULT_PALETTE) // tainted canvas (no CORS)
      }
    }
    img.onerror = () => resolve(DEFAULT_PALETTE)
    img.src = url
  })
}

/** Placeholder cover from the palette for songs with no artwork anywhere (never a broken image). */
export function coverFallback(p: Palette, seed = ''): string {
  const h = Array.from(seed).reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)
  const cx = 25 + (Math.abs(h) % 50)
  const cy = 25 + (Math.abs(h >> 4) % 50)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs>
<radialGradient id="a" cx="${cx}%" cy="${cy}%" r="75%"><stop offset="0" stop-color="${p.vivid}"/><stop offset=".55" stop-color="${p.vivid2}"/><stop offset="1" stop-color="${p.base}"/></radialGradient></defs>
<rect width="600" height="600" fill="url(#a)"/></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/* ---------------- glow looks and colour harmonies ---------------- */

export const HIBIQ_LOOKS = {
  album: { label: 'Album', a: '', b: '' },
  sunset: { label: 'Sunset', a: '#ff7a4f', b: '#ff3d7a' },
  ice: { label: 'Ice', a: '#8fdcff', b: '#8c9cff' },
  mono: { label: 'Mono', a: '#f2efe9', b: '#9b9690' },
  neon: { label: 'Neon', a: '#3dffb0', b: '#ff2ed1' },
  vapor: { label: 'Vapor', a: '#ff77d4', b: '#3fd4ff' },
} as const
export type GlowLook = keyof typeof HIBIQ_LOOKS | 'custom'

export const HARMONIES = ['source', 'tonal', 'analogous', 'complementary', 'split', 'triadic'] as const
export type Harmony = (typeof HARMONIES)[number]

const rotate = (c: RGB, deg: number, l?: number) => {
  const [h, s, ll] = rgbToHsl(c)
  return hslToRgb((((h * 360 + deg) % 360) + 360) % 360 / 360, s, l ?? ll)
}

/** Second accent from the first, by colour harmony. */
function harmonize(vivid: RGB, h: Harmony): RGB {
  switch (h) {
    case 'tonal': return rotate(vivid, 0, Math.min(0.82, rgbToHsl(vivid)[2] + 0.18))
    case 'analogous': return rotate(vivid, 32)
    case 'complementary': return rotate(vivid, 180)
    case 'split': return rotate(vivid, 150)
    case 'triadic': return rotate(vivid, 120)
    default: return vivid
  }
}

/**
 * Apply a glow look and harmony on top of the album palette. The look sets the accent pair
 * (text glow, edge light, accents together); non-album looks also re-tint the ambient so the
 * whole screen agrees. Text contrast is re-checked afterwards.
 */
export function stylize(p: Palette, look: GlowLook, harmony: Harmony, custom?: { a: string; b: string }): Palette {
  let a = parseHex(p.vivid)
  let b = parseHex(p.vivid2)
  if (look === 'custom' && custom) {
    a = parseHex(custom.a)
    b = parseHex(custom.b)
  } else if (look !== 'album' && look !== 'custom') {
    a = parseHex(HIBIQ_LOOKS[look].a)
    b = parseHex(HIBIQ_LOOKS[look].b)
  }
  if (harmony !== 'source') b = harmonize(a, harmony)
  const recolor = look !== 'album'
  let colors = recolor
    ? [a, b, rotate(a, 18), rotate(b, -18)].map((c) => shade(c, 0.22, 0.35, 0.8))
    : p.colors.map(parseHex)
  const text = parseHex(p.text)
  colors = colors.map((c) => {
    let x = c
    for (let l = rgbToHsl(x)[2]; contrast(text, x) < 4.6 && l > 0.04; l -= 0.02) x = shade(x, l)
    return x
  })
  return { ...p, vivid: hex(a), vivid2: hex(b), colors: colors.map(hex), base: recolor ? hex(shade(a, 0.045, 0, 0.5)) : p.base }
}
