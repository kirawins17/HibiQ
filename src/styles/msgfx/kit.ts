import { rng } from '@/core/util'
import { edgeKick } from '@/ui/edgeBus'

/**
 * Shared kit for the message effects: maths, colour, cached sprites (painted once, then only
 * drawImage per frame) and the Stage, which lets an effect push, light, flash and coat the real
 * chat bubbles through CSS properties instead of React state.
 */
export type RGB = [number, number, number]
export interface Env {
  W: number
  H: number
  dpr: number
  r: () => number
  pal: string[]
  layout: number
  col: { l: number; r: number }
  /** 1 normally, about 0.55 in the low power profile: scales particle counts */
  q: number
  st: Stage
}
export interface Run {
  dur: number
  /** how the canvas composites with the page: light effects use screen, solid things do not */
  blend: 'screen' | 'normal'
  /** draw one frame at age t (seconds); dt is the clamped step */
  frame: (g: CanvasRenderingContext2D, t: number, dt: number) => void
}

export { rng as mulberry }
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const TAU = Math.PI * 2
export const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)]
/** fade in, hold, fade out */
export const env = (t: number, dur: number, inn = 0.25, out = 0.7) => clamp(t / inn) * clamp((dur - t) / out)

// ---------- colour ----------
const rgbCache = new Map<string, RGB>()
export const rgb = (c: string): RGB => {
  let v = rgbCache.get(c)
  if (v) return v
  if (c[0] === '#') {
    let h = c.slice(1)
    if (h.length === 3) h = [...h].map((x) => x + x).join('')
    const n = parseInt(h.slice(0, 6), 16)
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  } else {
    const m = c.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255]
    v = [m[0] ?? 255, m[1] ?? 255, m[2] ?? 255]
  }
  rgbCache.set(c, v)
  return v
}
export const hex = ([r, g, b]: RGB) => '#' + [r, g, b].map((x) => Math.round(clamp(x, 0, 255)).toString(16).padStart(2, '0')).join('')
/** move a colour toward black (to = 0) or white (to = 255) */
export const mix = (c: string, to: number, k: number) => hex(rgb(c).map((v) => lerp(v, to, k)) as RGB)
export const rgba = (c: string, a: number) => {
  const [r, g, b] = rgb(c)
  return `rgba(${r},${g},${b},${a})`
}
/** rotate the hue of a colour by `deg` and optionally push its saturation and lightness */
export function shift(c: string, deg: number, light = 0): string {
  let [r, g, b] = rgb(c).map((x) => x / 255)
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn
  let h = 0
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + deg + 720) % 360
  const L = clamp(l + light, 0.05, 0.95), S = Math.max(s, 0.6)
  const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs(((h / 60) % 2) - 1)), m = L - C / 2
  ;[r, g, b] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X]
  return hex([(r + m) * 255, (g + m) * 255, (b + m) * 255])
}
/** a five colour palette from the album's two accents */
export const albumPal = (a: string, b: string) => [a, b, shift(a, 38, 0.06), shift(b, -42, 0.1), mix(a, 255, 0.55)]

// ---------- cached sprites ----------
const cache = new Map<string, HTMLCanvasElement>()
export function sprite(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  let c = cache.get(key)
  if (!c) {
    c = document.createElement('canvas')
    c.width = w
    c.height = h
    draw(c.getContext('2d')!)
    cache.set(key, c)
  }
  return c
}
/** paint `draw` into a padded canvas, optionally defocused (depth of field) */
export const soft = (key: string, size: number, blur: number, draw: (g: CanvasRenderingContext2D, s: number) => void) =>
  sprite(key + '|' + blur, size, size, (g) => {
    if (blur) g.filter = `blur(${blur}px)`
    draw(g, size)
  })

