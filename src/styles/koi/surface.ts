// Things that sit on or above the Koi pond: lily pads, lotus, falling leaves and petals, fireflies.
// Pads and flowers are painted once into sprites; the per-frame work is a few drawImage calls.
import { heightAt, surf, type Ripple } from './waves'

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) & 0x7fffffff) / 2147483647
}
const mk = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = Math.max(2, Math.ceil(w))
  c.height = Math.max(2, Math.ceil(h))
  return c
}

export interface PadSprite {
  img: HTMLCanvasElement
  /** half the sprite size */
  hs: number
}

/** A lily pad seen from above: a notched, slightly wavy disc with radial veins, waxy sheen, rim light and droplets. */
export function makePad(r: number, seed: number, a: number, notch: number): PadSprite {
  const rand = rng(seed)
  const S = Math.ceil(r * 2.5), c = mk(S, S), g = c.getContext('2d')!
  const cx = S / 2
  g.translate(cx, cx)
  g.rotate(a)
  // colour varies a little from pad to pad: some bluer, some yellower
  const v = rand()
  const base = [44 + v * 26, 98 + v * 34, 48 + (1 - v) * 18]
  const dark = base.map((x) => x * 0.45), mid = base, lite = base.map((x) => Math.min(255, x * 1.45 + 20))
  const rgb = (q: number[], al = 1) => `rgba(${q[0] | 0},${q[1] | 0},${q[2] | 0},${al})`
  const n0 = notch * 0.5
  // outline: a gently wavy rim, with the notch cut in by two curved edges
  const ph = [rand() * 6.28, rand() * 6.28]
  const rim = (th: number) => r * (1 + 0.018 * Math.sin(th * 3 + ph[0]) + 0.012 * Math.sin(th * 7 + ph[1]))
  const outline = () => {
    g.beginPath()
    g.moveTo(Math.cos(n0) * r * 0.06, Math.sin(n0) * r * 0.06)
    g.quadraticCurveTo(Math.cos(n0 - 0.05) * r * 0.5, Math.sin(n0 - 0.05) * r * 0.5, Math.cos(n0) * rim(n0), Math.sin(n0) * rim(n0))
    for (let q = 0; q <= 48; q++) {
      const th = n0 + (q / 48) * (Math.PI * 2 - notch)
      g.lineTo(Math.cos(th) * rim(th), Math.sin(th) * rim(th))
    }
    g.quadraticCurveTo(Math.cos(-n0 + 0.05) * r * 0.5, Math.sin(-n0 + 0.05) * r * 0.5, Math.cos(n0) * r * 0.06, -Math.sin(n0) * r * 0.06)
    g.closePath()
  }
  // body: darker at the middle and rim, lit towards the moon (upper right, in world space)
  g.save()
  g.rotate(-a)
  const lx = r * 0.3, ly = -r * 0.32
  g.rotate(a)
  const body = g.createRadialGradient(0, 0, r * 0.05, 0, 0, r)
  body.addColorStop(0, rgb(dark))
  body.addColorStop(0.55, rgb(mid))
  body.addColorStop(1, rgb(dark.map((x) => x * 1.2)))
  outline()
  g.fillStyle = body
  g.fill()
  g.clip()
  g.rotate(-a)
  const sheen = g.createRadialGradient(lx, ly, 0, lx, ly, r * 0.95)
  sheen.addColorStop(0, rgb(lite, 0.5))
  sheen.addColorStop(0.5, rgb(lite, 0.12))
  sheen.addColorStop(1, rgb(lite, 0))
  g.fillStyle = sheen
  g.fillRect(-r, -r, r * 2, r * 2)
  g.rotate(a)
  // veins: radial, each forking near the rim; a pale line with a dark one beside it
  const veins = 17 + Math.floor(rand() * 4)
  for (const pass of [0, 1]) {
    g.strokeStyle = pass ? 'rgba(200,240,170,0.2)' : 'rgba(0,20,0,0.28)'
    g.lineWidth = Math.max(0.6, r * (pass ? 0.012 : 0.016))
    g.beginPath()
    for (let i = 0; i < veins; i++) {
      const th = n0 + ((i + 0.5) / veins) * (Math.PI * 2 - notch)
      const bend = (rand() - 0.5) * 0.12, dx = pass ? r * 0.006 : 0
      const x1 = Math.cos(th + bend) * r * 0.92 + dx, y1 = Math.sin(th + bend) * r * 0.92
      g.moveTo(Math.cos(th) * r * 0.06, Math.sin(th) * r * 0.06)
      g.quadraticCurveTo(Math.cos(th - bend) * r * 0.5, Math.sin(th - bend) * r * 0.5, x1, y1)
      for (const side of [-1, 1]) {
        const tb = th + bend + side * 0.075
        g.moveTo(Math.cos(th + bend * 0.7) * r * 0.62, Math.sin(th + bend * 0.7) * r * 0.62)
        g.lineTo(Math.cos(tb) * r * 0.95, Math.sin(tb) * r * 0.95)
      }
    }
    g.stroke()
  }
  // a few darker flecks and a yellowed patch near the rim
  for (let i = 0; i < 6; i++) {
    const th = rand() * 6.28, d = r * (0.3 + rand() * 0.6), fr = r * (0.03 + rand() * 0.07)
    const fg = g.createRadialGradient(Math.cos(th) * d, Math.sin(th) * d, 0, Math.cos(th) * d, Math.sin(th) * d, fr)
    fg.addColorStop(0, rand() < 0.5 ? 'rgba(110,100,40,0.3)' : 'rgba(0,25,10,0.25)')
    fg.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = fg
    g.fillRect(Math.cos(th) * d - fr, Math.sin(th) * d - fr, fr * 2, fr * 2)
  }
  g.restore()
  // rim: a dark edge, then a bright waxy line on the moonlit side
  g.save()
  outline()
  g.strokeStyle = rgb(dark, 0.9)
  g.lineWidth = Math.max(1, r * 0.03)
  g.stroke()
  g.clip()
  g.rotate(-a)
  g.strokeStyle = 'rgba(215,250,200,0.5)'
  g.lineWidth = Math.max(1, r * 0.035)
  g.beginPath()
  g.arc(-r * 0.03, r * 0.03, r * 0.99, -Math.PI * 0.62, -Math.PI * 0.05)
  g.stroke()
  g.restore()
  // droplets: a dark rim below, clear body, a bright glint on the moon side
  g.rotate(-a)
  for (let i = 0; i < 7; i++) {
    const th = rand() * 6.28, d = r * Math.sqrt(0.1 + rand() * 0.6), dr = r * (0.02 + rand() * 0.035)
    const x = Math.cos(th) * d, y = Math.sin(th) * d
    g.fillStyle = 'rgba(0,15,5,0.35)'
    g.beginPath()
    g.arc(x - dr * 0.25, y + dr * 0.3, dr * 1.05, 0, 6.28)
    g.fill()
    const dg = g.createRadialGradient(x + dr * 0.3, y - dr * 0.3, 0, x, y, dr)
    dg.addColorStop(0, 'rgba(235,255,245,0.8)')
    dg.addColorStop(0.5, 'rgba(160,215,200,0.3)')
    dg.addColorStop(1, 'rgba(120,190,170,0.12)')
    g.fillStyle = dg
    g.beginPath()
    g.arc(x, y, dr, 0, 6.28)
    g.fill()
  }
  return { img: c, hs: S / 2 }
}

