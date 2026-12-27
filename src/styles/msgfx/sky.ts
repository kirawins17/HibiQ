import { TAU, clamp, drawGlow, drawStreak, env, flare, lerp, mix, pick, put, soft, sprite, type Env, type Run } from './kit'

type Pt = [number, number]

// ---------- meteors: a meteor shower over a twinkling sky, lighting the bubbles as they pass ----------
export function meteors(e: Env): Run {
  const { W, H, r, pal, layout, dpr, q, st } = e
  const stars = Array.from({ length: Math.round(240 * q) }, () => ({ x: r() * W, y: r() * H, s: r() ** 3 * 2 + 0.6, ph: r() * TAU, c: r() < 0.2 ? pick(r, pal) : '#dfe8ff' }))
  const dir = layout % 2 ? -1 : 1
  const n = Math.round(16 * Math.max(q, 0.7))
  const ms = Array.from({ length: n }, (_, i) => {
    const hero = i === Math.floor(n / 2)
    const sp = hero ? 1500 : lerp(900, 1700, r())
    const ang = (layout === 2 ? Math.PI / 2 - 0.25 : Math.PI / 2 + dir * lerp(0.55, 0.85, r()))
    return { x: lerp(-0.1, 1.1, r()) * W + dir * W * 0.25, y: lerp(-0.25, 0.25, r()) * H, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, at: hero ? 1.8 : lerp(0.2, 4, r()), life: hero ? 1.3 : lerp(0.5, 1, r()), w: hero ? 7 : lerp(2.2, 4.2, r()), c: hero ? '#ffffff' : pick(r, [...pal, '#cfe0ff']), hero, hit: false }
  })
  const dur = 5.6
  return {
    dur, blend: 'screen',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const k = env(t, dur, 0.8, 1.2)
      g.globalCompositeOperation = 'lighter'
      // a faint band of the galaxy behind
      for (let i = 0; i < 5; i++) drawGlow(g, pal[i % pal.length], W * (0.1 + i * 0.2), H * (0.75 - i * 0.12) * (dir > 0 ? 1 : 0.9), W * 0.18, k * 0.09)
      g.fillStyle = '#ffffff'
      for (const s of stars) {
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.5 + s.ph * 5))
        if (s.s > 2) put(g, dpr, flare(s.c), s.x, s.y, s.s * 9, s.s * 9, 0, k * tw)
        else { g.globalAlpha = k * tw * 0.8; g.fillRect(s.x, s.y, s.s, s.s) }
      }
      for (const m of ms) {
        const u = t - m.at
        if (u < 0 || u > m.life) continue
        m.x += m.vx * dt
        m.y += m.vy * dt
        // burns bright in the middle of its path, then winks out
        const a = Math.sin((u / m.life) * Math.PI) ** 0.7 * k
        drawStreak(g, dpr, m.c, m.x, m.y, m.vx, m.vy, m.hero ? 0.42 : 0.26, m.w, a)
        drawGlow(g, m.c, m.x, m.y, m.w * 9, a * 0.7)
        if (m.hero) {
          put(g, dpr, flare('#ffffff'), m.x, m.y, 220, 220, 0, a)
          st.edge(mix(pal[0], 255, 0.5), 0.8 * a, m.x, m.y)
          if (r() < 0.7) drawStreak(g, dpr, pal[0], m.x - m.vx * 0.06 + lerp(-10, 10, r()), m.y - m.vy * 0.06, m.vx * 0.5, m.vy * 0.5 + 200, 0.05, 2, a * 0.8)
        }
        st.light(m.x, m.y, m.c, a * (m.hero ? 1.3 : 0.8), m.hero ? 320 : 180)
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
    },
  }
}

