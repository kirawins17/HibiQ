import { TAU, clamp, drawBeam, drawGlow, drawStreak, env, flare, lerp, mix, pick, put, rgba, type Env, type Run } from './kit'

// ---------- fireworks: real ballistics, motion blurred sparks, sky flash and a shaken thread ----------
interface Spark { x: number; y: number; vx: number; vy: number; life: number; dec: number; c: string; sz: number; tw: number; grav: number; drag: number; kind: number; split: boolean }
const GRAV = 260
const LIFT = 950
export function fireworks(e: Env): Run {
  const { W, H, r, pal, layout, dpr, q, st } = e
  const sparks: Spark[] = []
  const cap = Math.round(1300 * q)
  const flashes: { x: number; y: number; t: number; c: string; z: number }[] = []
  const smoke: { x: number; y: number; t: number; s: number }[] = []
  const n = layout === 3 ? 8 : 6
  const shells = Array.from({ length: n }, (_, i) => {
    const z = layout === 3 && i >= 4 ? lerp(0.55, 0.75, r()) : lerp(0.8, 1.25, r())
    const x = lerp(0.12, 0.88, (i * 0.37 + r() * 0.2) % 1) * W, ty = lerp(0.12, 0.42, r()) * H
    // launched to just reach its burst height
    const vy = -Math.sqrt(2 * LIFT * (H + 10 - ty))
    return { x, y: H + 10, vx: lerp(-30, 30, r()), vy, z, at: layout === 2 ? i * 0.12 : i * 0.42 + r() * 0.12, c: i === 0 ? pal[pal.length - 1] : pal[i % pal.length], kind: (layout + i * 3) % 5, done: false }
  })
  const add = (s: Spark) => { if (sparks.length < cap) sparks.push(s) }
  // kinds: 0 peony, 1 double ring, 2 gold willow, 3 crossette, 4 multicolour crackle
  const burst = (x: number, y: number, c: string, kind: number, z: number) => {
    flashes.push({ x, y, t: 0, c, z })
    smoke.push({ x, y, t: 0, s: 140 * z })
    st.light(x, y, c, 1.3 * z, W * 0.55)
    st.push(x, y, 340 * z, W * 0.6, 0.9 * z)
    st.edge(c, 1.1 * z, x, y)
    const cnt = Math.round((kind === 2 ? 80 : 110) * z * q + 20)
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * TAU + r() * 0.08
      // a sphere seen from the side: speeds bunch toward the rim
      let sp = (kind === 1 ? 380 : lerp(120, 400, Math.sqrt(r()))) * z
      if (kind === 1 && i % 2) sp *= 0.55
      const col = kind === 4 ? pick(r, pal) : kind === 2 ? '#ffcf8a' : c
      add({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, dec: kind === 2 ? lerp(0.3, 0.42, r()) : lerp(0.5, 0.8, r()), c: col, sz: lerp(1.4, 2.6, r()) * z, tw: r() * TAU, grav: kind === 2 ? 1.2 : 0.55, drag: kind === 2 ? 1.7 : 1.25, kind, split: false })
    }
  }
  const dur = 5.6
  return {
    dur, blend: 'screen',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      g.globalCompositeOperation = 'lighter'
      const fade = clamp((dur - t) / 0.9)
      // the sky lights up with each burst
      let sky = 0, skyC = pal[0]
      for (const f of flashes) { const k = Math.exp(-f.t * 6) * f.z; if (k > sky) { sky = k; skyC = f.c } }
      if (sky > 0.02) { g.globalAlpha = sky * 0.12 * fade; g.fillStyle = skyC; g.fillRect(0, 0, W, H) }
      for (const s of smoke) {
        s.t += dt
        drawGlow(g, '#6d6070', s.x, s.y + s.t * 12, s.s * (1 + s.t * 0.4), 0.18 * Math.exp(-s.t * 0.5) * fade)
      }
      for (const s of shells) {
        if (s.done || t < s.at) continue
        s.vy += LIFT * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        if (s.vy > -40) { s.done = true; burst(s.x, s.y, s.c, s.kind, s.z); continue }
        drawStreak(g, dpr, '#ffd9a0', s.x, s.y, s.vx, s.vy, 0.09, 3 * s.z, fade)
        // the rising shell sheds a few embers
        if (r() < 0.6) add({ x: s.x, y: s.y, vx: lerp(-30, 30, r()), vy: lerp(0, 60, r()), life: 0.5, dec: 1.6, c: '#ffb066', sz: 1, tw: 0, grav: 0.4, drag: 2, kind: -1, split: false })
      }
      for (const f of flashes) {
        f.t += dt
        const k = Math.exp(-f.t * 5)
        drawGlow(g, f.c, f.x, f.y, (90 + 320 * (1 - k * 0.6)) * f.z, fade * 0.45 * k)
        if (f.t < 0.12) put(g, dpr, flare('#ffffff'), f.x, f.y, 320 * f.z, 320 * f.z, 0, fade * (1 - f.t / 0.12))
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]
        s.life -= s.dec * dt
        if (s.life <= 0) {
          // crackle: the end of a spark pops into a few white points
          if (s.kind === 4 && r() < 0.5) for (let k = 0; k < 3; k++) add({ x: s.x, y: s.y, vx: lerp(-80, 80, r()), vy: lerp(-80, 80, r()), life: 0.25, dec: 3, c: '#ffffff', sz: 1.2, tw: 0, grav: 0.2, drag: 3, kind: -1, split: false })
          sparks[i] = sparks[sparks.length - 1]
          sparks.pop()
          continue
        }
        if (s.kind === 3 && !s.split && s.life < 0.55) {
          s.split = true
          for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + s.tw; add({ ...s, vx: s.vx * 0.3 + Math.cos(a) * 140, vy: s.vy * 0.3 + Math.sin(a) * 140, life: 0.5, dec: 1.2, split: true }) }
        }
        const d = Math.exp(-s.drag * dt)
        s.vx *= d
        s.vy = s.vy * d + GRAV * s.grav * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        // late in life a spark twinkles and cools to warm white
        const tw = s.life < 0.35 ? 0.45 + 0.55 * Math.sin(t * 38 + s.tw) : 1
        const a = fade * Math.min(1, s.life * 1.7) * tw
        const col = s.life < 0.3 ? '#ffd9a0' : s.c
        drawStreak(g, dpr, col, s.x, s.y, s.vx, s.vy, s.kind === 2 ? 0.16 : 0.07, s.sz * 1.3, a)
        if (s.life > 0.6 && s.kind >= 0 && i % 3 === 0) drawGlow(g, col, s.x, s.y, 10 + s.sz * 5, a * 0.35)
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
    },
  }
}

