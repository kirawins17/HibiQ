/**
 * The startup film, drawn on one canvas. Small square bits gather into the HibiQ logo; the camera
 * flies into the hole of the red Q and down a tunnel of the same red bits, through one swell of red
 * light; out of it the bits settle into a big Q that stands in for the word "queue".
 *
 * Fast flashing, red above all, can cause seizures (WCAG 2.3.1), and big letters sweeping past a dark
 * screen flash as surely as a lamp does. So the white letters dissolve before they grow large, the red
 * rises once and falls once, and the glares are small and slow. tests/intro-flash.mjs counts the
 * flashes: run it after any change here.
 */
export const W = 640
export const H = 199
/** when each part starts, in ms */
export const T = { hold: 980, dive: 1160, through: 2010, out: 2560, ready: 3330, lift: 4420, end: 4880 }
export const CALM = { ready: 750, lift: 1900, end: 2250 }
const CELL = 4
const BG: [number, number, number] = [9, 8, 13]
const RED: [number, number, number] = [196, 14, 24]
/** the middle of the Q's hole, in logo units */
const HOLE = { x: 463, y: 72 }
/** the Q itself: ring, tail and orbit */
const Q_BOX = { x0: 405, x1: 626, y0: 12, y1: 171 }
/** the light lines under the word reach into that box; they are not part of the Q */
const inQ = (b: Bit) => b.red && b.x > Q_BOX.x0 && b.x < Q_BOX.x1 && b.y > Q_BOX.y0 && b.y < Q_BOX.y1 && !(b.y > 143 && b.x < 548)
export const Q_MID = { x: 500, y: 92 }

const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 4
const smooth = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x) }

/**
 * How far the camera has gone; it passes the logo at 1. Up to there the Q grows at an even, quickening
 * pace until it fills the window; then the tunnel rushes by and slows as it opens out.
 */
export function camera(t: number): number {
  const near = Math.exp(-4.2 * clamp01((t - T.dive) / (T.through - T.dive)) ** 1.7)
  const u = clamp01((t - T.through + 90) / (T.out - T.through + 90))
  const glide = Math.max(0, t - T.out) / 1000
  return 1 - near + 4.6 * (u * u * (1.6 - 0.6 * u)) + 0.5 * (1 - Math.exp(-glide * 2.4))
}
/** the red light, 0 to 1: one rise, one fall */
export const redness = (t: number) => smooth((t - T.through + 470) / 700) * (1 - smooth((t - T.out + 40) / 520))

interface Bit { x: number; y: number; red: boolean; a: number; sx: number; sy: number; spin: number; delay: number }
interface TunnelBit { x: number; y: number; z: number; s: number; a: number }
interface Glare { x: number; y: number; z: number; r: number; at: number }
export interface Scene { bits: Bit[]; q: Bit[]; tunnel: TunnelBit[]; glares: Glare[]; flare: HTMLCanvasElement }

/** one bit per cell of the logo, as bright as that cell is */
export function bitsFrom(d: ArrayLike<number>, w: number, h: number, rnd = Math.random): Bit[] {
  const out: Bit[] = []
  for (let y = 0; y + CELL <= h; y += CELL)
    for (let x = 0; x + CELL <= w; x += CELL) {
      let light = 0, r = 0, g = 0
      for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
        const k = ((y + j) * w + x + i) * 4
        const a = d[k + 3] / 255
        light += (Math.max(d[k], d[k + 1], d[k + 2]) / 255) * a
        r += d[k] * a
        g += d[k + 1] * a
      }
      light /= CELL * CELL
      if (light < 0.2) continue
      const ang = rnd() * Math.PI * 2
      const far = 240 + rnd() * 560
      const red = r > g * 1.8
      out.push({
        x: x + CELL / 2, y: y + CELL / 2, red, a: Math.min(1, 0.35 + light),
        sx: x + Math.cos(ang) * far, sy: y + Math.sin(ang) * far * 0.6, spin: (rnd() - 0.5) * 7,
        // the letters gather left to right and the Q lands last
        delay: (x / w) * 260 + rnd() * 130,
      })
    }
  return out
}