/** a soft round light: hot white-tinted centre, colour mid, transparent edge */
export const glow = (c: string) => sprite('glow' + c, 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  gr.addColorStop(0, mix(c, 255, 0.8))
  gr.addColorStop(0.12, rgba(c, 0.85))
  gr.addColorStop(0.35, rgba(c, 0.32))
  gr.addColorStop(0.65, rgba(c, 0.08))
  gr.addColorStop(1, rgba(c, 0))
  g.fillStyle = gr
  g.fillRect(0, 0, 128, 128)
})
/** a four point star flare with an anamorphic streak, for glints and hot sparks */
export const flare = (c: string) => sprite('flare' + c, 128, 128, (g) => {
  g.globalCompositeOperation = 'lighter'
  const spike = (sx: number, sy: number, a: number) => {
    g.save()
    g.translate(64, 64)
    g.scale(sx, sy)
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 64)
    gr.addColorStop(0, `rgba(255,255,255,${a})`)
    gr.addColorStop(0.25, rgba(c, a * 0.5))
    gr.addColorStop(1, rgba(c, 0))
    g.fillStyle = gr
    g.fillRect(-64, -64, 128, 128)
    g.restore()
  }
  spike(1, 0.045, 1)
  spike(0.045, 1, 1)
  spike(0.6, 0.6, 0.5)
  spike(0.18, 0.18, 1)
})
/** a motion blur streak: hot head at the right, colour tail fading to the left */
const streak = (c: string) => sprite('streak' + c, 128, 32, (g) => {
  const gx = g.createLinearGradient(0, 0, 120, 0)
  gx.addColorStop(0, rgba(c, 0))
  gx.addColorStop(0.7, rgba(c, 0.55))
  gx.addColorStop(1, mix(c, 255, 0.7))
  g.fillStyle = gx
  g.fillRect(0, 0, 128, 32)
  g.globalCompositeOperation = 'destination-in'
  const gy = g.createLinearGradient(0, 0, 0, 32)
  gy.addColorStop(0, 'rgba(0,0,0,0)')
  gy.addColorStop(0.5, 'rgba(0,0,0,1)')
  gy.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = gy
  g.fillRect(0, 0, 128, 32)
  g.globalCompositeOperation = 'lighter'
  const h = g.createRadialGradient(114, 16, 0, 114, 16, 14)
  h.addColorStop(0, 'rgba(255,255,255,1)')
  h.addColorStop(1, rgba(c, 0))
  g.fillStyle = h
  g.fillRect(96, 0, 32, 32)
})
/** a light beam cross-section: white core, coloured halo, gaussian falloff; stretch along x */
export const beam = (c: string) => sprite('beam' + c, 8, 64, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 64)
  gr.addColorStop(0, rgba(c, 0))
  gr.addColorStop(0.25, rgba(c, 0.06))
  gr.addColorStop(0.42, rgba(c, 0.35))
  gr.addColorStop(0.485, mix(c, 255, 0.6))
  gr.addColorStop(0.5, '#ffffff')
  gr.addColorStop(0.515, mix(c, 255, 0.6))
  gr.addColorStop(0.58, rgba(c, 0.35))
  gr.addColorStop(0.75, rgba(c, 0.06))
  gr.addColorStop(1, rgba(c, 0))
  g.fillStyle = gr
  g.fillRect(0, 0, 8, 64)
})

// ---------- drawing helpers ----------
/** place a sprite centred at (x, y), rotated by `a`, scaled to w x h; resets to the base transform */
export function put(g: CanvasRenderingContext2D, dpr: number, img: CanvasImageSource, x: number, y: number, w: number, h: number, a = 0, alpha = 1) {
  if (alpha <= 0.004) return
  g.globalAlpha = Math.min(1, alpha)
  if (a) {
    const c = Math.cos(a) * dpr, s = Math.sin(a) * dpr
    g.setTransform(c, s, -s, c, x * dpr, y * dpr)
    g.drawImage(img, -w / 2, -h / 2, w, h)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
  } else g.drawImage(img, x - w / 2, y - h / 2, w, h)
}
export const drawGlow = (g: CanvasRenderingContext2D, c: string, x: number, y: number, r: number, a: number) => {
  if (a <= 0.003) return
  g.globalAlpha = Math.min(1, a)
  g.drawImage(glow(c), x - r, y - r, r * 2, r * 2)
}
/** a motion blurred particle: a streak whose length follows its speed, head at (x, y) */
export function drawStreak(g: CanvasRenderingContext2D, dpr: number, c: string, x: number, y: number, vx: number, vy: number, k: number, w: number, a: number) {
  const sp = Math.hypot(vx, vy)
  const len = Math.max(w * 2.2, sp * k)
  const ang = Math.atan2(vy, vx)
  // the sprite's head sits at 114/128 of its width: shift the centre back along the motion
  const off = len * (0.5 - 114 / 128)
  put(g, dpr, streak(c), x + Math.cos(ang) * off, y + Math.sin(ang) * off, len, w * 4, ang, a)
}
/** a soft beam from (x0, y0) to (x1, y1) */
export function drawBeam(g: CanvasRenderingContext2D, dpr: number, c: string, x0: number, y0: number, x1: number, y1: number, w: number, a: number) {
  const len = Math.hypot(x1 - x0, y1 - y0)
  put(g, dpr, beam(c), (x0 + x1) / 2, (y0 + y1) / 2, len, w, Math.atan2(y1 - y0, x1 - x0), a)
}