// ---------- lasers: soft volumetric beams through haze, painting the bubbles they cross ----------
export function lasers(e: Env): Run {
  const { W, H, r, pal, layout, dpr, st } = e
  const n = layout === 3 ? 7 : 8
  const bs = Array.from({ length: n }, (_, i) => {
    const a = i / (n - 1)
    const left = i % 2 === 0
    let x: number, y: number, base: number
    if (layout === 0) { x = left ? W * lerp(0, 0.3, r()) : W * lerp(0.7, 1, r()); y = H + 8; base = left ? -1.1 : -2.04 }
    else if (layout === 1) { x = left ? -8 : W + 8; y = -8; base = left ? 0.95 : Math.PI - 0.95 }
    else if (layout === 2) { x = W / 2; y = H + 8; base = -Math.PI / 2 }
    else { x = lerp(0.06, 0.94, a) * W; y = H + 8; base = -Math.PI / 2 }
    return { x, y, base, amp: layout === 2 ? 1.1 : layout === 3 ? 0.5 : lerp(0.35, 0.8, r()), f: lerp(0.9, 1.7, r()), ph: r() * TAU, c: pal[i % pal.length], w: lerp(0.85, 1.2, r()), off: layout === 2 ? (a - 0.5) * 0.9 : 0 }
  })
  const motes = Array.from({ length: 70 }, () => ({ x: r() * W, y: r() * H, ph: r() * TAU }))
  const dur = 4.8
  return {
    dur, blend: 'screen',
    frame(g, t) {
      g.clearRect(0, 0, W, H)
      const k = env(t, dur, 0.3, 0.8)
      g.globalCompositeOperation = 'lighter'
      // the beat: beams strobe together on the downbeat
      const beat = Math.exp(-((t * 2.2) % 1) * 5)
      // haze: a low lit fog where the beams start
      for (let i = 0; i < 5; i++) drawGlow(g, pal[i % pal.length], (i + 0.5) * W / 5, layout === 1 ? 0 : H, W * 0.26, k * 0.3)
      for (const b of bs) {
        const a = b.base + b.off + Math.sin(t * b.f * 1.7 + b.ph) * b.amp
        const dx = Math.cos(a), dy = Math.sin(a)
        const tx = dx > 0 ? (W + 8 - b.x) / dx : dx < 0 ? (-8 - b.x) / dx : 1e9
        const ty = dy > 0 ? (H + 8 - b.y) / dy : dy < 0 ? (-8 - b.y) / dy : 1e9
        const tl = Math.min(tx, ty)
        const ex = b.x + dx * tl, ey = b.y + dy * tl
        const p = k * (0.75 + 0.25 * beat) * b.w
        drawBeam(g, dpr, b.c, b.x, b.y, ex, ey, 260, p * 0.3)
        drawBeam(g, dpr, b.c, b.x, b.y, ex, ey, 60, p * 0.75)
        drawBeam(g, dpr, b.c, b.x, b.y, ex, ey, 22, p)
        drawBeam(g, dpr, '#ffffff', b.x, b.y, ex, ey, 8, p * 0.55)
        put(g, dpr, flare(b.c), b.x, b.y, 220, 220, a, k)
        drawGlow(g, b.c, ex, ey, 90, p * 0.5)
        st.lightLine(b.x, b.y, ex, ey, b.c, p, 70)
        // light catches motes of dust inside the beam
        for (const m of motes) {
          const mx = m.x + Math.sin(t * 0.5 + m.ph) * 20, my = m.y + Math.cos(t * 0.4 + m.ph) * 20
          const u = (mx - b.x) * dx + (my - b.y) * dy
          if (u < 0) continue
          const d = Math.abs((mx - b.x) * dy - (my - b.y) * dx)
          if (d < 14) drawGlow(g, b.c, mx, my, 5, p * (1 - d / 14))
        }
        if (beat > 0.7) st.edge(b.c, 0.5 * k, ex, ey)
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
    },
  }
}

// ---------- spotlight: the room dims and a follow spot finds the newest message ----------
const hole = (() => {
  let c: HTMLCanvasElement | null = null
  return () => {
    if (c) return c
    c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')!
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    gr.addColorStop(0, 'rgba(0,0,0,1)')
    gr.addColorStop(0.5, 'rgba(0,0,0,.92)')
    gr.addColorStop(0.62, 'rgba(0,0,0,.6)')
    gr.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = gr
    g.fillRect(0, 0, 256, 256)
    return c
  }
})()
export function spotlight(e: Env): Run {
  const { W, H, r, pal, layout, dpr, st } = e
  const c = pal[0]
  const motes = Array.from({ length: 60 }, () => ({ x: r(), y: r(), s: lerp(0.8, 2.2, r()), ph: r() * TAU, v: lerp(4, 14, r()) }))
  const R = Math.min(W, H) * 0.3
  const pools = (layout === 0 ? [0] : [0, 1]).map((i) => ({ x: i ? W * 0.75 : W * 0.25, y: -R, i }))
  const dur = 4.8
  return {
    dur, blend: 'normal',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const k = env(t, dur, 0.5, 0.9)
      const newest = st.bubs[st.bubs.length - 1]
      for (const p of pools) {
        // the operator swings the light onto the newest message, with a little overshoot
        const tx = layout === 0 && newest ? newest.x + newest.w / 2 : W * (0.5 + (p.i ? 1 : -1) * 0.2 * Math.cos(t * 0.9))
        const ty = layout === 0 && newest ? newest.y + newest.h / 2 : H * (0.5 + 0.12 * Math.sin(t * 0.8 + p.i * 2))
        const kk = 1 - Math.exp(-dt * 3.2)
        p.x = lerp(p.x, tx, kk)
        p.y = lerp(p.y, ty, kk)
      }
      g.globalAlpha = k * 0.72
      g.fillStyle = '#030308'
      g.fillRect(0, 0, W, H)
      g.globalCompositeOperation = 'destination-out'
      g.globalAlpha = k
      for (const p of pools) g.drawImage(hole(), p.x - R * 1.8, p.y - R * 1.8, R * 3.6, R * 3.6)
      g.globalCompositeOperation = 'lighter'
      for (const p of pools) {
        const sx = W * (p.i ? 0.85 : layout === 0 ? 0.5 : 0.15)
        // a volumetric cone from the lamp above the screen, brightest at the source
        drawBeam(g, dpr, c, sx, -40, p.x, p.y, R * 1.3, k * 0.2)
        drawBeam(g, dpr, mix(c, 255, 0.5), sx, -40, p.x, p.y, R * 0.4, k * 0.12)
        drawGlow(g, c, p.x, p.y, R * 1.5, k * 0.2)
        put(g, dpr, flare(c), sx, -10, 340, 340, 0, k * 0.7)
        st.light(p.x, p.y, c, k * 1.1, R * 1.1)
      }
      g.fillStyle = '#fff'
      for (const m of motes) {
        const mx = m.x * W + Math.sin(t * 0.6 + m.ph) * 20, my = (m.y * H + t * m.v) % H
        const near = pools.reduce((a, p) => Math.max(a, 1 - Math.hypot(mx - p.x, my - p.y) / (R * 1.1)), 0)
        if (near <= 0) continue
        g.globalAlpha = k * near * (0.35 + 0.5 * Math.sin(t * 3 + m.ph) ** 2)
        g.fillRect(mx, my, m.s, m.s)
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
    },
  }
}

// ---------- neon: glass tubes that strike on, hum, and wash the conversation in colour ----------
type Pt = [number, number]
interface Tube { pts: Pt[]; c: string; at: number; seed: number; body?: HTMLCanvasElement; bloom?: HTMLCanvasElement; ox: number; oy: number }
const PAD = 120
/** bake a tube once: a half resolution blurred bloom and a full resolution body with a white core */
function bake(tu: Tube) {
  const xs = tu.pts.map((p) => p[0]), ys = tu.pts.map((p) => p[1])
  tu.ox = Math.min(...xs) - PAD
  tu.oy = Math.min(...ys) - PAD
  const w = Math.ceil(Math.max(...xs) - tu.ox + PAD), h = Math.ceil(Math.max(...ys) - tu.oy + PAD)
  const path = (g: CanvasRenderingContext2D, k: number) => {
    g.beginPath()
    tu.pts.forEach(([x, y], i) => (i ? g.lineTo((x - tu.ox) * k, (y - tu.oy) * k) : g.moveTo((x - tu.ox) * k, (y - tu.oy) * k)))
  }
  const bloom = document.createElement('canvas')
  bloom.width = Math.ceil(w / 2)
  bloom.height = Math.ceil(h / 2)
  const b = bloom.getContext('2d')!
  b.lineCap = b.lineJoin = 'round'
  b.strokeStyle = tu.c
  b.filter = 'blur(14px)'
  b.lineWidth = 26
  path(b, 0.5)
  b.stroke()
  b.filter = 'blur(5px)'
  b.lineWidth = 9
  path(b, 0.5)
  b.stroke()
  const body = document.createElement('canvas')
  body.width = w
  body.height = h
  const g = body.getContext('2d')!
  g.lineCap = g.lineJoin = 'round'
  const passes: [number, number, string, number][] = [[16, 0.35, tu.c, 6], [8, 0.8, tu.c, 2], [5, 1, mix(tu.c, 255, 0.35), 0], [2.2, 1, mix(tu.c, 255, 0.88), 0]]
  for (const [lw, a, c, bl] of passes) {
    g.filter = bl ? `blur(${bl}px)` : 'none'
    g.globalAlpha = a
    g.strokeStyle = c
    g.lineWidth = lw
    path(g, 1)
    g.stroke()
  }
  // a glint along the glass
  g.filter = 'none'
  g.globalAlpha = 0.5
  g.strokeStyle = '#ffffff'
  g.lineWidth = 0.8
  g.translate(-1.6, -1.6)
  path(g, 1)
  g.stroke()
  tu.body = body
  tu.bloom = bloom
}
export function neon(e: Env): Run {
  const { W, H, pal, layout, col, st } = e
  const tubes: Tube[] = []
  const T = (pts: Pt[], c: string, at: number, seed: number) => tubes.push({ pts, c, at, seed, ox: 0, oy: 0 })
  const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 48): Pt[] =>
    Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as Pt })
  const lx = col.l - 30, rx = col.r + 30, top = H * 0.08, bot = H * 0.92
  const c0 = pal[0], c1 = pal[1 % pal.length], c2 = pal[2 % pal.length]
  if (layout === 0) {
    // the neon sides: a double tube down each side of the conversation, bent at the ends
    for (const [x, d, c, s] of [[lx, 1, c0, 1], [rx, -1, c1, 2]] as const) {
      T([...arc(x + d * 44, top + 44, 44, 44, -Math.PI / 2, d > 0 ? -Math.PI : 0), ...arc(x + d * 44, bot - 44, 44, 44, d > 0 ? Math.PI : 0, Math.PI / 2)], c, s === 1 ? 0.05 : 0.3, s)
      T([[x - d * 18, top + 90], [x - d * 18, bot - 90]], c2, s === 1 ? 0.5 : 0.7, s + 10)
    }
  } else if (layout === 1) {
    const cx = W / 2, cy = H * 0.5, R = Math.min(W, H) * 0.42
    T(arc(cx, cy, R * 1.05, R, -2.4, 2.2, 90), c0, 0.05, 3)
    T(arc(cx, cy, R * 1.22, R * 1.17, 0.9, 5.3, 90), c1, 0.4, 4)
  } else if (layout === 2) {
    const bolt = (x: number, dir: number): Pt[] => [[x, top], [x + dir * 36, top + (bot - top) * 0.28], [x - dir * 14, top + (bot - top) * 0.34], [x + dir * 44, top + (bot - top) * 0.62], [x - dir * 8, top + (bot - top) * 0.68], [x + dir * 30, bot]]
    T(bolt(lx, 1), c0, 0.05, 5)
    T(bolt(rx, -1), c1, 0.4, 6)
  } else {
    // rails above and below the thread with a bowed tube on each side
    T([[col.l - 20, H * 0.06], [col.r + 20, H * 0.06]], c0, 0.05, 7)
    T([[col.l - 20, H * 0.94], [col.r + 20, H * 0.94]], c1, 0.3, 8)
    T(arc(lx + 60, H * 0.5, 40, H * 0.3, -Math.PI / 2, -3 * Math.PI / 2, 40), c1, 0.55, 9)
    T(arc(rx - 60, H * 0.5, 40, H * 0.3, -Math.PI / 2, Math.PI / 2, 40), c0, 0.7, 10)
  }
  for (const tu of tubes) bake(tu)
  // light sources sampled along each tube, about every 110 px
  const taps = tubes.map((tu) => {
    const out: Pt[] = []
    let acc = 110
    for (let i = 1; i < tu.pts.length; i++) {
      acc += Math.hypot(tu.pts[i][0] - tu.pts[i - 1][0], tu.pts[i][1] - tu.pts[i - 1][1])
      if (acc >= 110) { acc = 0; out.push(tu.pts[i]) }
    }
    return out
  })
  // a tube strikes on with stuttering flickers, then hums; now and then it buzzes
  const power = (tu: Tube, t: number) => {
    const u = t - tu.at
    if (u < 0) return 0
    if (u < 0.6) return Math.sin(u * 70 + tu.seed * 3) > -0.1 + u * 1.2 ? 0.95 : 0.1
    const buzz = Math.sin(t * 3.1 + tu.seed * 1.7) > 0.985 ? 0.55 : 1
    return buzz * (0.94 + 0.06 * Math.sin(t * 52 + tu.seed))
  }
  const dur = 5
  return {
    dur, blend: 'screen',
    frame(g, t) {
      g.clearRect(0, 0, W, H)
      const k = env(t, dur, 0.05, 1)
      g.globalCompositeOperation = 'lighter'
      tubes.forEach((tu, i) => {
        const p = power(tu, t) * k
        if (p <= 0.01) return
        g.globalAlpha = Math.min(1, p * 0.95)
        g.drawImage(tu.bloom!, tu.ox, tu.oy, tu.bloom!.width * 2, tu.bloom!.height * 2)
        g.globalAlpha = p
        g.drawImage(tu.body!, tu.ox, tu.oy)
        for (const [x, y] of taps[i]) { drawGlow(g, tu.c, x, y, 230, p * 0.13); st.light(x, y, tu.c, p * 0.85, 360) }
        const mid = tu.pts[Math.floor(tu.pts.length / 2)]
        st.edge(tu.c, 0.55 * p, mid[0], mid[1])
      })
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
    },
  }
}