export function makeScene(img: HTMLImageElement, rnd = Math.random): Scene {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, W, H)
  const bits = bitsFrom(g.getImageData(0, 0, W, H).data, W, H, rnd)
  const q = bits.filter(inQ).map((b) => {
    const ang = rnd() * Math.PI * 2
    const far = 120 + rnd() * 620
    return { ...b, sx: Q_MID.x + Math.cos(ang) * far, sy: Q_MID.y + Math.sin(ang) * far, delay: rnd() * 220 }
  })
  // the tunnel: rings the size of the Q's, one after another
  const tunnel: TunnelBit[] = []
  for (let i = 0; i < 24; i++) {
    const n = 58
    for (let j = 0; j < n; j++) {
      if (rnd() < 0.22) continue
      const ang = (j / n) * Math.PI * 2 + i * 0.12
      const r = 50 + rnd() ** 2 * 30
      tunnel.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r * 0.94, z: 0.45 + i * 0.22 + rnd() * 0.2, s: 2.4 + rnd() * 3.2, a: 0.35 + rnd() * 0.65 })
    }
  }
  const glares: Glare[] = Array.from({ length: 8 }, (_, i) => {
    const ang = rnd() * Math.PI * 2
    return { x: Math.cos(ang) * 44, y: Math.sin(ang) * 44, z: 0.8 + i * 0.5 + rnd() * 0.3, r: 34 + rnd() * 40, at: 500 + i * 60 + rnd() * 60 }
  })
  const flare = document.createElement('canvas')
  flare.width = flare.height = 128
  const f = flare.getContext('2d')!
  const grd = f.createRadialGradient(64, 64, 0, 64, 64, 64)
  // falls away like light, with no edge to see
  for (let i = 0; i <= 12; i++) grd.addColorStop(i / 12, `rgba(255, ${Math.round(170 - i * 11)}, ${Math.round(150 - i * 10)}, ${(0.95 * Math.exp(-((i / 12) ** 1.1) * 5.2) * (1 - i / 12)).toFixed(3)})`)
  f.fillStyle = grd
  f.fillRect(0, 0, 128, 128)
  return { bits, q, tunnel, glares, flare }
}

/** where the logo rests on the page: its corner and scale */
export interface Spot { x: number; y: number; s: number }