// ---------- galaxy: a spiral galaxy turns into view, differential rotation, glowing core ----------
export function galaxy(e: Env): Run {
  const { W, H, r, pal, layout, dpr, q, st } = e
  const arms = layout === 1 ? 3 : 2
  const R = Math.min(W, H) * 0.62
  const cols = [pal[0], pal[1 % pal.length], pal[2 % pal.length], '#cfe0ff']
  // stars sorted by colour so the fill colour changes only a few times per frame
  const st0 = Array.from({ length: Math.round(1100 * q) }, () => {
    const u = r() ** 0.75
    const arm = Math.floor(r() * arms)
    const spread = (r() - 0.5) * (0.5 + 0.6 * u) * (r() < 0.25 ? 2.5 : 1)
    return { u, a: (arm / arms) * TAU + u * 5.2 + spread, ci: u < 0.18 ? 3 : Math.floor(r() * 3), s: r() < 0.06 ? 2.4 : lerp(1, 2, r()), ph: r() * TAU }
  }).sort((a, b) => a.ci - b.ci)
  const dust = Array.from({ length: Math.round(120 * q) }, () => {
    const u = lerp(0.12, 1, r() ** 0.8)
    const arm = Math.floor(r() * arms)
    return { u, a: (arm / arms) * TAU + u * 5.2 + (r() - 0.5) * 0.35, ci: Math.floor(r() * 3), s: lerp(40, 90, r()) * (1.2 - u * 0.5) }
  })
  const cx = layout === 2 ? W * 0.5 : W * (layout === 3 ? 0.3 : 0.5), cy = H * (layout === 2 ? 0.35 : 0.48)
  const tilt = layout === 3 ? 0.42 : 0.58, rot0 = r() * TAU
  const dur = 5.6
  return {
    dur, blend: 'screen',
    frame(g, t) {
      g.clearRect(0, 0, W, H)
      const k = env(t, dur, 1, 1.4)
      // it swirls in from a point and keeps turning
      const grow = 0.35 + 0.65 * (1 - Math.exp(-t * 1.3)) + t * 0.03
      const spin = rot0 + t * 0.35 + (1 - Math.exp(-t * 1.5)) * 1.6
      const ca = Math.cos(spin * 0.15), sa = Math.sin(spin * 0.15)
      g.globalCompositeOperation = 'lighter'
      drawGlow(g, pal[1 % pal.length], cx, cy, R * grow * 1.1, k * 0.16)
      drawGlow(g, pal[0], cx, cy, R * grow * 0.55, k * 0.25)
      // nebula: soft coloured clouds along the arms, turning with them
      for (const d of dust) {
        const a = d.a + t * (0.9 / (0.25 + d.u)) * 0.35 + spin
        const rr = d.u * R * grow
        const lx = Math.cos(a) * rr, ly = Math.sin(a) * rr * tilt
        drawGlow(g, cols[d.ci], cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, d.s * grow, k * 0.16)
      }
      let ci = -1
      for (let i = 0; i < st0.length; i++) {
        const s = st0[i]
        // inner stars orbit faster than outer ones
        const a = s.a + t * (0.9 / (0.25 + s.u)) * 0.35 + spin
        const rr = s.u * R * grow
        const lx = Math.cos(a) * rr, ly = Math.sin(a) * rr * tilt
        const x = cx + lx * ca - ly * sa, y = cy + lx * sa + ly * ca
        const tw = 0.6 + 0.4 * Math.sin(t * 3 + s.ph)
        if (s.s > 2) { put(g, dpr, flare(cols[s.ci]), x, y, 22, 22, 0, k * tw); continue }
        if (s.ci !== ci) { ci = s.ci; g.fillStyle = mix(cols[ci], 255, 0.35) }
        g.globalAlpha = k * tw * (1 - s.u * 0.5)
        g.fillRect(x, y, s.s, s.s)
      }
      drawGlow(g, '#fff1d6', cx, cy, R * grow * 0.2, k * 0.85)
      put(g, dpr, flare('#ffe7c2'), cx, cy, R * grow * 0.5, R * grow * 0.5, 0, k * 0.6)
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
      st.light(cx, cy, pal[0], k * 0.9, R * grow)
      st.edge(pal[0], 0.35 * k, cx, cy)
    },
  }
}