// ---------- glitter: wands of light trail glitter that falls and twinkles; the bubbles shimmer ----------
export function glitter(e: Env): Run {
  const { W, H, r, pal, layout, dpr, q, st } = e
  const cols = [...pal, '#ffffff', '#ffe6a8']
  const wands = Array.from({ length: layout === 1 ? 2 : 3 }, (_, i) => ({ ph: r() * TAU, fx: lerp(0.35, 0.6, r()), fy: lerp(0.5, 0.9, r()), c: pal[i % pal.length], at: i * 0.35, x: 0, y: 0 }))
  const ps: { x: number; y: number; vx: number; vy: number; life: number; c: string; s: number; ph: number }[] = []
  const cap = Math.round(700 * q)
  const dur = 5.2
  return {
    dur, blend: 'screen',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const k = env(t, dur, 0.2, 1)
      g.globalCompositeOperation = 'lighter'
      for (const w of wands) {
        if (t < w.at) continue
        const u = t - w.at
        // each wand writes a loose figure across the screen
        const nx = layout === 2 ? 0.5 + 0.38 * Math.sin(u * w.fx * 2.4 + w.ph) : lerp(-0.1, 1.1, (u / (dur - 1)) % 1)
        const ny = 0.5 + 0.33 * Math.sin(u * w.fy * 3 + w.ph) * (layout === 1 ? 1.2 : 1)
        const x = nx * W, y = ny * H
        const vx = (x - w.x) / Math.max(dt, 0.001), vy = (y - w.y) / Math.max(dt, 0.001)
        w.x = x; w.y = y
        if (u < 0.05) continue
        const shed = Math.round(lerp(6, 12, q))
        for (let i = 0; i < shed && ps.length < cap; i++) ps.push({ x: x + lerp(-8, 8, r()), y: y + lerp(-8, 8, r()), vx: vx * 0.05 + lerp(-60, 60, r()), vy: vy * 0.05 + lerp(-50, 40, r()), life: lerp(0.9, 2, r()), c: pick(r, cols), s: lerp(6, 16, r()), ph: r() * TAU })
        drawStreak(g, dpr, w.c, x, y, vx, vy, 0.06, 7, k)
        drawGlow(g, w.c, x, y, 90, k * 0.6)
        put(g, dpr, flare('#ffffff'), x, y, 150, 150, t * 2, k)
        st.light(x, y, w.c, k * 1.1, 200)
      }
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i]
        p.life -= dt
        if (p.life <= 0) { ps[i] = ps[ps.length - 1]; ps.pop(); continue }
        p.vx *= Math.exp(-dt * 2)
        p.vy = p.vy * Math.exp(-dt * 2) + 140 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        const tw = 0.3 + 0.7 * Math.max(0, Math.sin(t * 14 + p.ph)) ** 3
        put(g, dpr, flare(p.c), p.x, p.y, p.s * (0.6 + tw), p.s * (0.6 + tw), p.ph + t, k * Math.min(1, p.life) * tw)
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
      st.coatTo('glit', k)
    },
  }
}