/** A lotus in layered petals, pale tips deepening to pink at the base, with a golden heart. */
export function makeLotus(r: number, seed: number): PadSprite {
  const rand = rng(seed)
  const S = Math.ceil(r * 3), c = mk(S, S), g = c.getContext('2d')!
  g.translate(S / 2, S / 2)
  const petal = (len: number, wid: number) => {
    g.beginPath()
    g.moveTo(0, 0)
    g.bezierCurveTo(len * 0.2, -wid * 1.1, len * 0.8, -wid * 0.75, len, 0)
    g.bezierCurveTo(len * 0.8, wid * 0.75, len * 0.2, wid * 1.1, 0, 0)
  }
  const layers = [
    { n: 9, len: 1, wid: 0.2, off: 0, tip: '#fbe3ec', base: '#e0749c', lit: 0.82 },
    { n: 8, len: 0.78, wid: 0.19, off: 0.2, tip: '#fdeaf1', base: '#e8659a', lit: 0.92 },
    { n: 7, len: 0.56, wid: 0.17, off: 0.4, tip: '#ffeef4', base: '#ee5e96', lit: 1 },
    { n: 5, len: 0.36, wid: 0.15, off: 0.1, tip: '#fff3d6', base: '#f08aa8', lit: 1.05 },
  ]
  layers.forEach((L, li) => {
    for (let i = 0; i < L.n; i++) {
      const ang = L.off + (i / L.n) * Math.PI * 2 + (rand() - 0.5) * 0.12
      const len = r * 0.7 * L.len * (0.92 + rand() * 0.14)
      g.save()
      g.rotate(ang)
      if (li === 0) {
        g.shadowColor = 'rgba(0,10,10,0.4)'
        g.shadowBlur = r * 0.12
        g.shadowOffsetY = r * 0.05
      }
      const gr = g.createLinearGradient(0, 0, len, 0)
      gr.addColorStop(0, L.base)
      gr.addColorStop(0.7, L.tip)
      gr.addColorStop(1, L.tip)
      petal(len, r * L.wid)
      g.fillStyle = gr
      g.fill()
      g.shadowColor = 'transparent'
      // lit side: the half facing the moon is brighter; a midrib and a soft edge
      g.globalAlpha = 0.18 * L.lit
      g.fillStyle = '#fff'
      petal(len, r * L.wid * 0.5)
      g.fill()
      g.globalAlpha = 1
      g.strokeStyle = 'rgba(150,30,80,0.22)'
      g.lineWidth = Math.max(0.6, r * 0.012)
      petal(len, r * L.wid)
      g.stroke()
      g.strokeStyle = 'rgba(255,255,255,0.28)'
      g.beginPath()
      g.moveTo(len * 0.12, 0)
      g.quadraticCurveTo(len * 0.5, r * 0.005, len * 0.88, 0)
      g.stroke()
      g.restore()
    }
  })
  // the heart: a green seed cup ringed by golden stamens
  const cup = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.1)
  cup.addColorStop(0, '#d6e08a')
  cup.addColorStop(1, '#8fa24a')
  g.fillStyle = cup
  g.beginPath()
  g.arc(0, 0, r * 0.09, 0, 6.28)
  g.fill()
  g.fillStyle = '#f7d55a'
  for (let i = 0; i < 22; i++) {
    const th = (i / 22) * Math.PI * 2 + rand() * 0.2, d = r * (0.1 + rand() * 0.05)
    g.beginPath()
    g.arc(Math.cos(th) * d, Math.sin(th) * d, Math.max(0.8, r * 0.018), 0, 6.28)
    g.fill()
  }
  return { img: c, hs: S / 2 }
}