// ---------- rain: a downpour in depth, splashing off the bubbles, drops sliding down the glass ----------
const drop = (blur: number) => soft('drop', 64, blur, (g) => {
  // a water lens: dark refracted rim below, bright caustic and highlight above
  const gr = g.createRadialGradient(30, 26, 2, 32, 32, 26)
  gr.addColorStop(0, 'rgba(255,255,255,.08)')
  gr.addColorStop(0.7, 'rgba(160,190,230,.12)')
  gr.addColorStop(0.92, 'rgba(10,16,28,.55)')
  gr.addColorStop(1, 'rgba(10,16,28,0)')
  g.fillStyle = gr
  g.beginPath(); g.arc(32, 32, 26, 0, TAU); g.fill()
  g.fillStyle = 'rgba(255,255,255,.85)'
  g.beginPath(); g.ellipse(25, 21, 6, 3.5, -0.6, 0, TAU); g.fill()
  g.fillStyle = 'rgba(200,225,255,.4)'
  g.beginPath(); g.ellipse(38, 46, 8, 3, 0.4, 0, TAU); g.fill()
})
function rainField(W: number, H: number, r: () => number, n: number) {
  return Array.from({ length: n }, () => ({ x: r() * W * 1.3 - W * 0.15, y: r() * H, z: lerp(0.4, 1.4, r() ** 1.5), hit: -1 }))
}
export function rain(e: Env): Run {
  const { W, H, r, layout, dpr, q, st, pal } = e
  const wind = layout === 1 ? 0.22 : layout === 2 ? -0.12 : 0.06
  const drops = rainField(W, H, r, Math.round(340 * q)).sort((a, b) => a.z - b.z)
  const glass = Array.from({ length: Math.round(16 * Math.max(q, 0.7)) }, () => ({ x: r() * W, y: r() * H * 0.8, s: lerp(14, 34, r()), v: 0, stick: r() * 2, trail: 0 }))
  const splashes: { x: number; y: number; vx: number; vy: number; life: number }[] = []
  const tint = pal[0]
  const dur = 6.2
  return {
    dur, blend: 'normal',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const k = env(t, dur, 0.8, 1.2)
      // the room darkens and cools
      g.globalAlpha = k * 0.3
      g.fillStyle = '#07101c'
      g.fillRect(0, 0, W, H)
      g.lineCap = 'round'
      // three passes of falling streaks; one path per pass keeps it to a few draw calls
      for (const [z0, z1, lw, a] of [[0, 0.75, 1, 0.22], [0.75, 1.1, 1.4, 0.4], [1.1, 9, 2.4, 0.5]] as const) {
        g.beginPath()
        for (const d of drops) {
          if (d.z < z0 || d.z >= z1) continue
          const sp = 1300 * d.z
          d.y += sp * dt
          d.x += sp * wind * dt
          if (d.y > H + 40) { d.y = -40 - r() * 80; d.x = r() * W * 1.3 - W * 0.15 }
          const len = 26 + 34 * d.z
          g.moveTo(d.x, d.y)
          g.lineTo(d.x - wind * len, d.y - len)
          // mid drops land on the bubbles: a splash and a tap
          if (d.z >= 0.75 && d.z < 1.1) {
            for (let i = 0; i < st.bubs.length; i++) {
              const b = st.bubs[i]
              if (d.x > b.x + 6 && d.x < b.x + b.w - 6 && d.y > b.y && d.y < b.y + sp * dt + 2) {
                for (let s = 0; s < 3; s++) splashes.push({ x: d.x, y: b.y, vx: lerp(-90, 90, r()), vy: -lerp(60, 160, r()), life: 0.35 })
                st.kick(i, 0, 3, 0)
                d.y = -40 - r() * 80
                break
              }
            }
          }
        }
        g.globalAlpha = a * k
        g.strokeStyle = 'rgba(200,220,255,1)'
        g.lineWidth = lw
        g.stroke()
      }
      g.globalAlpha = k * 0.8
      g.fillStyle = 'rgba(220,235,255,.9)'
      for (let i = splashes.length - 1; i >= 0; i--) {
        const s = splashes[i]
        s.life -= dt
        if (s.life <= 0) { splashes[i] = splashes[splashes.length - 1]; splashes.pop(); continue }
        s.vy += 900 * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        g.fillRect(s.x, s.y, 1.6, 1.6)
      }
      // drops on the glass: they cling, then let go and slide in jerks, leaving a wet trail
      for (const d of glass) {
        d.stick -= dt
        if (d.stick <= 0) { d.v = lerp(d.v, 220, 1 - Math.exp(-dt * 6)); if (r() < dt * 1.5) { d.stick = lerp(0.2, 0.8, r()); d.v = 0 } }
        d.y += d.v * dt
        d.trail = Math.min(140, d.trail + d.v * dt)
        if (d.y > H + 40) { d.y = -30; d.x = r() * W; d.trail = 0 }
        if (d.trail > 4) {
          g.globalAlpha = k * 0.07
          g.strokeStyle = 'rgba(200,220,255,1)'
          g.lineWidth = d.s * 0.12
          g.beginPath(); g.moveTo(d.x, d.y - d.trail); g.lineTo(d.x, d.y); g.stroke()
        }
        put(g, dpr, drop(0), d.x, d.y, d.s, d.s * (1 + d.v / 900), 0, k)
      }
      g.globalAlpha = 1
      for (const b of st.bubs) st.light(b.x + b.w / 2, b.y - 40, mix(tint, 255, 0.6), 0.22 * k, 90)
      st.coatTo('wet', k)
    },
  }
}

