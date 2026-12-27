import { clamp, lerp, type G } from './filmKit'

/**
 * The two people of the Do I Wanna Know? pictures: flat cut-outs with joints. A body is a handful of numbers (where
 * the hip, the hands and the feet are), elbows and knees follow from them, so any two bodies can be blended. All of it
 * is in a space where a standing person is 100 high, y up, the ground at 0.
 */
type P = [number, number]
export interface Body { x: number; hip: number; lean: number; nod: number; /** half the shoulders: about 2 seen from the side, 8 from the front */ w: number; /** 0 from the front or the back, 1 from the side */ face: number
  fa: P; fb: P; ha: P; hb: P; /** heel up, in turns of the foot */ pa: number; pb: number; /** which way elbows and knees bend: 1 forward */ ea: number; eb: number; ka: number; kb: number }
export type Who = 'him' | 'her'

const base: Body = { x: 0, hip: 50, lean: 0, nod: 0, w: 8, face: 0, fa: [-5.5, 0], fb: [5.5, 0], ha: [-13, 45], hb: [13, 45], pa: 0, pb: 0, ea: -0.5, eb: 0.5, ka: -0.2, kb: 0.2 }
const side: Body = { ...base, w: 2, face: 1, fa: [-4, 0], fb: [5, 0], ha: [-3, 46], hb: [5, 46], ea: -1, eb: -1, ka: 1, kb: 1 }
export const STAND = base
export const SIDE = side
/** on a seat 26 high, hands on the knees */
export const SIT: Body = { ...side, hip: 27, lean: 0.12, fa: [19, 0], fb: [25, 0], ha: [17, 31], hb: [21, 31] }
export const SLUMP: Body = { ...SIT, lean: 0.42, nod: 0.55, ha: [18, 24], hb: [24, 27] }
export const REACH: Body = { ...side, hip: 44, lean: 0.26, nod: -0.1, fa: [-19, 0], fb: [13, 0], pa: 0.7, ha: [30, 73], hb: [39, 80] }
export const PUSH: Body = { ...REACH, lean: 0.42, ha: [36, 66], hb: [38, 72] }
/** hands in the pockets, looking down */
export const SHY: Body = { ...side, lean: 0.06, nod: 0.45, ha: [2, 49], hb: [6, 49] }
/** flat on the back once it is turned a quarter: one knee up, an arm under the head */
export const LIE: Body = { ...side, fa: [4, 1], fb: [6, 14], ha: [-9, 84], hb: [7, 60], ea: 1 }
export const CHEER: Body = { ...base, ha: [-19, 104], hb: [19, 104], ea: 0.5, eb: -0.5 }

export const blend = (a: Body, b: Body, k: number): Body => {
  const out = { ...a } as unknown as Record<string, number | P>
  for (const key of Object.keys(a) as (keyof Body)[]) { const [p, q] = [a[key], b[key]]; out[key] = Array.isArray(p) ? [lerp(p[0], (q as P)[0], k), lerp(p[1], (q as P)[1], k)] : lerp(p as number, q as number, k) }
  return out as unknown as Body
}
const add = (p: P, x: number, y: number): P => [p[0] + x, p[1] + y]
/** breathing and a slow shift of the weight, for anyone who stands or sits still */
export const alive = (b: Body, t: number, k = 1): Body => {
  const br = Math.sin(t / 620) * k, sh = Math.sin(t / 1700) * k
  return { ...b, x: b.x + sh * 0.9, hip: b.hip - Math.abs(sh) * 0.25, lean: b.lean + br * 0.012, nod: b.nod + 0.05 * Math.sin(t / 1100) * k, ha: add(b.ha, sh * 0.8, br * 0.7), hb: add(b.hb, sh * 0.8, br * 0.7) }
}

