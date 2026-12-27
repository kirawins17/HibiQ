import { clamp, lerp, out, rnd, smooth, type G } from './filmKit'
import { alive, away, blend, CHEER, crawl, fall, LIE, person, PUSH, REACH, SHY, SIDE, SIT, SLUMP, STAND, walk, type Body, type Look } from './people'
import type { WCue } from './wannaPlan'

/**
 * The red and black pictures of the Do I Wanna Know? film: two flat colours, cut-out people, one idea each. What
 * happens in a picture is spread over its whole line (`u`), with the small accents on the beat, and all of it comes
 * from the song's clock alone.
 */
const TAU = Math.PI * 2
export const BEAT = 60_000 / 85
type P = [number, number]
export interface WV { w: number; t: number; /** ms since the picture came up */ s: number; /** 0..1 through it */ u: number; still: boolean }
export interface Spot { x: number; y: number; w: number; h: number; align: 'left' | 'center' | 'right'; /** the colour the words stand on */ on: 'ink' | 'red' }
export type Pen = { a: string; b: string; deep: string }

const disc = (g: G, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.fill() }
const ring = (g: G, x: number, y: number, r: number, c: string, lw = 3) => { if (lw <= 0) return; g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.stroke() }
const path = (g: G, pts: P[], c: string, lw = 0) => { g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); if (lw) { g.strokeStyle = c; g.lineWidth = lw; g.stroke() } else { g.closePath(); g.fillStyle = c; g.fill() } }
const box = (g: G, x: number, y: number, w: number, h: number, r: number | number[], c: string) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill() }
const floor = (g: G, v: WV, y: number, c: string, tilt = 10) => path(g, [[-90, y + tilt], [v.w + 90, y - tilt], [v.w + 90, 1100], [-90, 1100]], c)
/** 0..1 between two points of the line, soft at both ends */
const part = (u: number, a: number, b: number) => smooth((u - a) / (b - a))
/** 1 on the beat, gone before the next */
const hit = (v: WV, every = 1, off = 0) => (v.still ? 0 : Math.exp(-(((v.t / BEAT / every + off) % 1) * every * BEAT) / 190))
/** up and down once a beat, like something thrown */
const hop = (v: WV) => { if (v.still) return 0; const k = (v.t / BEAT) % 1; return 4 * k * (1 - k) }
const calm = (v: WV, b: Body, k = 1) => (v.still ? b : alive(b, v.t, k))
const left = (v: WV, on: Spot['on'] = 'ink', y = 470): Spot => ({ x: v.w * 0.07, y, w: v.w * 0.42, h: 620, align: 'left', on })
const topMid = (v: WV, on: Spot['on'] = 'ink', h = 360, y = 235): Spot => ({ x: v.w / 2, y, w: v.w * 0.8, h, align: 'center', on })

/** a head in profile looking right, chin at (x, y): his with a quiff, hers with long hair */
function profile(g: G, x: number, y: number, h: number, c: string, o: { flip?: boolean; her?: boolean; turn?: number; lid?: number; eye?: string; wind?: number } = {}) {
  g.save(); g.translate(x, y); g.scale((h / 100) * (o.flip ? -1 : 1), h / 100); g.translate(-28, 10); g.rotate(o.turn ?? 0); g.translate(28, -10); g.fillStyle = c; g.beginPath()
  g.moveTo(-8, 0); g.lineTo(1, 0); g.bezierCurveTo(6, -1, 7, -6, 5.5, -10); g.bezierCurveTo(9, -12, 9, -14, 7, -16.5); g.bezierCurveTo(10, -18, 9.5, -21, 7.5, -22.5); g.bezierCurveTo(8, -26, 10, -27, 15, -30)
  g.bezierCurveTo(17, -32, 9, -42, 8, -48); g.bezierCurveTo(9, -58, 9, -72, -6, -80); g.bezierCurveTo(-26, -90, -54, -82, -57, -56); g.bezierCurveTo(-58, -40, -48, -28, -46, -14); g.lineTo(-50, 60); g.lineTo(-4, 60); g.bezierCurveTo(-14, 30, -14, 10, -8, 0); g.fill()
  g.beginPath(); const w = (o.wind ?? 0) * 6
  if (o.her) {
    g.moveTo(8, -56); g.bezierCurveTo(12, -80, -10, -97, -34, -93); g.bezierCurveTo(-60, -90, -74, -68, -70, -46); g.bezierCurveTo(-68, -34, -82 - w, -26, -78 - w, -10); g.bezierCurveTo(-75 - w, 2, -90 - w * 1.4, 10, -84 - w * 1.4, 26); g.bezierCurveTo(-80 - w * 1.6, 40, -92 - w * 2, 48, -88 - w * 2, 62)
    g.lineTo(-30, 62); g.bezierCurveTo(-22, 40, -34, 26, -28, 8); g.bezierCurveTo(-22, -6, -34, -16, -28, -30); g.bezierCurveTo(-22, -46, -2, -46, 8, -56)
  } else { g.moveTo(-54, -40); g.bezierCurveTo(-66, -66, -52, -92, -24, -92); g.bezierCurveTo(-10, -102, 14, -100, 19, -84); g.bezierCurveTo(20, -74, 12, -68, 7, -64); g.lineTo(-20, -60) }
  g.fill()
  if (o.eye) { // where the hair ends, and the ear
    g.strokeStyle = o.eye; g.lineWidth = 1.5; g.lineCap = 'round'; g.beginPath()
    if (o.her) { g.moveTo(7.5, -57); g.bezierCurveTo(-4, -46, -22, -46, -28, -30); g.bezierCurveTo(-34, -16, -22, -6, -28, 8); g.moveTo(-40, -84); g.bezierCurveTo(-56, -72, -58, -50, -54, -30); g.bezierCurveTo(-51, -14, -62, -4, -58, 14) } else { g.moveTo(7, -64); g.bezierCurveTo(-2, -60, -14, -62, -20, -58); g.lineTo(-22, -42); g.moveTo(-30, -44); g.bezierCurveTo(-38, -50, -42, -36, -32, -28) }
    g.stroke()
  }
  if (o.eye) { const k = o.lid ?? 0; g.strokeStyle = o.eye; g.lineWidth = 1.7; g.lineCap = 'round'; g.beginPath(); g.moveTo(-3.5, -38.5 + k); g.quadraticCurveTo(1.5, -41.5 + k * 4.5, 6, -38 + k); g.stroke() }
  g.restore()
}
function sofa(g: G, x: number, y: number, k: number, c: string, d: string) {
  box(g, x - 330 * k, y - 250 * k, 660 * k, 190 * k, 44 * k, c)
  g.fillStyle = d; g.fillRect(x - 262 * k, y - 128 * k, 524 * k, 5 * k); g.fillRect(x - 2.5 * k, y - 236 * k, 5 * k, 108 * k)
  for (const s of [-1, 1]) box(g, x + s * 330 * k - 62 * k, y - 190 * k, 124 * k, 152 * k, 40 * k, c)
  g.fillRect(x - 300 * k, y - 40 * k, 20 * k, 40 * k); g.fillRect(x + 280 * k, y - 40 * k, 20 * k, 40 * k)
}
function record(g: G, x: number, y: number, r: number, spin: number, c: string, d: string) {
  disc(g, x, y, r, c); for (let i = 1; i < 8; i++) ring(g, x, y, r * (0.36 + i * 0.078), d, 2.4)
  g.save(); g.translate(x, y); g.rotate(spin); for (const k of [0, Math.PI]) { g.rotate(k); path(g, [[r * 0.3, -r * 0.04], [r * 0.95, -r * 0.13], [r * 0.95, r * 0.13], [r * 0.3, r * 0.04]], d) }
  disc(g, 0, 0, r * 0.3, d); disc(g, 0, 0, r * 0.05, c); disc(g, r * 0.17, 0, r * 0.03, c); g.restore()
}
/** a door with its light on the floor; `k` how far it stands open */
function doorway(g: G, x: number, k: number, c: Pen, inside: () => void) {
  const w = 280 * k; path(g, [[x - 140, 890], [x - 140 + w, 890], [x + 60 * k - 330, 1100], [x - 760, 1100]], c.a)
  box(g, x - 140, 190, w, 700, 0, c.a); g.save(); g.beginPath(); g.rect(x - 140, 190, w, 700); g.clip(); inside(); g.restore()
  g.strokeStyle = c.a; g.lineWidth = 7; g.strokeRect(x - 146, 186, 292, 706)
  if (k < 0.98) path(g, [[x + 140, 190], [x - 140 + w, 214 - 24 * k], [x - 140 + w, 866 + 24 * k], [x + 140, 890]], c.b)
  if (k < 0.98) { path(g, [[x + 140, 190], [x - 140 + w, 214 - 24 * k], [x - 140 + w, 866 + 24 * k], [x + 140, 890]], c.a, 5); disc(g, x - 140 + w + 26, 545, 9, c.a) }
}
/** a line of water with its own swell */
const swell = (v: WV, y: number, amp: number, o = 0): P[] => Array.from({ length: 45 }, (_, i) => [-60 + ((v.w + 120) * i) / 44, y + Math.sin(i * 0.52 + (v.still ? 0 : v.t / 560) + o) * amp + Math.sin(i * 0.23 - (v.still ? 0 : v.t / 900) + o) * amp * 0.7])
const him = (g: G, b: Body, x: number, y: number, h: number, c: string, cut: string, o: Look = {}) => person(g, b, x, y, h, c, { cut, ...o })
const her = (g: G, b: Body, x: number, y: number, h: number, c: string, cut: string, o: Look = {}) => person(g, b, x, y, h, c, { cut, who: 'her', ...o })