// ---------- snow: flakes in depth, crystals up close, settling on the bubbles and frosting them ----------
const crystal = (blur: number) => soft('crystal', 64, blur, (g) => {
  g.translate(32, 32)
  g.strokeStyle = 'rgba(255,255,255,.95)'
  g.lineCap = 'round'
  g.shadowColor = 'rgba(190,220,255,.9)'
  g.shadowBlur = 4
  for (let i = 0; i < 6; i++) {
    g.rotate(TAU / 6)
    g.lineWidth = 2.2
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -24); g.stroke()
    g.lineWidth = 1.5
    for (const [y, l] of [[-9, 7], [-16, 5.5]]) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(-l, y - l); g.moveTo(0, y); g.lineTo(l, y - l); g.stroke()
    }
  }
  g.fillStyle = '#fff'
  g.beginPath(); g.arc(0, 0, 3, 0, TAU); g.fill()
})
const fluff = () => sprite('fluff', 32, 32, (g) => {
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  gr.addColorStop(0, 'rgba(255,255,255,1)')
  gr.addColorStop(0.45, 'rgba(240,248,255,.7)')
  gr.addColorStop(1, 'rgba(230,240,255,0)')
  g.fillStyle = gr
  g.fillRect(0, 0, 32, 32)
})
export function snow(e: Env): Run {
  const { W, H, r, layout, dpr, q, st } = e
  const fl = Array.from({ length: Math.round(260 * q) }, () => {
    const z = lerp(0.35, 1.6, r() ** 1.6)
    return { x: r() * W, y: lerp(-0.4, 0.95, r()) * H, z, ph: r() * TAU, f: lerp(0.6, 1.4, r()), rot: r() * TAU, vr: lerp(-1, 1, r()), crystal: z > 1.15 && r() < 0.55 }
  }).sort((a, b) => a.z - b.z)
  const settled: { b: number; dx: number; s: number; t: number }[] = []
  const dur = 6.4
  return {
    dur, blend: 'normal',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const k = env(t, dur, 0.6, 1.3)
      g.globalAlpha = k * 0.14
      g.fillStyle = '#0c1a2e'
      g.fillRect(0, 0, W, H)
      const gust = (layout === 1 ? 70 : 20) + 50 * Math.sin(t * 0.7) + 30 * Math.max(0, Math.sin(t * 1.9)) ** 4
      for (const p of fl) {
        p.y += (35 + 75 * p.z) * dt
        p.x += (gust * p.z + Math.sin(t * p.f + p.ph) * 26 * p.z) * dt
        p.rot += p.vr * dt
        if (p.y > H + 30) { p.y = -20; p.x = r() * W }
        if (p.x > W + 30) p.x -= W + 60
        if (p.x < -30) p.x += W + 60
        const a = k * lerp(0.45, 1, clamp((p.z - 0.35) / 1))
        // a flake that drifts onto a bubble rests on it and melts away
        if (p.z > 0.8 && p.z < 1.15 && settled.length < 140) {
          for (let i = 0; i < st.bubs.length; i++) {
            const b = st.bubs[i]
            if (p.x > b.x + 8 && p.x < b.x + b.w - 8 && p.y > b.y - 2 && p.y < b.y + 4) { settled.push({ b: i, dx: p.x - b.x, s: 3 + p.z * 3, t }); p.y = -20; p.x = r() * W; break }
          }
        }
        if (p.crystal) put(g, dpr, crystal(p.z > 1.4 ? 3 : 0), p.x, p.y, 14 * p.z * 1.4, 14 * p.z * 1.4, p.rot, a)
        else put(g, dpr, fluff(), p.x, p.y, 3 + p.z * 7 * (p.z < 0.6 ? 0.7 : 1), 3 + p.z * 7 * (p.z < 0.6 ? 0.7 : 1), 0, a)
      }
      for (let i = settled.length - 1; i >= 0; i--) {
        const s = settled[i], b = st.bubs[s.b]
        const age = t - s.t
        if (!b || age > 3.2) { settled.splice(i, 1); continue }
        put(g, dpr, fluff(), b.x + s.dx, b.y + 1, s.s * 2, s.s * 1.4, 0, k * clamp(1.2 - age / 3.2))
      }
      g.globalAlpha = 1
      for (const b of st.bubs) st.light(b.x + b.w / 2, b.y, '#bfe0ff', 0.3 * k, 60)
      st.coatTo('frost', k)
    },
  }
}