/** the length of two steps, as a share of the person's height: on the ground a foot moves back exactly as fast as the body goes on */
export const STRIDE = 0.74
const frac = (x: number) => x - Math.floor(x)
/** a walk by the way covered (`d`, in heights), so feet never slide; negative goes backwards */
export function walk(d: number, o: { lean?: number; nod?: number; swing?: number } = {}): Body {
  const L = STRIDE * 100, stand = 0.6, reach = (L * stand) / 2, p = frac(d / STRIDE), s = o.swing ?? 1
  const foot = (q: number): [P, number] => {
    if (q < stand) { const k = q / stand; return [[lerp(reach, -reach, k), 0], k > 0.7 ? ((k - 0.7) / 0.3) * 0.75 : k < 0.12 ? -0.3 * (1 - k / 0.12) : 0] }
    const k = (q - stand) / (1 - stand), e = k * k * (3 - 2 * k)
    return [[lerp(-reach, reach, e), 8.5 * Math.sin(Math.PI * k) * (1 - 0.35 * k)], lerp(0.75, -0.3, e)]
  }
  const [fa, pa] = foot(p), [fb, pb] = foot(frac(p + 0.5)), sw = Math.cos(p * Math.PI * 2) * s
  const lean = 0.07 + (o.lean ?? 0), sx = 30 * Math.sin(lean)
  return { ...side, hip: 48.2 + 1.2 * Math.cos(p * Math.PI * 4 + 0.5), lean, nod: o.nod ?? 0, fa, fb, pa, pb, ha: [sx - 14 * sw, 48.5 + 3 * Math.abs(sw)], hb: [sx + 14 * sw, 48.5 + 3 * Math.abs(sw)], ea: -0.8, eb: -0.8 }
}
/** walking away from us or towards us: the feet come up in turn and the weight goes from side to side */
export function away(d: number): Body {
  const a = Math.sin((d / STRIDE) * Math.PI * 2)
  return { ...base, x: a * 1.6, w: 7.4, hip: 49.4 + Math.abs(a) * 0.8, lean: a * 0.03, fa: [-4.5, Math.max(0, a) * 7], fb: [4.5, Math.max(0, -a) * 7], ha: [-12.5 - a, 46 + a * 4], hb: [12.5 - a, 46 - a * 4] }
}
/** on hands and knees, by the way covered */
export const CRAWL_STRIDE = 0.44
export function crawl(d: number, nod = -0.75): Body {
  const L = CRAWL_STRIDE * 100, stand = 0.64, reach = (L * stand) / 2, p = frac(d / CRAWL_STRIDE)
  const at = (q: number, lift: number): P => { if (q < stand) return [lerp(reach, -reach, q / stand), 0]; const k = (q - stand) / (1 - stand), e = k * k * (3 - 2 * k); return [lerp(-reach, reach, e), lift * Math.sin(Math.PI * k)] }
  const roll = Math.sin(p * Math.PI * 4) * 0.7, hip = 25 + roll, lean = 1.32 + 0.03 * Math.sin(p * Math.PI * 2)
  const ka = at(p, 2.5), kb = at(frac(p + 0.5), 2.5), ha = at(frac(p + 0.56), 6), hb = at(frac(p + 0.06), 6), sx = -15 + 29 * Math.sin(lean)
  return { ...side, x: -15, hip, lean, nod, fa: [ka[0] - 22, 1 + ka[1]], fb: [kb[0] - 22, 1 + kb[1]], pa: 1.4, pb: 1.4, ha: [sx + ha[0] + 1, 1 + ha[1]], hb: [sx + hb[0] + 4, 1 + hb[1]] }
}
/** nothing under the feet: arms and legs row through the air (or the water, slower) */
export const fall = (t: number, speed = 1): Body => {
  const s = (o: number) => Math.sin((t / 420) * speed + o)
  return { ...side, w: 5, face: 0.6, lean: 0.15 * s(0), nod: 0.2 * s(1), fa: [-15 + 6 * s(2), 12 + 5 * s(0.4)], fb: [17 + 5 * s(4), 20 + 7 * s(1.4)], ha: [-24 + 4 * s(1), 92 + 9 * s(3)], hb: [25 + 4 * s(5), 88 + 10 * s(0)], ea: 1, eb: 1 }
}

// ---------- drawing ----------
/** where the bend of a two-part limb is; a target out of reach is pulled in */
function bend(p: P, q: P, l: number, dir: number): [P, P] {
  let dx = q[0] - p[0], dy = q[1] - p[1]
  const d = Math.hypot(dx, dy) || 1, m = Math.min(d, l * 1.995)
  dx /= d; dy /= d
  const h = Math.sqrt(Math.max(0, l * l - (m * m) / 4)) * clamp(dir, -1, 1)
  return [[p[0] + (dx * m) / 2 - dy * h, p[1] + (dy * m) / 2 + dx * h], [p[0] + dx * m, p[1] + dy * m]]
}
/** a part that gets thinner: two circles and what is between them */
function part(g: G, a: P, b: P, r1: number, r2: number) {
  const n = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2
  g.moveTo(a[0] + Math.cos(n) * r1, a[1] + Math.sin(n) * r1)
  g.arc(a[0], a[1], r1, n, n + Math.PI); g.arc(b[0], b[1], r2, n + Math.PI, n + Math.PI * 2); g.closePath()
}