// --- leaves and petals --------------------------------------------------------

function leafSprite(kind: 'maple' | 'petal', col: string, size: number) {
  const c = mk(size, size), g = c.getContext('2d')!
  g.translate(size / 2, size / 2)
  const s = size * 0.46
  if (kind === 'maple') {
    // five pointed lobes with serrations
    g.beginPath()
    const pts = 40
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2 - Math.PI / 2
      const lobe = Math.pow(Math.abs(Math.cos(a * 2.5 + 0.0)), 0.8)
      const rr = s * (0.42 + 0.58 * lobe) * (i % 2 ? 0.88 : 1)
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
    }
    g.closePath()
  } else {
    g.beginPath()
    g.moveTo(0, s * 0.8)
    g.bezierCurveTo(s * 0.9, s * 0.4, s * 0.7, -s * 0.8, s * 0.12, -s * 0.78)
    g.lineTo(0, -s * 0.62)
    g.lineTo(-s * 0.12, -s * 0.78)
    g.bezierCurveTo(-s * 0.7, -s * 0.8, -s * 0.9, s * 0.4, 0, s * 0.8)
  }
  const gr = g.createLinearGradient(0, -s, 0, s)
  gr.addColorStop(0, col)
  gr.addColorStop(1, 'rgba(90,30,20,0.9)')
  g.fillStyle = kind === 'petal' ? col : gr
  g.fill()
  g.strokeStyle = kind === 'petal' ? 'rgba(200,90,120,0.4)' : 'rgba(60,20,5,0.5)'
  g.lineWidth = Math.max(0.7, size * 0.03)
  g.stroke()
  g.beginPath()
  if (kind === 'maple') {
    g.moveTo(0, s * 0.95)
    g.lineTo(0, -s * 0.6)
    for (const a of [-0.9, -0.45, 0.45, 0.9]) {
      g.moveTo(0, s * 0.1)
      g.lineTo(Math.sin(a) * s * 0.78, -Math.cos(a) * s * 0.78 + s * 0.1)
    }
  } else {
    g.moveTo(0, s * 0.7)
    g.lineTo(0, -s * 0.4)
  }
  g.strokeStyle = 'rgba(255,230,200,0.3)'
  g.stroke()
  return c
}

interface Leaf {
  x: number
  y: number
  tx: number
  ty: number
  rot: number
  vr: number
  size: number
  spr: number
  fall: number // 1 high up .. 0 on the water; <0 once landed
  u: number
  fallT: number
  sway: number
  vx: number
  vy: number
  age: number
  life: number
  alpha: number
  phase: number
}
interface Fly {
  cx: number
  cy: number
  ax: number
  ay: number
  fx: number
  fy: number
  ph: number
  blink: number
}