// ---------- lightning: a storm; bolts fork down, strike the thread, and everything jumps ----------
function bolt(r: () => number, x0: number, y0: number, x1: number, y1: number, rough: number, depth: number, out: Pt[][]) {
  let pts: Pt[] = [[x0, y0], [x1, y1]]
  // midpoint displacement: each pass halves the segments and the jitter
  let d = rough
  for (let i = 0; i < 7; i++) {
    const nx: Pt[] = [pts[0]]
    for (let j = 1; j < pts.length; j++) {
      const [ax, ay] = pts[j - 1], [bx, by] = pts[j]
      const len = Math.hypot(bx - ax, by - ay) || 1
      const o = (r() - 0.5) * d
      nx.push([(ax + bx) / 2 + (-(by - ay) / len) * o, (ay + by) / 2 + ((bx - ax) / len) * o], pts[j])
    }
    pts = nx
    d *= 0.55
  }
  out.push(pts)
  if (depth > 0) {
    for (let b = 0; b < 3; b++) {
      const [sx, sy] = pts[Math.floor(lerp(0.2, 0.7, r()) * pts.length)]
      const ang = Math.atan2(y1 - y0, x1 - x0) + (r() < 0.5 ? -1 : 1) * lerp(0.35, 0.9, r())
      const L = Math.hypot(x1 - x0, y1 - y0) * lerp(0.2, 0.4, r())
      bolt(r, sx, sy, sx + Math.cos(ang) * L, sy + Math.sin(ang) * L, rough * 0.4, depth - 1, out)
    }
  }
}
export function lightning(e: Env): Run {
  const { W, H, r, pal, layout, st, q } = e
  const c = layout % 2 ? mix(pal[0], 255, 0.55) : '#cfe0ff'
  const times = layout === 2 ? [0.35, 0.6, 2.2, 3.4] : [0.4, 1.6, 1.85, 3.1]
  const strikes = times.map((at, i) => ({ at, paths: [] as Pt[][], done: false, x: 0, y: 0, i }))
  const rainD = rainField(W, H, r, Math.round(160 * q))
  let flash = 0
  const dur = 4.6
  return {
    dur, blend: 'normal',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const k = env(t, dur, 0.4, 0.8)
      for (const s of strikes) {
        if (s.done || t < s.at) continue
        s.done = true
        // the bolt goes for a message bubble when there is one in reach
        const b = st.bubs.length ? st.bubs[Math.floor(r() * st.bubs.length)] : null
        const tx = b && s.i % 2 === 0 ? b.x + b.w * lerp(0.2, 0.8, r()) : lerp(0.15, 0.85, r()) * W
        const ty = b && s.i % 2 === 0 ? b.y : H * lerp(0.75, 1, r())
        bolt(r, tx + lerp(-0.2, 0.2, r()) * W, -10, tx, ty, W * 0.2, 2, s.paths)
        s.x = tx; s.y = ty
        flash = 1
        st.push(tx, ty, 900, W * 0.5, 1.4)
        st.shake(260, r)
        st.flashAll(0.6)
        st.edge(c, 1.6, tx, 0)
        st.light(tx, ty, c, 1.5, W * 0.6)
      }
      flash *= Math.exp(-dt * 7)
      // storm dark, broken by the flash
      g.globalAlpha = k * 0.5 * (1 - Math.min(1, flash * 1.4))
      g.fillStyle = '#04060d'
      g.fillRect(0, 0, W, H)
      if (flash > 0.02) { g.globalAlpha = flash * 0.38 * k; g.fillStyle = mix(c, 255, 0.4); g.fillRect(0, 0, W, H) }
      g.beginPath()
      for (const d of rainD) {
        d.y += 1500 * d.z * dt
        d.x += 180 * dt
        if (d.y > H + 40) { d.y = -40; d.x = r() * W * 1.3 - W * 0.15 }
        g.moveTo(d.x, d.y); g.lineTo(d.x - 6, d.y - 36 * d.z)
      }
      g.globalAlpha = k * (0.18 + flash * 0.4)
      g.strokeStyle = '#c8dcff'
      g.lineWidth = 1
      g.stroke()
      g.globalCompositeOperation = 'lighter'
      g.lineCap = g.lineJoin = 'round'
      for (const s of strikes) {
        const u = t - s.at
        if (!s.done || u > 0.45) continue
        // a stroke flickers: a few return strokes in quick succession
        const pulse = u < 0.06 ? 1 : u < 0.12 ? 0.3 : u < 0.2 ? 0.9 : Math.max(0, 1 - (u - 0.2) / 0.25) * 0.6
        s.paths.forEach((pts, pi) => {
          const main = pi === 0
          for (const [lw, a, col] of [[main ? 22 : 10, 0.12, c], [main ? 8 : 4, 0.4, c], [main ? 2.6 : 1.3, 1, '#ffffff']] as const) {
            g.globalAlpha = a * pulse * k * (main ? 1 : 0.7)
            g.strokeStyle = col
            g.lineWidth = lw
            g.beginPath()
            pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
            g.stroke()
          }
        })
        drawGlow(g, c, s.x, s.y, 160, pulse * k)
        put(g, e.dpr, flare('#ffffff'), s.x, s.y, 300, 300, 0, pulse * k)
        if (pulse > 0.5) st.light(s.x, s.y, c, pulse * 1.4, W * 0.5)
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
      st.coatTo('wet', 0.6 * k)
    },
  }
}