// ---------- shockwave: a ring of pressure with a chromatic fringe rolls through the thread ----------
export function shockwave(e: Env): Run {
  const { W, H, r, pal, layout, dpr, q, st } = e
  const newest = st.bubs[st.bubs.length - 1]
  const origin = (i: number): Pt =>
    layout === 0 ? [W / 2, H / 2] : layout === 1 ? [W / 2, H + 20] : layout === 2 && newest ? [newest.x + newest.w / 2, newest.y + newest.h / 2] : [i % 2 ? W * 0.82 : W * 0.18, H * 0.55]
  const waves = Array.from({ length: layout === 3 ? 3 : 2 }, (_, i) => ({ o: origin(i), at: 0.15 + i * 0.85, c: pal[i % pal.length], hit: new Set<number>(), edged: false }))
  const debris: { x: number; y: number; vx: number; vy: number; life: number; c: string }[] = []
  const reach = Math.hypot(W, H)
  const dur = 3.8
  return {
    dur, blend: 'screen',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const k = clamp((dur - t) / 0.6)
      g.globalCompositeOperation = 'lighter'
      for (const w of waves) {
        const u = t - w.at
        if (u < 0) continue
        const [ox, oy] = w.o
        if (u < dt + 0.001) {
          st.edge(w.c, 1.2, ox, oy)
          st.shake(120, r)
          for (let i = 0; i < Math.round(60 * q); i++) { const a = r() * TAU, sp = lerp(300, 1100, r()); debris.push({ x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: lerp(0.4, 0.9, r()), c: pick(r, pal) }) }
        }
        // the ring decelerates as it spreads, thinning and fading
        const R = reach * 0.9 * (1 - Math.exp(-u * 1.05))
        const fall = Math.exp(-u * 0.9)
        if (u < 0.35) { drawGlow(g, w.c, ox, oy, 160 + u * 900, (1 - u / 0.35) * k); put(g, dpr, flare(w.c), ox, oy, 700, 700, 0, (1 - u / 0.35) * k) }
        const wdt = 34 * fall + 6
        for (const [col, dr] of [['#ff3355', -4], ['#33ff88', 0], ['#3388ff', 4]] as const) {
          g.globalAlpha = 0.8 * fall * k
          g.strokeStyle = col
          g.lineWidth = 4 + 5 * fall
          g.beginPath(); g.arc(ox, oy, Math.max(1, R + dr * (1 + fall * 2)), 0, TAU); g.stroke()
        }
        // the pressure front: a soft band of light trailing just inside the ring
        const inner = Math.max(1, R - wdt * 3)
        const band = g.createRadialGradient(ox, oy, inner, ox, oy, R + 2)
        band.addColorStop(0, rgba(w.c, 0))
        band.addColorStop(0.8, rgba(w.c, 0.35))
        band.addColorStop(1, rgba(w.c, 0))
        g.globalAlpha = fall * k
        g.strokeStyle = band
        g.lineWidth = R + 2 - inner
        g.beginPath(); g.arc(ox, oy, (inner + R + 2) / 2, 0, TAU); g.stroke()
        g.globalAlpha = 0.9 * fall * k
        g.strokeStyle = '#ffffff'
        g.lineWidth = 1.6
        g.beginPath(); g.arc(ox, oy, Math.max(1, R), 0, TAU); g.stroke()
        st.bubs.forEach((b, i) => {
          if (w.hit.has(i)) return
          const cx = b.x + b.w / 2, cy = b.y + b.h / 2
          const d = Math.hypot(cx - ox, cy - oy)
          if (R < d) return
          w.hit.add(i)
          const n = d || 1
          const s = 520 * Math.max(0.35, fall)
          st.kick(i, ((cx - ox) / n) * s, ((cy - oy) / n) * s, (r() - 0.5) * 50, 0.6, 0.8 * Math.max(0.4, fall))
        })
        if (!w.edged && R > Math.min(W, H) * 0.45) { w.edged = true; st.edge(w.c, 0.9, ox, oy) }
      }
      for (let i = debris.length - 1; i >= 0; i--) {
        const p = debris[i]
        p.life -= dt
        if (p.life <= 0) { debris[i] = debris[debris.length - 1]; debris.pop(); continue }
        p.vx *= Math.exp(-dt * 2.5)
        p.vy = p.vy * Math.exp(-dt * 2.5) + 200 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        drawStreak(g, dpr, p.c, p.x, p.y, p.vx, p.vy, 0.05, 2, Math.min(1, p.life * 2) * k)
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
    },
  }
}