export interface LifeEnv {
  W: () => number
  H: () => number
  dpr: () => number
  edge: (y: number) => number
  reduced: () => boolean
  low: () => boolean
  /** a leaf landed: make a tiny ring */
  land: (x: number, y: number, now: number) => void
  lists: () => Ripple[][]
}

/** Leaves that fall onto the pond, drift and slowly leave; and a few fireflies over the water. */
export function createLife(env: LifeEnv) {
  const sprites: HTMLCanvasElement[] = []
  const leaves: Leaf[] = []
  const flies: Fly[] = []
  let nextSpawn = 2
  let glow: HTMLCanvasElement | null = null
  const rand = Math.random
  const build = () => {
    sprites.length = 0
    const sz = Math.max(16, Math.round(36 * env.dpr()))
    for (const col of ['#c8401f', '#d9822b', '#a8321c', '#e2b23a']) sprites.push(leafSprite('maple', col, sz))
    for (const col of ['#f8cfdb', '#f4b3c6', '#fbe0e8']) sprites.push(leafSprite('petal', col, sz))
    glow = mk(48, 48)
    const q = glow.getContext('2d')!
    const gr = q.createRadialGradient(24, 24, 0, 24, 24, 24)
    gr.addColorStop(0, 'rgba(230,255,160,1)')
    gr.addColorStop(0.15, 'rgba(190,240,110,0.6)')
    gr.addColorStop(1, 'rgba(150,220,80,0)')
    q.fillStyle = gr
    q.fillRect(0, 0, 48, 48)
  }
  const spawnFlies = () => {
    flies.length = 0
    if (env.low() || env.reduced()) return
    const W = env.W(), H = env.H()
    for (let i = 0; i < 5; i++)
      flies.push({ cx: W * (0.3 + rand() * 0.65), cy: H * (0.08 + rand() * 0.75), ax: W * (0.03 + rand() * 0.05), ay: H * (0.03 + rand() * 0.05), fx: 0.07 + rand() * 0.12, fy: 0.09 + rand() * 0.12, ph: rand() * 60, blink: 0.25 + rand() * 0.35 })
  }
  /** one leaf or petal starts to fall; with `near`, a petal lands close to that spot (a little flurry) */
  const spawn = (near?: Leaf) => {
    const W = env.W(), H = env.H(), k = env.dpr()
    for (let tries = 0; tries < 6; tries++) {
      const tx = near ? near.tx + (rand() - 0.5) * 220 * k : W * (0.22 + rand() * 0.72)
      const ty = near ? near.ty + (rand() - 0.5) * 140 * k : H * (0.1 + rand() * 0.8)
      if (tx < env.edge(ty) + 40 * k || tx > W || ty < 0 || ty > H) continue
      const petal = near ? true : rand() < 0.6
      leaves.push({
        x: tx, y: ty, tx, ty, rot: rand() * 6.28, vr: (rand() - 0.5) * 0.4, size: (petal ? 0.55 : 0.8) * (0.8 + rand() * 0.5),
        spr: petal ? 4 + Math.floor(rand() * 3) : Math.floor(rand() * 4), fall: 1, u: 0, fallT: (near ? 4.5 : 3.5) + rand() * (near ? 3.5 : 2.5), sway: rand() * 6.28,
        vx: (3 + rand() * 5) * k, vy: (rand() - 0.3) * 3 * k, age: 0, life: 40 + rand() * 40, alpha: 0, phase: rand() * 6,
      })
      return
    }
  }
  return {
    build,
    reset() {
      leaves.length = 0
      spawnFlies()
    },
    count: () => leaves.length,
    update(dt: number, now: number, t: number, calm: number) {
      const rm = env.reduced(), k = env.dpr(), H = env.H(), W = env.W()
      nextSpawn -= dt
      const maxLeaves = rm ? 3 : env.low() ? 4 : 10
      if (nextSpawn <= 0) {
        nextSpawn = (rm ? 12 : 3.5) + rand() * (rm ? 10 : 5)
        if (leaves.length < maxLeaves) {
          spawn()
          // now and then a gust brings a few cherry petals down together
          const first = leaves[leaves.length - 1]
          if (first && !rm && first.spr >= 4 && rand() < 0.5) for (let q = 1 + Math.floor(rand() * 3); q > 0; q--) spawn(first)
        }
      }
      const lists = env.lists()
      for (let i = leaves.length - 1; i >= 0; i--) {
        const l = leaves[i]
        if (l.fall > 0) {
          l.u += dt / l.fallT
          const e = Math.min(1, l.u), rest = 1 - e
          l.fall = rest
          // it arrives from upwind, swaying side to side and flipping as it comes down
          const sw = Math.sin(l.u * 7 + l.sway) * rest
          l.x = l.tx - rest * 150 * k + sw * 30 * k
          l.y = l.ty - rest * 90 * k + Math.cos(l.u * 5 + l.sway) * rest * 14 * k
          l.rot += dt * (l.vr + sw * 1.2)
          l.alpha = Math.min(1, l.u * 5)
          if (l.u >= 1) {
            l.fall = 0
            env.land(l.x, l.y, now)
          }
          continue
        }
        l.age += dt
        // on the water: ride the ripples downhill, with a slow drift and wobble
        heightAt(lists, now, t, calm, H, l.x, l.y)
        l.vx += (surf[1] * 400 * k - l.vx * 0.6) * dt * 0.5 + (3 * k - l.vx) * dt * 0.05
        l.vy += (-surf[2] * 400 * k - l.vy * 0.6) * dt * 0.5 + (1 * k - l.vy) * dt * 0.05
        l.x += l.vx * dt
        l.y += l.vy * dt
        l.rot += l.vr * dt * 0.3 + surf[1] * dt * 30
        const left = l.life - l.age
        l.alpha = Math.min(1, left / 5)
        if (left <= 0 || l.x > W + 40 || l.y < -40 || l.y > H + 40 || l.x < env.edge(l.y) - 10) leaves.splice(i, 1)
      }
      void W
    },
    draw(g: CanvasRenderingContext2D, now: number, t: number, calm: number) {
      const k = env.dpr(), H = env.H()
      const lists = env.lists()
      for (const l of leaves) {
        const sp = sprites[l.spr]
        if (!sp) continue
        const sz = sp.width * l.size
        if (l.fall > 0) {
          // above the water: bigger, and its shadow falls on the surface ahead of it
          const sc = 1 + l.fall * 0.7
          g.globalAlpha = l.alpha * 0.22 * (1 - l.fall * 0.5)
          g.fillStyle = '#000'
          g.beginPath()
          g.ellipse(l.tx - l.fall * 20 * k, l.ty + l.fall * 28 * k, sz * 0.38 * (1 + l.fall * 0.4), sz * 0.3 * (1 + l.fall * 0.4), 0, 0, 6.28)
          g.fill()
          g.globalAlpha = l.alpha
          g.save()
          g.translate(l.x, l.y)
          g.rotate(l.rot)
          g.scale(sc, sc * (0.55 + 0.45 * Math.abs(Math.cos(l.u * 6 + l.sway))))
          g.drawImage(sp, -sz / 2, -sz / 2, sz, sz)
          g.restore()
        } else {
          heightAt(lists, now, t, calm, H, l.x, l.y)
          const bob = 1 + surf[0] * 25
          g.globalAlpha = l.alpha * 0.28
          g.fillStyle = '#000'
          g.beginPath()
          g.ellipse(l.x - 1.5 * k, l.y + 2 * k, sz * 0.36, sz * 0.3, 0, 0, 6.28)
          g.fill()
          g.globalAlpha = l.alpha
          g.save()
          g.translate(l.x, l.y + surf[0] * 400)
          g.rotate(l.rot)
          g.scale(bob, bob * (1 - Math.min(0.2, Math.abs(surf[2]) * 3)))
          g.drawImage(sp, -sz / 2, -sz / 2, sz, sz)
          g.restore()
        }
      }
      g.globalAlpha = 1
      // fireflies: a soft light above the water and its wavering reflection just below
      if (flies.length && glow) {
        const W = env.W()
        g.globalCompositeOperation = 'lighter'
        for (const f of flies) {
          const x = f.cx + Math.sin(t * f.fx + f.ph) * f.ax + Math.sin(t * f.fx * 2.3 + f.ph) * f.ax * 0.3
          const y = f.cy + Math.cos(t * f.fy + f.ph * 1.3) * f.ay
          if (x < env.edge(y) + 30 * k || x > W) continue
          const b = Math.pow(Math.max(0, Math.sin(t * f.blink * 6.28 + f.ph)), 3)
          if (b < 0.03) continue
          const s = 14 * k
          g.globalAlpha = b * 0.85
          g.drawImage(glow, x - s, y - s, s * 2, s * 2)
          heightAt(lists, now, t, calm, H, x, y)
          g.globalAlpha = b * 0.3
          g.drawImage(glow, x - s * 0.8 + surf[1] * 3000, y + 16 * k + surf[2] * 3000 - s * 0.9, s * 1.6, s * 2.2)
        }
        g.globalCompositeOperation = 'source-over'
        g.globalAlpha = 1
      }
    },
  }
}