// ---------- the stage: the effect reaches into the conversation ----------
interface Bub {
  el: HTMLElement
  x: number; y: number; w: number; h: number
  ox: number; oy: number; vx: number; vy: number; rot: number; vr: number; sc: number; vs: number
  fl: number
  lr: number; lg: number; lb: number; lw: number; lx: number; ly: number
  la: number; cr: number; cg: number; cb: number; px: number; py: number
  out: string
}
const SPRING = 210, DAMP = 15
export class Stage {
  bubs: Bub[] = []
  private map = new Map<HTMLElement, Bub>()
  private lastRead = -1
  private coat = { wet: 0, frost: 0, glit: 0 }
  private coatT = { wet: 0, frost: 0, glit: 0 }
  private coatOut = ''
  private on = false
  /** low power: the bubbles keep light and motion but skip the patterned coats */
  lite = false
  W = 0
  H = 0
  cv: HTMLCanvasElement
  constructor(cv: HTMLCanvasElement) { this.cv = cv }
  private get root() { return this.cv.parentElement }
  read() {
    const root = this.root
    if (!root) return
    const o = this.cv.getBoundingClientRect()
    const seen = new Set<HTMLElement>()
    const next: Bub[] = []
    for (const el of root.querySelectorAll<HTMLElement>('.imsg-bubble')) {
      const q = el.getBoundingClientRect()
      if (q.bottom < o.top || q.top > o.bottom) continue
      let b = this.map.get(el)
      if (!b) {
        b = { el, x: 0, y: 0, w: 0, h: 0, ox: 0, oy: 0, vx: 0, vy: 0, rot: 0, vr: 0, sc: 0, vs: 0, fl: 0, lr: 0, lg: 0, lb: 0, lw: 0, lx: 0, ly: 0, la: 0, cr: 255, cg: 255, cb: 255, px: 50, py: 50, out: '' }
        this.map.set(el, b)
      }
      // the rect includes our own offset; take it back out so the spring does not chase itself
      b.x = q.left - o.left - b.ox
      b.y = q.top - o.top - b.oy
      b.w = q.width
      b.h = q.height
      seen.add(el)
      next.push(b)
    }
    for (const [el, b] of this.map) if (!seen.has(el)) { this.reset(b); this.map.delete(el) }
    this.bubs = next
  }
  begin(t: number) {
    if (t - this.lastRead > 0.2 || t < this.lastRead) { this.lastRead = t; this.read() }
    if (!this.on) { this.on = true; this.root?.setAttribute('data-fx', this.lite ? 'lite' : '') }
    for (const b of this.bubs) { b.lr = b.lg = b.lb = b.lw = b.lx = b.ly = 0 }
    this.coatT.wet = this.coatT.frost = this.coatT.glit = 0
  }
  private dist(b: Bub, x: number, y: number) {
    return Math.hypot(x - clamp(x, b.x, b.x + b.w), y - clamp(y, b.y, b.y + b.h))
  }
  /** a light at (x, y) of colour c and strength k (about 0..1) reaching R pixels */
  light(x: number, y: number, c: string, k: number, R: number) {
    if (k <= 0.01) return
    for (const b of this.bubs) {
      const f = k * (1 - this.dist(b, x, y) / R)
      if (f > 0) this.lightOne(b, x, y, c, f)
    }
  }
  /** light along a beam: each bubble is lit from the beam's nearest point */
  lightLine(x0: number, y0: number, x1: number, y1: number, c: string, k: number, R: number) {
    const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1
    for (const b of this.bubs) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2
      const u = clamp(((cx - x0) * dx + (cy - y0) * dy) / L2)
      const px = x0 + dx * u, py = y0 + dy * u
      if (this.dist(b, px, py) < R) this.lightOne(b, px, py, c, k * (1 - this.dist(b, px, py) / R))
    }
  }
  private lightOne(b: Bub, x: number, y: number, c: string, f: number) {
    const [r, g, bl] = rgb(c)
    const w = f * f
    b.lr += r * w; b.lg += g * w; b.lb += bl * w; b.lw += w
    b.lx += clamp((x - b.x) / b.w, -0.2, 1.2) * w
    b.ly += clamp((y - b.y) / b.h, -0.2, 1.2) * w
  }
  /** a blast at (x, y): bubbles within R are shoved away (k px/s at the centre), tilted and flashed */
  push(x: number, y: number, k: number, R: number, flash = 0) {
    for (const b of this.bubs) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2
      const d = this.dist(b, x, y)
      const f = 1 - d / R
      if (f <= 0) continue
      const n = Math.hypot(cx - x, cy - y) || 1
      const s = k * f * f
      b.vx += ((cx - x) / n) * s
      b.vy += ((cy - y) / n) * s
      b.vr += (((cx - x) / n) * s * 0.035) * (cy < y ? -1 : 1)
      b.vs += s * 0.0012
      b.fl = Math.max(b.fl, flash * f)
    }
  }
  /** every visible bubble trembles: a screen shake for thunder and big bursts */
  shake(k: number, r: () => number) {
    for (const b of this.bubs) { b.vx += (r() - 0.5) * k; b.vy += (r() - 0.5) * k * 0.7; b.vr += (r() - 0.5) * k * 0.02 }
  }
  /** a bubble-sized nudge, for something that bumps into one bubble */
  kick(i: number, vx: number, vy: number, vr = 0, vs = 0, fl = 0) {
    const b = this.bubs[i]
    if (b) { b.vx += vx; b.vy += vy; b.vr += vr; b.vs += vs; b.fl = Math.max(b.fl, fl) }
  }
  flashAll(k: number) { for (const b of this.bubs) b.fl = Math.max(b.fl, k) }
  /** every bubble swells a touch at once, as on a heartbeat */
  throb(k: number) { for (const b of this.bubs) b.vs += k }
  coatTo(kind: 'wet' | 'frost' | 'glit', k: number) { this.coatT[kind] = Math.max(this.coatT[kind], k) }
  edge(c: string, k: number, x = 0.5, y = 0.5) { edgeKick(k, rgb(c), x / (this.W || 1), y / (this.H || 1)) }
  /** integrate the springs and write the CSS; true while anything is still visibly moving or lit */
  end(dt: number): boolean {
    let busy = false
    const movingSet = new Set<Bub>()
    const sk = Math.exp(-dt * 9)
    for (const b of this.bubs) {
      b.vx += (-SPRING * b.ox - DAMP * b.vx) * dt
      b.vy += (-SPRING * b.oy - DAMP * b.vy) * dt
      b.vr += (-SPRING * b.rot - DAMP * b.vr) * dt
      b.vs += (-SPRING * 1.4 * b.sc - DAMP * b.vs) * dt
      b.ox = clamp(b.ox + b.vx * dt, -40, 40)
      b.oy = clamp(b.oy + b.vy * dt, -40, 40)
      b.rot = clamp(b.rot + b.vr * dt, -9, 9)
      b.sc = clamp(b.sc + b.vs * dt, -0.15, 0.25)
      b.fl *= sk
      // light: fast attack, slower release, colour and position follow the strongest source
      const target = Math.min(1, b.lw)
      b.la = target > b.la ? lerp(b.la, target, 1 - Math.exp(-dt * 22)) : lerp(b.la, target, 1 - Math.exp(-dt * 5))
      if (b.lw > 0.0005) {
        const k = 1 - Math.exp(-dt * 14)
        b.cr = lerp(b.cr, b.lr / b.lw, k); b.cg = lerp(b.cg, b.lg / b.lw, k); b.cb = lerp(b.cb, b.lb / b.lw, k)
        b.px = lerp(b.px, (b.lx / b.lw) * 100, k); b.py = lerp(b.py, (b.ly / b.lw) * 100, k)
      }
      const moving = Math.abs(b.ox) + Math.abs(b.oy) + Math.abs(b.rot) * 3 + Math.abs(b.sc) * 60 > 0.15 || Math.abs(b.vx) + Math.abs(b.vy) > 2
      if (moving || b.fl > 0.01 || b.la > 0.01) busy = true
      if (moving) movingSet.add(b)
    }
    for (const k of ['wet', 'frost', 'glit'] as const) {
      const up = this.coatT[k] > this.coat[k]
      this.coat[k] = lerp(this.coat[k], this.coatT[k], 1 - Math.exp(-dt * (up ? 1.3 : k === 'wet' ? 0.45 : 0.7)))
      if (this.coat[k] < 0.004 && !up) this.coat[k] = 0
      if (this.coat[k] > 0.004) busy = true
    }
    // coats go on the bubbles themselves: a custom property on the root would restyle the whole page
    // low power: coarse steps, so the coats repaint a few times a second instead of every frame
    const q = this.lite ? (v: number) => (Math.round(v * 8) / 8).toFixed(2) : (v: number) => v.toFixed(2)
    this.coatOut = `${q(this.coat.wet)}|${q(this.coat.frost)}|${q(this.coat.glit)}`
    for (const b of this.bubs) this.write(b, movingSet.has(b))
    return busy
  }
  private write(b: Bub, moving: boolean) {
    const coated = this.coatOut !== '0.00|0.00|0.00'
    const out = moving || b.fl > 0.01 || b.la > 0.01 || coated
      ? `${b.ox.toFixed(1)}|${b.oy.toFixed(1)}|${b.rot.toFixed(2)}|${b.sc.toFixed(3)}|${b.fl.toFixed(2)}|${b.la.toFixed(2)}|${b.cr | 0},${b.cg | 0},${b.cb | 0}|${b.px | 0}|${b.py | 0}|${this.coatOut}`
      : ''
    if (out === b.out) return
    b.out = out
    const s = b.el.style
    if (!out) return this.reset(b, true)
    s.translate = `${b.ox.toFixed(1)}px ${b.oy.toFixed(1)}px`
    s.rotate = `${b.rot.toFixed(2)}deg`
    s.scale = `${(1 + b.sc).toFixed(3)} ${(1 - b.sc * 0.5).toFixed(3)}`
    s.setProperty('--fx-fl', b.fl.toFixed(2))
    s.setProperty('--fx-la', b.la.toFixed(2))
    s.setProperty('--fx-lc', `${b.cr | 0} ${b.cg | 0} ${b.cb | 0}`)
    s.setProperty('--fx-lx', `${b.px | 0}%`)
    s.setProperty('--fx-ly', `${b.py | 0}%`)
    const [wet, frost, glit] = this.coatOut.split('|')
    s.setProperty('--fx-wet', wet)
    s.setProperty('--fx-frost', frost)
    s.setProperty('--fx-glit', glit)
  }
  private reset(b: Bub, keep = false) {
    const s = b.el.style
    s.translate = s.rotate = s.scale = ''
    for (const p of ['--fx-fl', '--fx-la', '--fx-lc', '--fx-lx', '--fx-ly', '--fx-wet', '--fx-frost', '--fx-glit']) s.removeProperty(p)
    if (!keep) { b.ox = b.oy = b.rot = b.sc = b.vx = b.vy = b.vr = b.vs = b.fl = b.la = 0; b.out = '' }
  }
  /**
   * Keep the words legible: wipe the effect from under each bubble with a soft edge, so beams and
   * sparks pass behind the conversation while the bubbles still carry the light (the CSS spill).
   */
  knockout(g: CanvasRenderingContext2D, k: number) {
    if (k <= 0 || !this.bubs.length) return
    g.globalCompositeOperation = 'destination-out'
    for (const [pad, a] of [[10, 0.35], [5, 0.6], [0, 1]] as const) {
      g.globalAlpha = a * k
      g.beginPath()
      for (const b of this.bubs) g.roundRect(b.x + b.ox - pad, b.y + b.oy - pad, b.w + pad * 2, b.h + pad * 2, 18 + pad)
      g.fill()
    }
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 1
  }
  /** drop every trace from the page */
  clear() {
    for (const b of this.map.values()) this.reset(b)
    this.map.clear()
    this.bubs = []
    this.coat = { wet: 0, frost: 0, glit: 0 }
    this.coatOut = ''
    this.on = false
    const root = this.root
    root?.removeAttribute('data-fx')
  }
  /** nothing left to show: take the hooks off the page but keep the cached geometry */
  idle() {
    if (!this.on) return
    this.on = false
    this.root?.removeAttribute('data-fx')
  }
}