type Draw = (g: G, v: WV, c: Pen, take: number) => Spot

/** each picture draws itself in `a` on `b` and says where its words go */
export const WORLD: Record<Exclude<WCue['scene'], 'chorus'>, Draw> = {
  intro(g, v, c) {
    // a lamp swings on, he walks into it and stops, looks up, and its light takes the room for the title
    const { u } = v, x = v.w * 0.5, H = 300, y = 862, flood = part(u, 0.47, 0.53) * v.w
    const flick = v.still ? 1 : u < 0.03 ? 0 : u < 0.055 ? (Math.sin(v.t / 38) > 0.1 ? 1 : 0.15) : 1, sway = v.still ? 0 : Math.sin(v.t / 1150) * 46 * (1 - part(u, 0.35, 0.47)), r = lerp(150, 300, part(u, 0.1, 0.45)) + hit(v, 2) * 12
    g.globalAlpha = flick; path(g, [[x - 26 - flood, -80], [x + 26 + flood, -80], [x + sway + r + flood, y], [x + sway - r - flood, y]], c.a)
    g.save(); g.translate(x + sway, y); g.scale(1, 0.1); disc(g, 0, 0, r + flood, c.a); g.restore(); if (flood > 1) { g.fillStyle = c.a; g.fillRect(x - flood - r, y - 2, (flood + r) * 2, 300) }
    g.globalAlpha = 1
    if (flood > 9) for (let i = 0; i < 3; i++) { const k = v.still ? 0.3 * i + 0.2 : (v.t / BEAT / 4 + i / 3) % 1; g.save(); g.translate(x, y); g.scale(1, 0.16); ring(g, 0, 0, 90 + 760 * k, c.deep, 13 * (1 - k)); g.restore() }
    const way = v.w * 0.34, inn = clamp((u - 0.08) / 0.28), go = clamp((u - 0.86) / 0.14), at = x - way * (1 - inn) + go * v.w * 0.2, stop = Math.max(part(u, 0.345, 0.38) - part(u, 0.845, 0.87), 0)
    const lit = Math.abs(at - x - sway) < r + flood - 30
    him(g, blend(walk((at - x) / H, { nod: 0.2 }), calm(v, { ...SIDE, nod: lerp(0.35, -0.4, part(u, 0.4, 0.47)) }), stop), at, y + 6, H, c.b, lit ? c.a : c.b)
    return { x: v.w / 2, y: 300, w: v.w * 0.66, h: 470, align: 'center', on: 'red' }
  },
  cheeks(g, v, c) {
    // the colour climbs from the collar into the cheek and he looks down
    const x = v.w * 0.82, y = 770, k = part(v.u, 0, 0.62), dip = 0.16 * part(v.u, 0.3, 0.8) + 0.012 * hit(v)
    floor(g, v, 900, c.a, 14)
    profile(g, x, y, 650, c.a, { turn: dip, eye: c.b, lid: 0.2 + 0.8 * part(v.u, 0.42, 0.52) })
    const [cx, cy] = [x - 92 + 62 * dip, y - 205 + 120 * dip], r = 62 * k * (1 + 0.1 * hit(v))
    ring(g, cx, cy, r + 12 + 46 * (1 - hit(v)), c.deep, 7 * hit(v) * k)
    disc(g, cx, cy, r, c.deep); g.strokeStyle = c.a; g.lineWidth = 6; g.lineCap = 'round'; for (let i = -1; i < 2; i++) { g.globalAlpha = k; g.beginPath(); g.moveTo(cx + i * 30 + 12, cy - 24); g.lineTo(cx + i * 30 - 12, cy + 24); g.stroke() } g.globalAlpha = 1
    return left(v)
  },
  stuck(g, v, c) {
    // he strides off, the shadow holds on to his feet and pulls him back, again and again
    const turn = 2.6 * BEAT, k = v.still ? 0.6 : (v.s / turn) % 1, x0 = v.w * 0.29, far = 250, go = k < 0.72 ? smooth(k / 0.72) * far : far * (1 - out((k - 0.72) / 0.28)), pull = k < 0.72 ? smooth(k / 0.72) : 1 - out((k - 0.72) / 0.28)
    const x = x0 + go, y = 846, H = 430, body = blend(walk(go / H, { lean: 0.1 }), k < 0.72 ? { ...PUSH, lean: 0.5 } : { ...REACH, lean: -0.2, nod: 0.3 }, 0.75 * pull)
    path(g, [[-90, 930], [x0 + 130, 846], [v.w + 90, 940], [v.w + 90, 1100], [-90, 1100]], c.a)
    him(g, body, x, y + 8, H, c.a, c.b)
    g.save(); g.beginPath(); path(g, [[-90, 930], [x0 + 130, 846], [v.w + 90, 940], [v.w + 90, 1100], [-90, 1100]], c.a); g.clip(); g.translate(x, y + 8); g.transform(1, 0, 1.05 + 0.35 * pull, -0.42, 0, 0); him(g, body, 0, 0, H, c.b, c.b); g.restore()
    return { x: v.w * 0.93, y: 330, w: v.w * 0.4, h: 480, align: 'right', on: 'ink' }
  },
  teeth(g, v, c) {
    // the jaws come down on the beat and he, caught between two of them, holds them up
    const bite = 46 * hit(v) + 30 * part(v.u, 0, 1), n = 9, w = (v.w + 80) / n, bend = (i: number) => 32 * Math.abs(i - (n - 1) / 2) * 0.6, at = 7
    for (let i = 0; i < n; i++) {
      box(g, -40 + i * w + 5, -120 + bite, w - 10, 370 - bend(i), [0, 0, 56, 56], i === at ? c.deep : c.a)
      const h = 235 - bend(i); box(g, -40 + i * w + 5, 1000 - h - bite, w - 10, h + 120, [56, 56, 0, 0], c.a)
    }
    const x = -40 + at * w + w / 2, top = 250 - bend(at) + bite, foot = 1000 - 235 + bend(at) - bite, gap = foot - top, push = { ...CHEER, hip: 50 - 9 * hit(v), ha: [-9, 101] as P, hb: [9, 101] as P, ea: 0.9, eb: -0.9, ka: -0.7, kb: 0.7, nod: 0.12 * Math.sin(v.t / 300) }
    him(g, push, x, foot + 6, gap * 0.985, c.a, c.b)
    return { x: v.w * 0.42, y: 505, w: v.w * 0.68, h: 400, align: 'center', on: 'ink' }
  },
  sleeve(g, v, c) {
    // one ace after the other out of the cuff, a fan, and back out of sight before anyone sees
    const bx = v.w * 0.785, by = 790, hide = part(v.u, 0.84, 1)
    g.save(); g.translate(bx, by); g.rotate(-0.3); g.translate(-bx, -by)
    for (let i = 0; i < 4; i++) {
      const k = out(clamp((v.u - 0.03 - i * 0.1) / 0.16)) * (1 - hide), fan = part(v.u, 0.42, 0.56) * (1 - hide)
      g.save(); g.translate(bx, by); g.rotate((i - 1.5) * (0.05 + 0.27 * fan) + 0.015 * Math.sin(v.t / 500 + i)); g.translate(0, 190 - 540 * k - (i === 3 ? 34 * hit(v) * fan : 0))
      g.fillStyle = i % 2 ? c.a : c.b; g.strokeStyle = i % 2 ? c.b : c.a; g.lineWidth = 6; g.beginPath(); g.roundRect(-104, -158, 208, 316, 20); g.fill(); g.stroke()
      const ink = i % 2 ? c.b : c.a; g.fillStyle = ink; g.beginPath(); g.moveTo(0, -62); g.bezierCurveTo(18, -20, 62, -6, 54, 24); g.bezierCurveTo(46, 46, 16, 44, 7, 24); g.lineTo(18, 58); g.lineTo(-18, 58); g.lineTo(-7, 24); g.bezierCurveTo(-16, 44, -46, 46, -54, 24); g.bezierCurveTo(-62, -6, -18, -20, 0, -62); g.fill()
      g.font = '900 48px "Archivo Variable", sans-serif'; g.fillText('A', -90, -106); g.save(); g.rotate(Math.PI); g.fillText('A', -90, -106); g.restore(); g.restore()
    }
    const s = 10 * hide; path(g, [[bx - 170, by - 40 - s], [bx + 180, by - 66 - s], [bx + 330, 1700], [bx - 330, 1700]], c.a); path(g, [[bx - 176, by + 22 - s], [bx + 200, by - 6 - s]], c.b, 9); path(g, [[bx + 60, by - 58 - s], [bx + 66, by + 4 - s]], c.b, 7)
    for (let i = 0; i < 3; i++) disc(g, bx - 100 - i * 11, by + 66 + i * 54, 13, c.b)
    g.restore()
    return left(v)
  },
  deep(g, v, c) {
    // the water comes up over the words and he sinks, slowly rowing
    const y = lerp(1040, 330, out(v.s / 520)) - 90 * v.u, line = swell(v, y, 13)
    path(g, [...line, [v.w + 60, 1100], [-60, 1100]], c.a); for (let i = 1; i < 7; i++) path(g, swell(v, y + i * 106 + 16 * v.u, 11, i * 1.3), c.deep, 5)
    const sink = smooth(v.u * 0.9), x = v.w * 0.74, H = 380, my = lerp(y + 60, 985, sink)
    path(g, [[x - 70, y + 12], [x + 70, y + 12], [x + 230, 1100], [x - 230, 1100]], c.deep)
    g.save(); g.beginPath(); for (const [a, b] of line) g.lineTo(a, b); g.lineTo(v.w + 60, 1100); g.lineTo(-60, 1100); g.clip()
    him(g, fall(v.still ? 700 : v.t, 0.42), x + 20 * Math.sin(v.t / 1500), my + 40, H, c.b, c.deep, { turn: 0.25 + 0.3 * v.u + 0.06 * Math.sin(v.t / 1300) }); g.restore()
    for (let i = 0; i < 11; i++) { const k = ((v.still ? 0.3 : v.t / 2600) + rnd(i)) % 1; ring(g, x + 40 + 60 * (rnd(i + 9) - 0.5) + 16 * Math.sin(k * 9 + i), lerp(my - 220, y + 26, k), 5 + 12 * rnd(i + 3) * (0.5 + k), c.b, 4) }
    return { ...left(v, 'red', 680), h: 540 }
  },
  week(g, v, c) {
    // seven nights go by over the bed; he turns over and over; the last one stays empty
    const n = 7, r = Math.min(82, v.w * 0.05), y0 = 852
    for (let i = 0; i < n; i++) {
      const at = 0.05 + i * 0.12, k = i < 6 ? out(clamp((v.u - at) / 0.1)) : 0, jump = i < 6 ? 34 * Math.sin(Math.PI * clamp((v.u - at) / 0.13)) : 5 * hit(v), x = v.w * (0.11 + 0.13 * i), y = 262 - 96 * Math.sin((i / 6) * Math.PI) - jump
      disc(g, x, y, r * k, c.a); g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip(); disc(g, x + r * lerp(2.1, 0.5, i / 6), y - r * 0.12, r * 0.95, c.b); g.restore(); ring(g, x, y, r, c.a, 5)
    }
    floor(g, v, y0 + 30, c.a, 16); const bx = v.w * 0.2, roll = v.still ? 0 : Math.floor(v.u * 6) % 2 ? 1 : 0, mix = v.still ? 0 : smooth(((v.u * 6) % 1) * 5), k = roll ? mix : 1 - mix
    box(g, bx - 60, y0 - 66, 470, 52, 22, c.a); box(g, bx - 60, y0 - 110, 120, 60, 26, c.deep)
    him(g, calm(v, blend(LIE, { ...LIE, fa: [12, 22], fb: [4, 2], ha: [14, 70], hb: [22, 76], nod: 0.35 }, k), 1.4), bx + 380, y0 - 76, 400, c.a, c.b, { turn: -Math.PI / 2 })
    return { x: v.w / 2, y: 455, w: v.w * 0.84, h: 270, align: 'center', on: 'ink' } // between the moons and the bed
  },
  secrets(g, v, c) {
    // somebody looks out of the lock, left, right, and shuts the eye when you come close
    const x = v.w * 0.75, z = 1 + 0.34 * smooth(v.u), jolt = hit(v, 2)
    g.save(); g.translate(x, 540); g.rotate(0.03 * jolt * Math.sin(v.t / 30)); g.scale(z, z); box(g, -215, -130, 430, 370, 40, c.a)
    g.strokeStyle = c.a; g.lineWidth = 56; g.lineCap = 'butt'; g.beginPath(); const up = 16 * jolt; g.moveTo(-126, -110); g.lineTo(-126, -205 - up); g.arc(0, -205 - up, 126, Math.PI, 0); g.lineTo(126, -110); g.stroke()
    disc(g, 0, 30, 78, c.b); path(g, [[-30, 70], [30, 70], [52, 196], [-52, 196]], c.b)
    const open = v.still ? 1 : part(v.u, 0.06, 0.14) * (1 - 0.9 * part(v.u, 0.86, 0.92)) * (Math.abs(v.u - 0.5) < 0.018 ? 0.12 : 1), look = v.still ? 0 : lerp(-22, 22, part(v.u, 0.3, 0.38)) * (1 - part(v.u, 0.62, 0.7))
    g.save(); g.translate(0, 30); g.beginPath(); g.moveTo(-60, 0); g.quadraticCurveTo(0, -64 * open, 60, 0); g.quadraticCurveTo(0, 64 * open, -60, 0); g.fillStyle = c.a; g.fill(); g.clip(); disc(g, look, 0, 24, c.b); disc(g, look + 7, -7, 6, c.a); g.restore()
    for (const [a, b] of [[-180, -96], [180, -96], [-180, 206], [180, 206]]) disc(g, a, b, 11, c.b); g.restore()
    return left(v)
  },
  tune(g, v, c) {
    // the needle comes down and he walks on the record as it turns under him
    const x = v.w * 0.75, R = 340, y = 690, H = 250, spin = v.still ? 0.4 : (v.s / 1000) * 0.62 + 0.4 * part(v.u, 0, 0.1), arm = part(v.u, 0, 0.1)
    record(g, x, y, R, -spin, c.a, c.b)
    him(g, v.still ? calm(v, SIDE) : blend(calm(v, SIDE), walk((spin * R) / H, { nod: 0.12 * Math.sin((v.t / BEAT) * Math.PI) }), part(v.u, 0, 0.08)), x, y - R + 4, H, c.a, c.b)
    g.save(); g.translate(v.w * 0.965, 250); g.rotate(lerp(-0.42, 0, arm) + 0.006 * hit(v)); disc(g, 0, 0, 46, c.deep); g.lineCap = 'round'; g.lineJoin = 'round'; path(g, [[0, 0], [-30, 300], [-150, 420]], c.deep, 20); g.translate(-150, 420); g.rotate(0.75); box(g, -22, -14, 44, 78, 10, c.deep); g.restore()
    return left(v)
  },
  repeat(g, v, c) {
    // the same loops, over and over; one after the other they stop, and he is asleep in the middle
    const x = v.w * 0.755, y = 520
    for (let i = 6; i >= 0; i--) { const r = 140 + i * 48, stop = 1.02 - i * 0.085, k = v.still ? 0.4 : Math.min(v.u, stop) - 0.5 * Math.max(0, Math.min(v.u, stop) - stop + 0.16) ** 2 * 3, a = k * (i % 2 ? 7.5 : -6) + i * 1.3; g.lineCap = 'round'; g.strokeStyle = i % 2 ? c.a : c.deep; g.lineWidth = 24; g.beginPath(); g.arc(x, y, r, a, a + 4.7); g.stroke() }
    disc(g, x, y, 112 + 5 * hit(v, 2), c.a); him(g, calm(v, LIE, 1.6), x + 78, y + 32, 168, c.b, c.a, { turn: -Math.PI / 2 })
    return left(v)
  },
  spill(g, v, c) {
    // on the settee with a glass that tips a little further with every beat, and the drink finds the floor
    const x = v.w * 0.73, y = 880, tip = 1.75 * part(v.u, 0.12, 0.34) + 0.05 * hit(v), pour = part(v.u, 0.24, 0.4), pool = part(v.u, 0.34, 1), H = 470
    sofa(g, x, y, 1.15, c.a, c.b)
    const seat = calm(v, { ...blend(SIT, SLUMP, part(v.u, 0.05, 0.4) * 0.8), hb: [33, 47] as P, ha: [16, 28] as P }), sx = x - 150
    him(g, seat, sx, y + 18, H, c.b, c.a)
    const hx = sx + 0.355 * H, hy = y + 18 - 0.475 * H
    if (pour > 0) { const top = hy + 6, end = lerp(top, y + 26, pour); g.fillStyle = c.deep; g.beginPath(); g.moveTo(hx + 40, top); g.quadraticCurveTo(hx + 74, top + 10, hx + 70, end); g.lineTo(hx + 92 + 4 * Math.sin(v.t / 60), end); g.quadraticCurveTo(hx + 96, top - 6, hx + 52, top - 22); g.fill(); for (let i = 0; i < 4; i++) { const k = ((v.still ? 0.5 : v.t / 620) + i / 4) % 1; if (pour > 0.9) disc(g, hx + 80 + (rnd(i) - 0.5) * 90 * k, y + 20 - 90 * 4 * k * (1 - k) * rnd(i + 5), 8, c.deep) } }
    g.save(); g.translate(hx + 4, hy); g.rotate(tip); path(g, [[-34, -84], [34, -84], [24, 30], [-24, 30]], c.b); const lv = lerp(-52, 22, pour); path(g, [[-30, lv], [30, lv], [24, 28], [-24, 28]], c.deep); path(g, [[-34, -84], [-24, 30], [24, 30], [34, -84]], c.a, 8); g.restore()
    floor(g, v, 900, c.a, 8); g.fillStyle = c.deep; g.beginPath(); g.ellipse(hx + 60, 938, 60 * pour + 470 * pool, 8 * pour + 34 * pool, 0, 0, TAU); g.fill()
    return left(v, 'ink', 400)
  },
  question(g, v, c, take) {
    const x = v.w * 0.76, k = v.still ? 1 : out(v.u / 0.34), m = take % 4, y = 910
    g.save(); g.translate(x, y); g.rotate(m === 1 ? 0 : 0.012 * Math.sin(v.t / 900)); g.translate(-x, -y); g.lineCap = 'butt'; g.strokeStyle = c.a; g.lineWidth = 110
    g.beginPath(); g.arc(x, 330, 180, Math.PI * 1.02, Math.PI * (1.02 + 1.42 * clamp(k * 1.3))); if (k > 0.77) g.bezierCurveTo(x + 20, 520, x, 560, x, 560 + 130 * clamp((k - 0.77) / 0.23)); g.stroke(); g.restore()
    const h = 76 * hop(v), sq = v.still ? 1 : 1 + 0.16 * hit(v); const roll = m === 2 ? 130 * part(v.u, 0.62, 0.95) : m === 3 ? 60 * part(v.u, 0.4, 0.9) : 0
    g.save(); g.translate(x + roll, y); g.scale(sq, 2 - sq); disc(g, 0, -70 - (m === 0 || m === 1 ? h : 0), 68, c.a); g.restore()
    if (m === 0) him(g, calm(v, { ...SIT, nod: lerp(0.2, -0.5, part(v.u, 0.1, 0.4)) }), x - 330, y, 430, c.a, c.b)
    else if (m === 1) { g.save(); g.translate(x - 180, 330); g.rotate(0.26 * Math.sin(v.t / BEAT * Math.PI / 2)); him(g, { ...CHEER, ha: [-5, 113], hb: [5, 113], fa: [-6, 4 + 3 * Math.sin(v.t / 300)], fb: [6, 4 - 3 * Math.sin(v.t / 300)] }, 0, 330, 290, c.a, c.b); g.restore() }
    else if (m === 2) { const go = 200 * clamp((v.u - 0.2) / 0.5); him(g, blend(blend(calm(v, SIDE), walk(go / 380), part(v.u, 0.2, 0.25)), calm(v, SHY), part(v.u, 0.66, 0.74)), x - 340 + go, y, 380, c.a, c.b) }
    else him(g, blend(PUSH, { ...PUSH, lean: 0.55, hip: 42 }, hit(v)), x - 215 + 60 * part(v.u, 0.4, 0.9), y, 380, c.a, c.b)
    path(g, [[-90, 912], [v.w + 90, 908]], c.a, 10)
    return left(v)
  },
  flow(g, v, c, take) {
    // what goes from him to her, and what comes back: the last time nothing does
    const y = 912, H = 430, xa = v.w * 0.12, xb = v.w * 0.88, back = take % 3 !== 2, t = v.still ? 900 : v.t
    for (let r = 0; r < 4; r++) {
      const d = r % 2 ? -1 : 1; if (d < 0 && !back) continue
      const y0 = 590 + r * 66, a = xa + 150, L = xb - xa - 300, grow = part(v.u, 0.02 + r * 0.05, 0.3 + r * 0.05), n = Math.ceil(L / 150)
      for (let i = 0; i <= n; i++) {
        const k = ((i * 150 + (t / 1000) * (150 + r * 26)) % (n * 150)) / (n * 150); if (k > grow) continue
        const e = Math.min(1, k * 7, (1 - k) * 7), px = d > 0 ? a + k * L : a + L - k * L, wave = (q: number) => Math.sin(q * 9 + t / 520 + r) * 26, s = 1.05 * e * (1 + 0.18 * hit(v))
        g.save(); g.translate(px, y0 + wave(k * d)); g.rotate((Math.cos(k * d * 9 + t / 520 + r) * 26 * 9) / L); g.scale(d * s, s); path(g, [[-58, -9], [14, -9], [14, -28], [58, 0], [14, 28], [14, 9], [-58, 9]], r > 1 ? c.deep : c.a); g.restore()
      }
    }
    floor(g, v, y, c.a, 0)
    him(g, calm(v, blend(SIDE, REACH, 0.8 * part(v.u, 0, 0.2))), xa, y + 4, H, c.a, c.b)
    her(g, back ? calm(v, blend(SIDE, { ...REACH, hip: 48, fa: [-6, 0], fb: [6, 0], pa: 0 }, 0.8 * part(v.u, 0.15, 0.4))) : blend(calm(v, SIDE), walk((160 * part(v.u, 0.45, 1)) / H), part(v.u, 0.45, 0.52)), xb + (back ? 0 : 160 * part(v.u, 0.45, 1)), y + 4, H * 0.95, c.a, c.b, { flip: back, wind: 0.2 + 0.2 * Math.sin(v.t / 700) })
    return topMid(v, 'ink', 400, 265)
  },
  leaving(g, v, c, take) {
    const m = take % 3, x = v.w * 0.73, go = clamp(v.u * 1.02)
    if (m === 1) { // down the road, smaller and smaller, and the lamps go by
      const f = 1 / (1 + 4.2 * go), hy = 372, y = hy + 560 * f, d = 6 * go
      path(g, [[x - 30, hy], [x + 30, hy], [x + 520, 1100], [x - 520, 1100]], c.a); path(g, [[v.w * 0.5, hy], [v.w + 90, hy]], c.a, 5)
      g.save(); g.beginPath(); g.rect(v.w * 0.5, -90, v.w, 1300); g.clip()
      for (let i = 0; i < 6; i++) { const z = 1 / (0.75 + i * 1.1 - ((v.still ? 0.3 : d) % 1.1)); if (z < 0 || z > 2.2) continue; const yy = hy + 560 * z; for (const s of [-1, 1]) { const px = x + s * 470 * z; path(g, [[px, yy], [px, yy - 520 * z], [px - s * 110 * z, yy - 540 * z]], c.a, 14 * z); disc(g, px - s * 116 * z, yy - 528 * z, 26 * z, c.a) } path(g, [[x - 9 * z, yy], [x + 9 * z, yy], [x + 7 * z, yy - 90 * z], [x - 7 * z, yy - 90 * z]], c.b) }
      g.restore()
      her(g, away(d), x, y, 470 * f, c.b, c.a)
    } else { // through a door that closes behind her
      const k = m ? 1 - 0.75 * part(v.u, 0.5, 1) : 1 - 0.97 * part(v.u, 0.42, 0.96), d = 2.6 * go, H = 470 - 150 * go
      doorway(g, x, k, c, () => her(g, away(d), x - 40, 896 - 34 * go, H, c.b, c.a))
      if (m === 2) him(g, blend(calm(v, SIDE), calm(v, { ...REACH, hip: 47, fa: [-9, 0], fb: [7, 0], pa: 0.2 }), part(v.u, 0.35, 0.6) * (1 - part(v.u, 0.8, 0.95))), v.w * 0.5, 985, 470, c.a, c.b)
    }
    return { ...left(v, 'ink', m === 2 ? 400 : 470), w: v.w * (m === 2 ? 0.36 : 0.42) }
  },
  hoping(g, v, c, take) {
    const m = take % 3, x = v.w * 0.72, y = 902, H = 470
    if (m === 0) { // she goes, hesitates, goes
      const go = 260 * (part(v.u, 0, 0.34) * 0.55 + part(v.u, 0.66, 1) * 0.45), wait = part(v.u, 0.32, 0.4) - part(v.u, 0.62, 0.68)
      him(g, calm(v, blend(SIDE, REACH, part(v.u, 0.08, 0.3) - 0.5 * part(v.u, 0.8, 1))), x - 260, y, H, c.a, c.b); her(g, blend(walk(go / H), calm(v, { ...SIDE, nod: 0.35 }), wait), x + 60 + go, y, H * 0.95, c.deep, c.b, { wind: 0.3 })
    } else if (m === 1) { // the other chair stays empty and the candle goes down
      for (const [d, f] of [[-230, 1], [230, -1]] as const) { path(g, [[x + d - f * 70, 500], [x + d - f * 70, y]], c.a, 16); path(g, [[x + d - f * 78, 768], [x + d + f * 62, 768], [x + d + f * 62, y]], c.a, 16) }
      box(g, x - 120, 690, 240, 16, 4, c.a); box(g, x - 8, 700, 16, 200, 0, c.a); const l = lerp(90, 24, v.u); box(g, x - 12, 690 - l, 24, l, 4, c.a); g.fillStyle = c.a; g.beginPath(); g.ellipse(x + 3 * Math.sin(v.t / 130), 690 - l - 26, 11, 24 + 4 * Math.sin(v.t / 90), 0, 0, TAU); g.fill()
      him(g, calm(v, blend({ ...SIT, hip: 29, nod: -0.05 }, { ...SLUMP, hip: 29, ha: [24, 42], hb: [28, 43] }, part(v.u, 0.3, 0.8))), x - 250, y, H, c.a, c.b)
    } else for (let i = 4; i >= 0; i--) { const k = part(v.u, 0.06 + i * 0.12, 0.2 + i * 0.12); g.globalAlpha = i ? k * (1 - i * 0.17) : 1; her(g, calm(v, SIDE), x + 230 - i * 130 * k, y, H - i * 16, i ? c.deep : c.a, c.b, { flip: true }) }
    g.globalAlpha = 1; floor(g, v, y, c.a, 4)
    return left(v, 'ink', 400)
  },
  pair(g, v, c, take) {
    const m = take % 3, x = v.w * 0.74
    if (m === 0) { // back to back, and both look round
      const k = part(v.u, 0.3, 0.55) - part(v.u, 0.86, 1)
      profile(g, x - 318, 800, 500, c.a, { flip: true, turn: 0.13 * (1 - k) - 0.12 * k + 0.01 * hit(v), eye: c.b, lid: 1 - k }); profile(g, x + 300, 800, 500, c.deep, { her: true, turn: 0.13 * (1 - k) - 0.12 * k + 0.01 * hit(v), eye: c.b, lid: 1 - k, wind: 0.3 * Math.sin(v.t / 800) })
    } else if (m === 1) { // a slow dance, a step on every beat
      const s = v.still ? 0 : Math.sin((v.t / BEAT) * Math.PI) * 0.5, y = 892, turn = s * 0.07; path(g, [[-90, 896], [v.w + 90, 890]], c.a, 12)
      const hold: Body = { ...SIDE, lean: 0.07, nod: 0.25, ha: [21, 70], hb: [24, 78], fa: [-5, Math.max(0, s) * 7], fb: [5, Math.max(0, -s) * 7] }; her(g, { ...hold, ha: [20, 74], hb: [23, 82], nod: 0.32 }, x + 84 + s * 18, y, 540, c.deep, c.b, { flip: true, turn, wind: s }); him(g, hold, x - 84 + s * 18, y, 570, c.a, c.b, { turn })
    } else { // each in a room of their own, and the rooms meet
      const near = v.still ? 0.8 : part(v.u, 0.05, 0.8), d = lerp(330, 168, near), R = 236; disc(g, x - d, 520, R, c.a); ring(g, x + d, 520, R - 9, c.a, 18)
      const put = (b: Body) => calm(v, blend(SIDE, b, part(v.u, 0.45, 0.8))); him(g, put({ ...REACH, hip: 48, fa: [-6, 0], fb: [6, 0], pa: 0, lean: 0.1 }), x - d - 20, 690, 330, c.b, c.a); her(g, put({ ...REACH, hip: 48, fa: [-6, 0], fb: [6, 0], pa: 0, lean: 0.1 }), x + d + 20, 690, 315, c.a, c.b, { flip: true })
    }
    return { ...left(v), w: v.w * (m === 1 ? 0.42 : 0.38) }
  },
  night(g, v, c, take) {
    // a street of windows going by, and he walks home along it
    const m = take % 3, H = 270, d = v.still ? 1 : v.s / 1500, mx = v.w * (m === 1 ? lerp(0.13, 0.09, v.u) : lerp(0.93, 0.88, v.u)), my = 150 - 40 * Math.sin(v.u * 3)
    disc(g, mx, my, 104, c.a); disc(g, mx + 46, my - 22, 92, c.b)
    let x = -80 - ((d * H * 0.45) % 400)
    for (let i = 0; x < v.w + 90; i++) {
      const w = 130 + 90 * rnd(i + m * 9), h = 270 + 170 * rnd(i * 3 + m); g.fillStyle = c.a; g.fillRect(x, 940 - h, w - 6, h + 10)
      for (let a = 18, q = 0; a < w - 30; a += 40, q++) for (let b = 940 - h + 24; b < 905; b += 54) { const lit = rnd(i * 31 + q * 7 + b + m); g.fillStyle = lit > 0.8 && Math.sin(v.t / 900 + lit * 40) > -0.5 ? c.b : c.deep; g.fillRect(x + a, b, 21, 30) }
      x += w
    }
    floor(g, v, 936, c.a, 0); him(g, walk(d, { nod: 0.25 }), v.w * 0.3 + 60 * v.u, 966, H, c.b, c.a)
    return { ...topMid(v, 'ink', 380, 260), w: v.w * 0.66 }
  },
  morning(g, v, c, take) {
    // the sun comes up behind him, the bubble fills with dots, and he takes it back
    const k = part(v.u, 0, 0.85), m = take % 3, x = v.w * 0.74, sy = 1130 - 380 * k, H = 420
    disc(g, x, sy, 440 + 8 * hit(v, 2), c.a); for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU + v.t / 9000, r = 480, l = (i % 2 ? 60 : 105) * (0.4 + 0.6 * k) + 14 * hit(v, 2); path(g, [[x + Math.cos(a) * r, sy + Math.sin(a) * r], [x + Math.cos(a) * (r + l), sy + Math.sin(a) * (r + l)]], c.a, 11) }
    const say = part(v.u, 0.12, 0.24), no = part(v.u, 0.7, 0.8), y = 1000
    if (m === 1) him(g, calm(v, blend({ ...SIT, nod: -0.25 }, SLUMP, no)), x - 60, y, 520, c.b, c.a); else him(g, calm(v, blend({ ...SIDE, nod: -0.2 }, SHY, no)), x + (m === 2 ? -130 : 0), y, H, c.b, c.a)
    if (m === 2) her(g, calm(v, SIDE), x + 130, y, H * 0.95, c.b, c.a, { flip: part(v.u, 0.45, 0.5) < 0.5 })
    const z = say * (1 - no) * (1 + 0.05 * hit(v)), bx = x + (m === 2 ? -20 : 120), by = y - H - 40
    if (z > 0.01) { g.save(); g.translate(bx - 80, by + 90); g.scale(z, z); g.translate(80, -90); box(g, -120, -78, 240, 140, 46, c.b); path(g, [[-70, 50], [-104, 122], [-14, 56]], c.b); for (let i = 0; i < 3; i++) disc(g, -52 + i * 52, -8 - (v.still ? 0 : 12 * Math.max(0, Math.sin(v.s / 190 - i * 0.8))), 13, c.a); g.restore() }
    return { ...left(v, 'ink', 330), w: v.w * 0.4, h: 520 }
  },
  guts(g, v, c) {
    // out to the end of the board, two bounces, and he does it
    const tip = v.w * 0.63, y0 = 385, H = 310, at = lerp(v.w * 0.96, tip + 60, part(v.u, 0, 0.36)), wait = part(v.u, 0.34, 0.42), jump = clamp((v.u - 0.76) / 0.2), sea = 850
    const weight = v.u > 0.76 ? -0.7 * Math.exp(-jump * 5) * Math.cos(jump * 22) : wait * (0.5 + 0.5 * Math.sin((v.t / BEAT) * TAU)), dip = 34 * weight
    box(g, v.w * 0.94, y0, 300, 800, 0, c.a); path(g, [[v.w * 0.95, y0 - 4], [tip, y0 + dip], [tip, y0 + 24 + dip], [v.w * 0.95, y0 + 26]], c.a)
    const yb = (px: number) => y0 + dip * clamp((v.w * 0.95 - px) / (v.w * 0.95 - tip))
    if (jump <= 0) him(g, blend(walk((v.w - at) / H), calm(v, { ...SIDE, nod: 0.4, hip: 50 - 5 * weight, ha: [-2, 48 + 3 * weight], hb: [9, 48 + 5 * weight] }), wait), at, yb(at), H, c.a, c.b, { flip: true })
    else { const turn = -2.5 * smooth(jump), px = at - 90 * jump, my = y0 - H / 2 - 190 * Math.sin(Math.PI * Math.min(1, jump * 0.62)) + 760 * jump * jump; g.save(); g.beginPath(); g.rect(-90, -200, v.w + 180, sea + 200); g.clip(); him(g, blend(CHEER, { ...SIDE, hip: 40, lean: 0.9, fa: [10, 26], fb: [14, 30], ha: [24, 60], hb: [28, 62] }, Math.sin(Math.PI * jump)), px - (H / 2) * Math.sin(turn), my + (H / 2) * Math.cos(turn), H, c.a, c.b, { flip: true, turn }); g.restore()
      if (jump > 0.86) for (let i = 0; i < 9; i++) { const k = (jump - 0.86) / 0.14, a = -Math.PI * (0.12 + 0.095 * i); disc(g, px + Math.cos(a) * 190 * k, sea + Math.sin(a) * 200 * k, 13 * (1.2 - k), c.a) } }
    path(g, [...swell(v, sea, 9), [v.w + 60, 1100], [-60, 1100]], c.b); for (let i = 0; i < 5; i++) path(g, swell(v, sea + i * 36, 9, i), i ? c.deep : c.a, 8)
    return left(v, 'ink', 500)
  },
  heart(g, v, c) {
    // it hangs and swings and beats; a door in it opens, she looks out, and it begins to close
    const x = v.w * 0.75, sw = v.still ? 0 : 0.08 * Math.sin((v.t / BEAT) * Math.PI / 2), beat = 1 + 0.06 * hit(v) + 0.035 * hit(v, 1, 0.75), o = part(v.u, 0.12, 0.4) * (1 - 0.55 * part(v.u, 0.8, 1))
    g.save(); g.translate(x, -60); g.rotate(sw); path(g, [[-110, 0], [-110, 330]], c.a, 8); path(g, [[110, 0], [110, 330]], c.a, 8); g.translate(0, 580); g.scale(beat * 1.16, beat * 1.16)
    g.fillStyle = c.a; g.beginPath(); g.moveTo(0, 290); g.bezierCurveTo(-370, 30, -290, -270, -80, -250); g.bezierCurveTo(-24, -240, 0, -196, 0, -160); g.bezierCurveTo(0, -196, 24, -240, 80, -250); g.bezierCurveTo(290, -270, 370, 30, 0, 290); g.fill()
    box(g, -74, -110, 148, 250, [74, 74, 0, 0], c.b); g.save(); g.beginPath(); g.roundRect(-74, -110, 148, 250, [74, 74, 0, 0]); g.clip(); her(g, calm(v, blend(STAND, { ...STAND, hb: [17, 92], eb: 1 }, part(v.u, 0.45, 0.55) * (0.85 + 0.15 * Math.sin(v.t / 130)))), 0, 142, 205, c.a, c.b)
    box(g, -74, -110, 148 * (1 - o), 250, 0, c.a); path(g, [[-74 + 148 * (1 - o), -110], [-74 + 148 * (1 - o), 140]], c.b, 5); g.restore(); if (o < 0.9) disc(g, -74 + 148 * (1 - o) - 20, 26, 7, c.b)
    g.restore(); return left(v)
  },
  clock(g, v, c) {
    // the hands run, he runs with them, and the shutter comes down on the last beats
    const x = v.w * 0.75, y = 500, r = 356, a = v.still ? 1 : v.u * TAU * 2.4; disc(g, x, y, r, c.a); for (let i = 0; i < 12; i++) { const q = (i / 12) * TAU; path(g, [[x + Math.cos(q) * r * 0.82, y + Math.sin(q) * r * 0.82], [x + Math.cos(q) * r * 0.94, y + Math.sin(q) * r * 0.94]], c.b, i % 3 ? 9 : 20) }
    g.lineCap = 'round'; path(g, [[x, y], [x + Math.cos(a / 12 - 1.2) * r * 0.5, y + Math.sin(a / 12 - 1.2) * r * 0.5]], c.b, 28); path(g, [[x, y], [x + Math.cos(a - 1.57) * r * 0.76, y + Math.sin(a - 1.57) * r * 0.76]], c.b, 16); disc(g, x, y, 28, c.b); g.lineCap = 'butt'
    const s = (part(v.u, 0.7, 0.96) * 0.74 + 0.03 * hit(v) * part(v.u, 0.66, 0.72)) * r * 2, n = 9; if (s > 1) { g.save(); g.beginPath(); g.rect(x - r - 24, y - r - 12, r * 2 + 48, s + 12); g.clip(); g.fillStyle = c.b; g.fillRect(x - r - 24, y - r - 12, r * 2 + 48, s + 12); for (let i = 0; i < n + 3; i++) path(g, [[x - r - 24, y - r + s - i * 58], [x + r + 24, y - r + s - i * 58]], i ? c.deep : c.a, i ? 5 : 18); g.restore() }
    return left(v)
  },
  simmer(g, v, c) {
    // steam, and lips that close to a kiss and open again
    const x = v.w * 0.74, y = 650, p = v.still ? 0 : part(v.u, 0.3, 0.5) - part(v.u, 0.68, 0.86), w = lerp(320, 225, p) * (1 + 0.02 * hit(v)), o = lerp(46, 7, p) + 12 * hit(v) * (1 - p), f = lerp(1, 0.98, p)
    for (let i = 0; i < 5; i++) { const q: P[] = [], k = v.still ? 1 : part(v.u, i * 0.04, 0.35 + i * 0.05); for (let j = 0; j <= 26 * k; j++) q.push([x - 230 + i * 115 + (10 + j * 1.5) * Math.sin(j * 0.42 + i * 1.9 - v.t / 300), 440 - j * 21]); if (q.length > 1) { g.lineCap = 'round'; g.lineJoin = 'round'; path(g, q, i % 2 ? c.deep : c.a, 17) } }
    g.fillStyle = c.a; g.beginPath(); g.moveTo(x - w, y); g.bezierCurveTo(x - w * 0.66, y - 120 * f, x - w * 0.3, y - 190 * f, x, y - 112 * f - o * 0.4); g.bezierCurveTo(x + w * 0.3, y - 190 * f, x + w * 0.66, y - 120 * f, x + w, y); g.bezierCurveTo(x + w * 0.52, y + 225 * f + o, x - w * 0.52, y + 225 * f + o, x - w, y); g.fill()
    g.fillStyle = c.b; g.beginPath(); g.moveTo(x - w * 0.8, y + 2); g.bezierCurveTo(x - w * 0.3, y - 10 - o, x + w * 0.3, y - 10 - o, x + w * 0.8, y + 2); g.bezierCurveTo(x + w * 0.3, y + 12 + o * 1.4, x - w * 0.3, y + 12 + o * 1.4, x - w * 0.8, y + 2); g.fill()
    g.lineCap = 'round'; g.strokeStyle = c.deep; g.lineWidth = 12; g.beginPath(); g.moveTo(x - w * 0.24, y + 150 * f); g.quadraticCurveTo(x, y + 172 * f, x + w * 0.24, y + 150 * f); g.stroke()
    return left(v)
  },
  edge(g, v, c) {
    // on the very edge, arms going round; the ground gives a little; he steps back
    const x = v.w * 0.7, y = 640, back = part(v.u, 0.76, 0.96), wob = v.still ? 0.1 : (0.13 * Math.sin(v.t / 260) + 0.1) * (1 - back), H = 420, px = x + 22 + 190 * back, w = v.t / 190, arms: Body = { ...SIDE, w: 4, lean: wob, nod: -wob, fa: [-5, 0], fb: [4, 0], ha: [-4 + 31 * Math.cos(w), 77 + 31 * Math.sin(w)], hb: [4 - 31 * Math.cos(w), 77 - 31 * Math.sin(w)], ea: 0.2, eb: 0.2 }
    path(g, [[v.w + 90, y], [x - 20, y], [x + 50, y + 120], [x + 10, y + 210], [x + 90, 1100], [v.w + 90, 1100]], c.a)
    const drop = clamp((v.u - 0.42) / 0.4); g.save(); g.translate(-30 * drop, 620 * drop * drop); g.translate(x + 10, y + 40); g.rotate(-1.4 * drop); g.translate(-x - 10, -y - 40); path(g, [[x - 20, y], [x - 92, y + 6], [x - 30, y + 84], [x + 34, y + 96]], c.a); g.restore()
    him(g, blend(arms, walk(-(190 * back) / H), v.still ? 0 : part(v.u, 0.74, 0.8)), px, y + 2, H, c.a, c.b, { flip: true })
    for (let i = 0; i < 9; i++) { const k = ((v.still ? 0.4 : v.t / 1500) + rnd(i)) % 1, yy = y + 30 + 520 * k * k, s = 8 + 12 * rnd(i + 2); g.save(); g.translate(x - 30 - 80 * rnd(i + 4), yy); g.rotate(k * 6 + i); path(g, [[-s, s * 0.6], [0, -s], [s, s * 0.7]], c.a); g.restore() }
    return left(v, 'ink', 430)
  },
  kiss(g, v, c) {
    // closer on every beat, and never quite
    const k = v.still ? 0.8 : clamp(Math.floor(v.u * 6) / 6 + smooth(((v.u * 6) % 1) * 2.4) / 6), gap = lerp(330, 17, k), x = v.w * 0.5, shut = part(v.u, 0.55, 0.7), y = 930
    profile(g, x - 86 - gap / 2, y, 600, c.a, { eye: c.b, lid: shut, turn: 0.05 * k }); profile(g, x + 86 + gap / 2, y, 600, c.deep, { flip: true, her: true, eye: c.b, lid: shut, turn: -0.04 * k, wind: 0.3 * Math.sin(v.t / 700) })
    if (!v.still) for (let i = 0; i < 3; i++) ring(g, x, y - 178, 20 + i * 46 + 60 * (1 - hit(v)), c.a, 5 * hit(v) * shut)
    return { x: v.w / 2, y: 182, w: v.w * 0.86, h: 300, align: 'center', on: 'ink' }
  },
  mirror(g, v, c) {
    // the other one does what he does, until it turns and walks off
    const y = 560, x = v.w * 0.74, H = 440, wave = calm(v, blend(SIDE, { ...REACH, hip: 48, lean: 0.05, fa: [-6, 0], fb: [6, 0], pa: 0, hb: [27, 92 + 5 * Math.sin(v.t / 150)] }, part(v.u, 0.05, 0.2) - part(v.u, 0.6, 0.75))), off = 330 * part(v.u, 0.42, 1)
    g.fillStyle = c.a; g.fillRect(-90, y, v.w + 180, 560); him(g, wave, x, y + 2, H, c.a, c.b)
    g.save(); g.translate(0, 2 * y); g.scale(1, -1); him(g, v.still ? wave : blend(wave, walk(off / H), part(v.u, 0.4, 0.47)), x + off, y, H, c.b, c.a); g.restore()
    for (let i = 0; i < 3; i++) path(g, swell(v, y + 34 + i * 44, 3, i).filter((_, j) => (j + i * 5) % 15 > 8), c.deep, 6)
    return { ...left(v, 'ink', 290), h: 480 }
  },
  together(g, v, c) {
    // from both ends of the floor into one light, and they hold hands
    const k = v.still ? 1 : clamp(v.u / 0.62), x = v.w * 0.5, H = 470, far = v.w * 0.36, d = lerp(far, 82, 1 - (1 - k) ** 1.35), met = part(v.u, 0.58, 0.68), y = 905
    disc(g, x, 640, 60 + 235 * part(v.u, 0, 0.7) + 7 * hit(v, 2), c.deep)
    const hold = (b: Body): Body => ({ ...b, hb: [17.4, 50], eb: -0.4, nod: 0.12 }); him(g, blend(walk((far - d) / H), calm(v, hold(SIDE)), v.still ? 1 : met), x - d, y, H, c.a, c.deep); her(g, blend(walk((far - d) / H), calm(v, hold(SIDE)), v.still ? 1 : met), x + d, y, H * 0.95, c.a, c.deep, { flip: true, wind: 0.6 * (1 - met) })
    floor(g, v, y, c.a, 0); return { x: v.w / 2, y: 172, w: v.w * 0.86, h: 290, align: 'center', on: 'ink' }
  },
  door(g, v, c) {
    // it opens, she is standing in it, and holds out a hand
    const x = v.w * 0.76, k = v.still ? 1 : part(v.u, 0.04, 0.42)
    doorway(g, x, k, c, () => her(g, calm(v, blend(SIDE, { ...REACH, hip: 49, lean: 0.06, fa: [-5, 0], fb: [6, 0], pa: 0, hb: [31, 66] }, part(v.u, 0.5, 0.68))), x + 14, 888, 520, c.b, c.a, { flip: true }))
    return left(v, 'ink', 380)
  },
  busy(g, v, c) {
    // somebody else has the strings
    const x = v.w * 0.74, H = 520, y = 870, s = v.still ? 0.4 : Math.sin((v.t / BEAT) * Math.PI), q = v.still ? 0 : Math.sin((v.t / BEAT) * Math.PI * 0.5), tilt = 0.16 * s, hy = 118 + 16 * Math.abs(s)
    const b: Body = { ...STAND, x: 2 * q, hip: 49 - 2 * Math.abs(s), lean: 0.06 * q, nod: -0.2 * q, fa: [-7, Math.max(0, s) * 20], fb: [7, Math.max(0, -s) * 20], ha: [-25, 76 + 20 * s], hb: [25, 76 - 20 * s], ka: -0.8, kb: 0.8, ea: -0.6, eb: 0.6 }, at = (p: P): P => [x + (p[0] * H) / 100, y - (p[1] * H) / 100]
    g.save(); g.translate(x, hy); g.rotate(tilt); box(g, -190, -11, 380, 22, 8, c.a); box(g, -11, -70, 22, 120, 8, c.a); g.restore()
    const end = (k: number): P => [x + Math.cos(tilt) * k, hy + Math.sin(tilt) * k]; path(g, [end(-180), at(b.ha)], c.a, 4); path(g, [end(180), at(b.hb)], c.a, 4); path(g, [end(0), at([b.x, 99])], c.a, 4); path(g, [end(-90), at([-9, 30 + b.fa[1]])], c.a, 4); path(g, [end(90), at([9, 30 + b.fb[1]])], c.a, 4)
    him(g, b, x, y, H, c.a, c.b); path(g, [[v.w * 0.53, y + 10], [v.w + 90, y + 4]], c.a, 10)
    return left(v)
  },
  receiver(g, v, c) {
    // off the hook and swinging; it rings; he jumps for it and does not reach
    const x = v.w * 0.76, sw = v.still ? 0.1 : Math.sin(v.t / 760) * 0.2, y = 960, H = 330, k = hop(v)
    g.save(); g.translate(x, -60); g.rotate(sw); const q: P[] = []; for (let i = 0; i <= 90; i++) q.push([Math.sin(i * 0.9) * 26, i * (3.5 + 0.3 * k)]); g.lineJoin = 'round'; path(g, q, c.a, 8); g.translate(0, 318 + 27 * k)
    g.rotate(sw * 0.8 + 0.2 + 0.05 * hit(v) * Math.sin(v.t / 22)); g.strokeStyle = c.a; g.lineWidth = 62; g.lineCap = 'round'; g.beginPath(); g.arc(120, 150, 190, Math.PI * 0.72, Math.PI * 1.28); g.stroke(); for (const s of [-1, 1]) { g.save(); g.translate(-6, 150 + s * 146); g.rotate(s * 0.32); box(g, -26, -50, 116, 100, 26, c.a); g.restore() }
    for (let i = 1; i < 4; i++) { g.globalAlpha = hit(v, 2); g.strokeStyle = c.deep; g.lineWidth = 13; for (const s of [-1, 1]) { g.beginPath(); g.arc(90, 150 + s * 146, 40 + i * 36, -0.55, 0.55); g.stroke() } } g.globalAlpha = 1; g.restore()
    him(g, blend({ ...SIDE, hip: 42, lean: 0.2, nod: -0.5, ha: [-10, 50], hb: [4, 48] }, { ...SIDE, nod: -0.5, fa: [-9, 6], fb: [2, 2], pa: 0.8, pb: 0.8, ha: [4, 108], hb: [10, 112], ea: 1, eb: 1 }, v.still ? 1 : smooth(k * 1.6)), x - 120, y - 110 * k, H, c.a, c.b)
    floor(g, v, y, c.a, 0); return { ...left(v), w: v.w * 0.44 }
  },
  last(g, v, c) {
    // on hands and knees towards a door that is a line of light by the time he reaches out
    const k = v.still ? 0.6 : clamp(v.u * 1.04), dx = v.w * 0.88, w = lerp(230, 12, smooth(k)), y = 690, H = 500, go = (v.w * 0.6 - v.w * 0.18) * k
    path(g, [[dx - w / 2, y], [dx + w / 2, y], [dx - w * 0.4 - 160, 1100], [dx - w * 2.2 - 420, 1100]], c.deep); floor(g, v, y, c.a, 4); path(g, [[dx - w / 2, y], [dx + w / 2, y], [dx - w * 0.2 - 220, 1100], [dx - w * 1.8 - 420, 1100]], c.deep); box(g, dx - w / 2, 120, w, y - 118, 0, c.a)
    const r = part(v.u, 0.84, 0.96), b = crawl(go / H, -0.95); him(g, blend(b, { ...b, hb: [44, 40], nod: -1.1 }, r), v.w * 0.18 + go, 958, H, c.b, c.a)
    return { x: v.w * 0.42, y: 340, w: v.w * 0.7, h: 500, align: 'center', on: 'ink' }
  },
  road(g, v, c, take) {
    // he walks and the lamps go past
    const H = 400, d = v.still ? 0.3 : v.s / 1400, y = 806, x = v.w * lerp(0.62, 0.72, v.u), sit = take % 3 === 1, off = sit ? 0 : d * H
    for (let i = 0; i < 6; i++) { const L = 520, px = ((i * L - off * 1 + 40 * L) % (6 * L)) - L; path(g, [[px, y], [px, y - 330], [px + 26, y - 352], [px + 88, y - 352]], c.deep, 13); path(g, [[px + 60, y - 344], [px + 116, y - 344], [px + 150, y], [px + 20, y]], c.deep) }
    floor(g, v, y, c.a, 0); if (sit) { box(g, x - 150, y - 118, 300, 18, 6, c.a); box(g, x - 130, y - 110, 16, 112, 0, c.a); box(g, x + 114, y - 110, 16, 112, 0, c.a); him(g, calm(v, blend(SIT, SLUMP, part(v.u, 0.3, 0.7))), x - 40, y + 6, H * 1.12, c.a, c.b) } else him(g, walk(d + (v.w * 0.1 * v.u) / H, { nod: 0.2 }), x, y + 4, H, c.a, c.deep)
    return topMid(v, 'ink', 330, 215)
  },
  rest(g, v, c, take) {
    const m = take % 3, t = v.still ? 0 : v.t, x = v.w * 0.5
    if (m === 0) { for (let i = 0; i < 9; i++) { const k = ((t / BEAT / 9 + i / 9) % 1); ring(g, x, 560, 1050 * k, i % 2 ? c.deep : c.a, 6 + 16 * k) } disc(g, x, 560, 210, c.b); him(g, calm(v, { ...STAND, nod: 0.18 * hit(v), hip: 50 - 2.4 * hit(v) }), x, 740, 390, c.a, c.b) }
    else if (m === 1) { floor(g, v, 740, c.a, 30); const go = v.w * 0.55 * v.u; him(g, crawl(go / 560, -0.9), v.w * 0.2 + go, 960, 560, c.b, c.a) }
    else { const spin = t / 1500; record(g, x, 1090, 640, -spin, c.a, c.b); him(g, walk((spin * 640) / 300, { nod: 0.15 * hit(v) }), x, 454, 300, c.a, c.b) }
    return topMid(v)
  },
  outro(g, v, c) {
    // nobody picked up: he gets off the floor, walks out of the light, and it goes down to one red point
    const s = v.s / 1000, x = v.w * 0.5, k = smooth((s - 4) / 10), y = lerp(866, 1090, smooth((s - 7) / 8)), H = 400, up = smooth((s - 0.4) / 1.5), go = Math.max(0, s - 2.2) * 150
    disc(g, x, 520, lerp(300, 7, k) * (1 + 0.05 * hit(v, 2)), c.a); floor(g, v, y, c.a, 6)
    if (s < 14) { const px = x - 60 + go, b = blend(v.still ? SIDE : crawl(0, -0.4), SIDE, up), dark = Math.abs(px - x) < lerp(300, 7, k) - 40; him(g, blend(b, walk(go / H, { nod: 0.3 }), smooth((s - 2) / 0.5)), px, y + 4, H, dark ? c.b : c.a, dark ? c.a : c.b) }
    for (let i = 0; i < 46; i++) { const l = ((v.still ? 0.4 : v.t / 9000) + rnd(i)) % 1; g.globalAlpha = (1 - l) * 0.9 * smooth(s / 3) * (1 - smooth((s - 16) / 10)); disc(g, v.w * rnd(i * 3) + 30 * Math.sin(l * 6 + i), 1000 - l * 940, 3 + 6 * rnd(i * 5) * (1 - l), i % 3 ? c.a : c.deep) } g.globalAlpha = 1
    return topMid(v)
  },
}