export interface Look { flip?: boolean; turn?: number; who?: Who; /** the colour behind: a hairline of it keeps the near arm apart from the coat */ cut?: string; /** hair and hem blow back */ wind?: number }
/** a person standing on (x, y), `h` high */
export function person(g: G, b: Body, x: number, y: number, h: number, color: string, o: Look = {}) {
  const her = o.who === 'her', wind = o.wind ?? 0, side2 = b.w * 0.42
  g.save()
  g.translate(x, y); g.rotate(o.turn ?? 0); g.scale((h / 100) * (o.flip ? -1 : 1), -h / 100)
  g.fillStyle = color; g.strokeStyle = color; g.lineJoin = 'round'; g.lineCap = 'round'
  const hip: P = [b.x, b.hip], [sn, cs] = [Math.sin(b.lean), Math.cos(b.lean)]
  /** a place on the trunk: `s` up from the hip, `n` across it */
  const on = (s: number, n: number): P => [hip[0] + sn * s + cs * n, hip[1] + cs * s - sn * n]
  const sa = on(28.5, -b.w), sb = on(28.5, b.w), la = on(0, -side2), lb = on(0, side2)
  const leg = (from: P, to: P, dir: number, pitch: number, out: number) => {
    const ankle: P = [to[0] - Math.sin(pitch) * 2.4 * b.face, to[1] + 3 + Math.max(0, Math.sin(pitch)) * 6], [k, e] = bend(from, ankle, 23.6, dir)
    g.beginPath(); part(g, from, k, 5.5, 3.9); part(g, k, e, 3.9, 2.5); g.fill()
    const len = lerp(4.6, 9.6, b.face)
    g.save(); g.translate(e[0], e[1]); g.rotate(-pitch); g.scale(out, 1); g.beginPath()
    g.moveTo(-3.2, 1.6); g.lineTo(2.4, 1.8); g.quadraticCurveTo(len - 2, 0.2, len, -1.6); g.quadraticCurveTo(len + 0.6, -3, len - 1, -3); g.lineTo(-3.2, -3); g.quadraticCurveTo(-4.2, -0.6, -3.2, 1.6); g.fill(); g.restore()
    return k
  }
  const arm = (from: P, to: P, dir: number) => {
    const [e, w] = bend(from, to, 16.4, dir)
    g.beginPath(); part(g, from, e, 3.9, 3); part(g, e, w, 3, 2); g.fill()
    const a = Math.atan2(w[1] - e[1], w[0] - e[0])
    g.beginPath(); g.ellipse(w[0] + Math.cos(a) * 2, w[1] + Math.sin(a) * 2, 3.5, 2.3, a, 0, Math.PI * 2); g.fill()
    return e
  }
  const frontOut = (s: number) => (b.face > 0.4 ? 1 : s)
  const ka = leg(la, b.fa, b.ka, b.pa, frontOut(-1)), kb = leg(lb, b.fb, b.kb, b.pb, frontOut(1))
  arm(sa, b.ha, b.ea)
  // head and hair
  const ha = b.lean + b.nod, neck = on(31, 0), [hs, hc] = [Math.sin(ha), Math.cos(ha)]
  const top: P = [neck[0] + sn * 2 + hs * 10.4 + b.face * hc * 1.1, neck[1] + cs * 2 + hc * 10.4 - b.face * hs * 1.1]
  g.beginPath(); part(g, on(27, 0), [neck[0] + hs * 5, neck[1] + hc * 5], 4.4, 2.8); g.fill()
  g.save(); g.translate(top[0], top[1]); g.rotate(-ha)
  g.beginPath(); g.ellipse(0, 0, 5.7, 7.3, 0, 0, Math.PI * 2); g.fill()
  if (b.face > 0.05) { const f = b.face; g.beginPath(); g.moveTo(4.4, 3.4); g.quadraticCurveTo(5.6, 1.6, 5.4 + 2.4 * f, -0.7); g.quadraticCurveTo(5.4 + 1.2 * f, -1.9, 5.3, -2); g.quadraticCurveTo(5.4 + 0.7 * f, -3.4, 5, -4.2); g.quadraticCurveTo(5.2, -6.2, 2.4, -7.1); g.lineTo(-1, -4); g.lineTo(1, 3); g.fill() }
  g.beginPath()
  if (her) { // long hair down the back, or on both shoulders from the front
    const w = wind * 5, back = lerp(-6.4, -8.6, b.face)
    g.moveTo(4.6 * (1 - 0.1 * b.face), 5.4); g.quadraticCurveTo(0, 10.4, -5.6, 5.6); g.quadraticCurveTo(back - 1.5, 0, back - 1 - w * 0.5, -9); g.quadraticCurveTo(back - 1.5 - w, -15, back + 1 - w * 1.5, -20 + Math.abs(w) * 0.5); g.quadraticCurveTo(-3 - w, -17, -2.2, -9)
    if (b.face < 0.5) { g.lineTo(2.2, -9); g.quadraticCurveTo(3 - w, -17, 5.4 - w * 1.5, -20); g.quadraticCurveTo(7.9 - w, -15, 7.4 - w * 0.5, -9); g.quadraticCurveTo(7.9, 0, 4.6, 5.4) }
  } else { // a quiff
    g.moveTo(-6.3, -1); g.quadraticCurveTo(-7.6, 6, -3, 8.4); g.quadraticCurveTo(2 + b.face * 2, 11.6, 5.6 + b.face * 1.8, 8.4); g.quadraticCurveTo(7 + b.face, 6, 4.9, 4.4); g.lineTo(-2, 1)
  }
  g.fill(); g.restore()
  // the trunk: a jacket for him, a dress for her, whose hem follows the knees
  const chest = b.w + lerp(1.6, 4.9, b.face), waist = b.w * 0.5 + lerp(her ? 2.6 : 3.8, 4.6, b.face)
  const [n1, w1, h1, w2, n2] = [on(29.5, -chest * 0.82), on(12, -waist), on(-1, -(waist + (her ? 2 : 1.2))), on(12, waist), on(29.5, chest * 0.82)], h2 = on(-1, waist + (her ? 2 : 1.2))
  g.beginPath(); g.moveTo(...on(32, -2.4)); g.quadraticCurveTo(...on(31.4, -chest * 0.7), ...n1); g.quadraticCurveTo(...on(24, -chest), ...w1); g.quadraticCurveTo(...on(5, -waist * 1.05), ...h1)
  if (her) {
    const lo = ka[0] < kb[0] ? ka : kb, hi = ka[0] < kb[0] ? kb : ka
    g.quadraticCurveTo((h1[0] + lo[0]) / 2 - 3, (h1[1] + lo[1]) / 2, lo[0] - 5.5 - wind * 6, lo[1] - 1); g.quadraticCurveTo((lo[0] + hi[0]) / 2, Math.min(lo[1], hi[1]) - 3.4, hi[0] + 5.5 - wind * 2, hi[1] - 1); g.quadraticCurveTo((h2[0] + hi[0]) / 2 + 3, (h2[1] + hi[1]) / 2, ...h2)
  } else { g.quadraticCurveTo(...on(-6 , -waist * 0.8), ...on(-5, 0)); g.quadraticCurveTo(...on(-6, waist * 0.8), ...h2) }
  g.quadraticCurveTo(...on(5, waist * 1.05), ...w2); g.quadraticCurveTo(...on(24, chest), ...n2); g.quadraticCurveTo(...on(31.4, chest * 0.7), ...on(32, 2.4)); g.closePath(); g.fill()
  if (o.cut) { // a line of the ground's colour round the near arm
    const [e, w] = bend(sb, b.hb, 16.4, b.eb); g.strokeStyle = o.cut; g.lineWidth = 1.6
    g.beginPath(); part(g, sb, e, 3.9, 3); part(g, e, w, 3, 2); g.stroke()
    g.fillStyle = color; g.beginPath(); part(g, on(28.5, b.w - 1), sb, 4.6, 4.2); g.fill()
  }
  arm(sb, b.hb, b.eb)
  g.restore()
}