export function drawScene(g: CanvasRenderingContext2D, scene: Scene, t: number, vw: number, vh: number, dpr: number, spot: Spot) {
  const veil = 1 - smooth((t - T.lift) / (T.end - T.lift))
  const red = redness(t)
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.clearRect(0, 0, vw, vh)
  const mix = BG.map((v, i) => Math.round(v + (RED[i] - v) * red * 0.86))
  g.fillStyle = `rgba(${mix.join(',')}, ${veil})`
  g.fillRect(0, 0, vw, vh)

  const cam = camera(t)
  // the camera turns towards the Q as it sets off
  const aim = smooth((t - T.dive) / 520)
  const fx = (vw / 2 - spot.x) / spot.s * (1 - aim) + HOLE.x * aim
  const fy = (vh / 2 - spot.y) / spot.s * (1 - aim) + HOLE.y * aim
  const put = (x: number, y: number, size: number, spin: number) => {
    if (!spin) return g.fillRect(x - size / 2, y - size / 2, size, size)
    const [c, s] = [Math.cos(spin) * dpr, Math.sin(spin) * dpr]
    g.setTransform(c, s, -s, c, x * dpr, y * dpr)
    g.fillRect(-size / 2, -size / 2, size, size)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  // the logo, until the camera has gone through it
  const near = 1 - cam
  if (near > 0.012) {
    const k = spot.s / near
    const fade = smooth((near - 0.03) / 0.3)
    // up close the gaps between the squares would blink past: they close, and the ring becomes one mass
    const solid = 1 - smooth((near - 0.35) / 0.4)
    const letters = 1 - smooth((t - T.dive + 60) / 360)
    for (const pass of [false, true]) {
      if (!pass && !letters) continue
      g.fillStyle = pass ? '#ff3b30' : '#f4f1ee'
      for (const b of scene.bits) {
        if (b.red !== pass) continue
        const e = easeOut((t - b.delay) / 760)
        if (e <= 0) continue
        const x = vw / 2 + (b.sx + (b.x - b.sx) * e - fx) * k
        const y = vh / 2 + (b.sy + (b.y - b.sy) * e - fy) * k
        const size = CELL * (0.82 + 0.2 * solid) * k * (1 + (1 - e) * 1.2)
        if (x < -size || y < -size || x > vw + size || y > vh + size) continue
        g.globalAlpha = (b.a + (0.85 - b.a) * solid) * Math.min(1, e * 1.5) * fade * (pass ? 1 : letters)
        put(x, y, size, (1 - e) * b.spin)
      }
    }
  }

  // the tunnel beyond it
  const deep = smooth((t - T.dive - 340) / 420) * (1 - smooth((t - T.out - 60) / 420)) * (1 - smooth(red / 0.75) * 0.94) // the red swallows it
  if (deep > 0) {
    g.fillStyle = red > 0.55 ? '#ff6a5c' : '#ff3b30'
    for (const b of scene.tunnel) {
      const d = b.z + 1 - cam
      if (d < 0.03 || d > 3.4) continue
      const k = spot.s / d
      const [x, y, size] = [vw / 2 + b.x * k, vh / 2 + b.y * k, Math.min(90, b.s * k)]
      if (x < -size || y < -size || x > vw + size || y > vh + size) continue
      g.globalAlpha = deep * b.a * clamp01(d / 0.14) * clamp01((3.4 - d) / 2.2)
      put(x, y, size, Math.atan2(b.y, b.x))
    }
    g.globalCompositeOperation = 'lighter'
    for (const f of scene.glares) {
      const life = (t - T.dive - f.at) / 900
      if (life <= 0 || life >= 1) continue
      const d = Math.max(0.16, f.z + 1 - cam)
      const r = Math.min(Math.min(vw, vh) * 0.2, (f.r * spot.s) / d)
      const k = spot.s / Math.max(0.35, d)
      const [x, y, glow] = [vw / 2 + f.x * k * 2.4, vh / 2 + f.y * k * 2, Math.sin(life * Math.PI)]
      g.globalAlpha = glow * 0.75
      g.drawImage(scene.flare, x - r, y - r, r * 2, r * 2)
      // the logo's own thin streaks of light
      g.globalAlpha = glow * 0.9
      g.drawImage(scene.flare, x - r * 2.6, y - r * 0.05, r * 5.2, r * 0.1)
    }
    g.globalCompositeOperation = 'source-over'
  }

  // out of the red: the big Q
  if (t > T.out - 120) {
    const s = qScale(vw, vh)
    const swell = 1 + 0.05 * Math.sin(clamp01((t - T.ready) / 420) * Math.PI) // it answers when the words change
    const gone = smooth((t - T.lift) / (T.end - T.lift))
    g.fillStyle = '#ff3b30'
    for (const b of scene.q) {
      const e = easeOut((t - T.out + 120 - b.delay) / 620)
      if (e <= 0) continue
      const x = vw / 2 + (b.sx + (b.x - b.sx) * e - Q_MID.x) * s * swell * (1 + gone * 0.5)
      const y = vh / 2 + (b.sy + (b.y - b.sy) * e - Q_MID.y) * s * swell * (1 + gone * 0.5)
      g.globalAlpha = b.a * e * (1 - gone)
      put(x, y, CELL * 0.82 * s * (1 + (1 - e) * 2), (1 - e) * b.spin)
    }
  }
  g.globalAlpha = 1
}

/** the big Q's size: pixels per logo unit */
export const qScale = (vw: number, vh: number) => Math.min((vh * 0.34) / (Q_BOX.y1 - Q_BOX.y0), (vw * 0.27) / (Q_BOX.x1 - Q_BOX.x0))