/** how a picture takes over from the one before: a shape that grows, taken from what it is about */
type Wipe = 'disc' | 'rise' | 'slit' | 'slant' | 'jaws'
const WIPES: Partial<Record<WCue['scene'], Wipe>> = { cheeks: 'disc', teeth: 'jaws', deep: 'rise', tune: 'disc', repeat: 'disc', secrets: 'disc', clock: 'disc', morning: 'rise', spill: 'rise', leaving: 'slit', door: 'slit', last: 'slit', heart: 'disc', kiss: 'jaws', together: 'jaws', mirror: 'rise', guts: 'rise', outro: 'disc', rest: 'disc' }
export const WIPE_MS = 320
/** clips to the part of the window the new picture has by `k` (0..1); returns nothing, save and restore round it */
export function wipe(g: G, w: number, scene: WCue['scene'], k: number, flip: boolean) {
  const e = 1 - (1 - k) ** 2.4, x = w * (flip ? 0.26 : 0.74), kind = WIPES[scene] ?? 'slant'
  g.beginPath()
  if (kind === 'disc') g.arc(x, 520, e * w * 1.02, 0, TAU)
  else if (kind === 'rise') { const y = 1090 - 1200 * e; g.moveTo(-10, 1100); for (let i = 0; i <= 30; i++) g.lineTo((w * i) / 30, y + 26 * Math.sin(i * 0.6 + k * 5) * (1 - e)); g.lineTo(w + 10, 1100) }
  else if (kind === 'slit') g.rect(x - e * w * 0.78, -10, e * w * 1.56, 1020)
  else if (kind === 'jaws') { g.rect(-10, -10, w + 20, 512 * e); g.rect(-10, 1010 - 512 * e, w + 20, 512 * e) }
  else { const p = (w + 420) * e; if (flip) { g.moveTo(w + 10, -10); g.lineTo(w - p + 300, -10); g.lineTo(w - p, 1010); g.lineTo(w + 10, 1010) } else { g.moveTo(-10, -10); g.lineTo(p, -10); g.lineTo(p - 300, 1010); g.lineTo(-10, 1010) } }
  g.clip()
}
