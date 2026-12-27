import { TAU, clamp, drawGlow, flare, glow, lerp, mix, pick, put, rgba, soft, type Env, type Run } from './kit'

/** a sprite drawn with rotation `a` and a flip `sy` (-1..1) along its own y axis: a tumbling card */
function card(g: CanvasRenderingContext2D, dpr: number, img: CanvasImageSource, x: number, y: number, w: number, h: number, a: number, sy: number, alpha: number) {
  if (alpha <= 0.004) return
  g.globalAlpha = Math.min(1, alpha)
  const c = Math.cos(a) * dpr, s = Math.sin(a) * dpr
  g.setTransform(c, s, -s * sy, c * sy, x * dpr, y * dpr)
  g.drawImage(img, -w / 2, -h / 2, w, h)
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
}
/** depth of field: far things and things right by the lens are out of focus */
const defocus = (z: number) => (z < 0.75 ? 3 : z > 1.32 ? 4 : 0)

// ---------- confetti: tumbling paper in three depths, glinting as it turns face on ----------
const paper = (c: string, shape: number, back: boolean, blur: number) => soft(`paper${c}${shape}${back}`, 48, blur, (g) => {
  g.translate(24, 24)
  const s = 30
  const gr = g.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2)
  const base = back ? mix(c, 0, 0.32) : c
  gr.addColorStop(0, mix(base, 255, back ? 0.05 : 0.3))
  gr.addColorStop(1, base)
  g.fillStyle = gr
  g.beginPath()
  if (shape === 0) g.rect(-s / 2, -s / 5, s, s / 2.5)
  else if (shape === 1) g.arc(0, 0, s * 0.3, 0, TAU)
  else if (shape === 2) { g.moveTo(-s * 0.6, -2); g.bezierCurveTo(-s * 0.25, -s * 0.4, s * 0.25, s * 0.3, s * 0.6, -2); g.lineTo(s * 0.6, 4); g.bezierCurveTo(s * 0.25, s * 0.42, -s * 0.25, -s * 0.28, -s * 0.6, 4) }
  else if (shape === 3) { g.moveTo(0, -s * 0.45); g.lineTo(s * 0.45, s * 0.38); g.lineTo(-s * 0.45, s * 0.38) }
  else for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - Math.PI / 2, rr = i % 2 ? s * 0.2 : s * 0.46; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) }
  g.closePath()
  g.fill()
})
export function confetti(e: Env): Run {
  const { W, H, r, pal, layout, dpr, q, st } = e
  const n = Math.round(200 * q)
  const ps = Array.from({ length: n }, (_, i) => {
    const z = lerp(0.5, 1.5, r() ** 1.3)
    const p = { x: 0, y: 0, vx: 0, vy: 0, z, ph: r() * TAU, spin: lerp(3, 10, r()) * (r() < 0.5 ? -1 : 1), rot: r() * TAU, vr: lerp(-2.5, 2.5, r()), shape: Math.floor(r() * 5), c: pick(r, pal), s: lerp(16, 26, r()) * z, start: 0, hit: false }
    if (layout === 0) { p.x = r() * W; p.y = -30 - r() * H * 0.3; p.vx = lerp(-40, 40, r()); p.vy = lerp(200, 380, r()); p.start = r() * 0.4 }
    else if (layout === 1 || layout === 3) {
      // cannons: a spray up and across, then the paper catches the air
      const left = i % 2 === 0
      const ang = (left ? -Math.PI / 2.6 : -Math.PI + Math.PI / 2.6) + lerp(-0.35, 0.35, r())
      const sp = lerp(800, 1700, r())
      p.x = left ? -10 : W + 10
      p.y = layout === 1 ? H : H * 0.78
      p.vx = Math.cos(ang) * sp
      p.vy = Math.sin(ang) * sp
      p.start = r() * 0.3 + (layout === 3 && i % 4 === 0 ? 0.9 : 0)
    } else {
      p.x = W / 2; p.y = H * 0.4
      const ang = r() * TAU, sp = lerp(150, 1200, r() ** 0.7)
      p.vx = Math.cos(ang) * sp; p.vy = Math.sin(ang) * sp - 200
    }
    return p
  }).sort((a, b) => a.z - b.z)
  const glints: number[] = []
  let boomed = false
  const dur = 5.4
  return {
    dur, blend: 'normal',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      if (!boomed) {
        boomed = true
        if (layout === 1 || layout === 3) { st.push(0, H, 520, W * 0.8, 0.5); st.push(W, H, 520, W * 0.8, 0.5) }
        else if (layout === 2) st.push(W / 2, H * 0.4, 900, W * 0.6, 0.8)
        else st.throb(1.2)
      }
      const fade = clamp((dur - t) / 1)
      glints.length = 0
      for (const p of ps) {
        if (t < p.start) continue
        const k = 1.6 + 0.6 * p.z
        p.ph += p.spin * dt
        p.rot += p.vr * dt
        const tilt = Math.cos(p.ph)
        // drag toward a terminal speed; the tilt of the sheet couples into a sideways glide
        p.vx += (-p.vx * k + Math.sin(p.ph * 0.5) * 150 * p.z) * dt
        p.vy += (-p.vy * k + 430 * (0.8 + 0.2 * p.z)) * dt
        p.x += p.vx * dt
        p.y += p.vy * dt * (0.82 + 0.18 * Math.abs(tilt))
        if (p.y > H + 40 || p.y < -H) continue
        // near paper that lands on a bubble taps it
        if (!p.hit && p.z > 0.95 && p.vy > 0) {
          for (let i = 0; i < st.bubs.length; i++) {
            const b = st.bubs[i]
            if (p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + 14) { p.hit = true; st.kick(i, p.vx * 0.01, 14 * p.z, (r() - 0.5) * 6); break }
          }
        }
        const depth = lerp(0.45, 1, clamp((p.z - 0.5) / 0.8))
        if (p.z > 1.05) st.light(p.x, p.y, p.c, 0.4 * fade, 120)
        card(g, dpr, paper(p.c, p.shape, tilt < 0, defocus(p.z)), p.x, p.y, p.s * 1.6, p.s * 1.6, p.rot, Math.max(0.08, Math.abs(tilt)) * Math.sign(tilt || 1), fade * depth)
        if (Math.abs(tilt) > 0.97 && p.z > 0.8) { glints.push(p.x, p.y, p.s); st.light(p.x, p.y, p.c, 0.6, 140) }
      }
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < glints.length; i += 3) put(g, dpr, flare('#fff4dc'), glints[i], glints[i + 1], glints[i + 2] * 2.6, glints[i + 2] * 2.6, 0, fade * 0.8)
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
    },
  }
}

// ---------- hearts: glossy, in depth, beating together; the conversation beats with them ----------
const heartPath = (g: CanvasRenderingContext2D, s: number) => {
  const y = -s * 0.47
  g.beginPath()
  g.moveTo(0, y + s * 0.3)
  g.bezierCurveTo(0, y, -s * 0.5, y - s * 0.1, -s * 0.5, y + s * 0.25)
  g.bezierCurveTo(-s * 0.5, y + s * 0.55, 0, y + s * 0.75, 0, y + s * 0.95)
  g.bezierCurveTo(0, y + s * 0.75, s * 0.5, y + s * 0.55, s * 0.5, y + s * 0.25)
  g.bezierCurveTo(s * 0.5, y - s * 0.1, 0, y, 0, y + s * 0.3)
  g.closePath()
}
export const heart = (c: string, blur = 0) => soft('heart' + c, 128, blur, (g) => {
  g.translate(64, 64)
  heartPath(g, 74)
  const gr = g.createLinearGradient(-30, -34, 26, 40)
  gr.addColorStop(0, mix(c, 255, 0.45))
  gr.addColorStop(0.45, c)
  gr.addColorStop(1, mix(c, 0, 0.4))
  g.fillStyle = gr
  g.fill()
  g.save()
  heartPath(g, 74)
  g.clip()
  // subsurface: light pooling at the bottom rim, like glass candy
  const rim = g.createRadialGradient(0, -10, 16, 0, -6, 48)
  rim.addColorStop(0, 'rgba(255,255,255,0)')
  rim.addColorStop(0.8, 'rgba(255,255,255,.05)')
  rim.addColorStop(1, 'rgba(255,255,255,.35)')
  g.fillStyle = rim
  g.fillRect(-64, -64, 128, 128)
  g.restore()
  g.fillStyle = 'rgba(255,255,255,.7)'
  g.beginPath()
  g.ellipse(-16, -19, 9, 5, -0.7, 0, TAU)
  g.fill()
  g.fillStyle = 'rgba(255,255,255,.45)'
  g.beginPath()
  g.arc(-4, -25, 2.6, 0, TAU)
  g.fill()
})
export function hearts(e: Env): Run {
  const { W, H, r, pal, layout, dpr, q, st } = e
  const ps = Array.from({ length: Math.round(38 * q) }, (_, i) => {
    const z = lerp(0.5, 1.55, r())
    const p = { x: 0, y: 0, vx: 0, vy: 0, z, sw: lerp(14, 44, r()), f: lerp(0.8, 1.8, r()), ph: r() * TAU, s: lerp(30, 58, r()) * z, c: pal[i % pal.length], start: r() * 1.4, rot: lerp(-0.4, 0.4, r()) }
    if (layout === 0) { p.x = lerp(0.03, 0.97, r()) * W; p.y = H + 40 + r() * 160; p.vy = -lerp(220, 360, r()) * (0.7 + 0.3 * z) }
    else if (layout === 1) {
      p.x = W / 2 + lerp(-60, 60, r()); p.y = H + 40
      const a = -Math.PI / 2 + lerp(-0.8, 0.8, r()), sp = lerp(420, 820, r())
      p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp; p.start *= 0.35
    } else {
      const left = i % 2 === 0
      p.x = left ? -40 : W + 40; p.y = lerp(0.55, 1.05, r()) * H
      p.vx = (left ? 1 : -1) * lerp(60, 160, r()); p.vy = -lerp(120, 240, r())
    }
    return p
  }).sort((a, b) => a.z - b.z)
  let lastBeat = -1
  const dur = 5.4
  return {
    dur, blend: 'normal',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const fade = clamp((dur - t) / 0.9)
      // one shared double beat (lub dub) drives the hearts and the bubbles
      const bt = t * 1.2
      const b = bt % 1
      const beat = Math.exp(-b * 13) + 0.6 * Math.exp(-Math.abs(b - 0.27) * 15)
      const n = Math.floor(bt)
      if (n !== lastBeat && t > 0.3 && t < dur - 0.8) { lastBeat = n; st.throb(0.9); st.edge(pal[0], 0.55, W / 2, H) }
      for (const p of ps) {
        if (t < p.start) continue
        if (layout === 1) { p.vx *= Math.exp(-0.9 * dt); p.vy = p.vy * Math.exp(-0.9 * dt) - 55 * dt }
        p.x += (p.vx + Math.cos(t * p.f * 2 + p.ph) * p.sw) * dt
        p.y += p.vy * dt
        if (p.y < -120) continue
        const sz = p.s * (1 + 0.1 * beat) * 2.2
        const a = fade * lerp(0.5, 1, clamp(p.z - 0.5)) * clamp((t - p.start) / 0.3)
        const rot = p.rot + Math.sin(t * p.f + p.ph) * 0.22
        if (p.z > 0.8 && p.z < 1.32) {
          // a warm bloom behind the sharp hearts, swelling on the beat
          g.globalCompositeOperation = 'lighter'
          drawGlow(g, p.c, p.x, p.y, sz * 0.8, a * (0.22 + 0.25 * beat))
          g.globalCompositeOperation = 'source-over'
          st.light(p.x, p.y, p.c, 0.5 + 0.3 * beat, 190)
        }
        put(g, dpr, heart(p.c, defocus(p.z)), p.x, p.y, sz, sz, rot, a)
      }
      g.globalAlpha = 1
    },
  }
}

// ---------- balloons: buoyant, glossy, strings that lag, and they bump the bubbles ----------
export const balloon = (c: string, blur = 0) => soft('balloon' + c, 128, blur, (g) => {
  g.translate(16, 0)
  g.beginPath()
  g.moveTo(48, 118)
  g.bezierCurveTo(44, 108, 10, 92, 10, 52)
  g.bezierCurveTo(10, 22, 28, 5, 48, 5)
  g.bezierCurveTo(68, 5, 86, 22, 86, 52)
  g.bezierCurveTo(86, 92, 52, 108, 48, 118)
  g.closePath()
  const gr = g.createRadialGradient(34, 34, 3, 48, 56, 66)
  gr.addColorStop(0, mix(c, 255, 0.6))
  gr.addColorStop(0.35, c)
  gr.addColorStop(0.85, mix(c, 0, 0.45))
  gr.addColorStop(1, mix(c, 0, 0.2))
  g.fillStyle = gr
  g.fill()
  // translucent latex: light passing through brightens the lower rim
  g.save()
  g.clip()
  const tr = g.createRadialGradient(56, 96, 2, 56, 96, 40)
  tr.addColorStop(0, rgba(mix(c, 255, 0.5), 0.55))
  tr.addColorStop(1, rgba(c, 0))
  g.fillStyle = tr
  g.fillRect(0, 40, 96, 90)
  g.restore()
  g.strokeStyle = 'rgba(255,255,255,.25)'
  g.lineWidth = 2
  g.beginPath()
  g.arc(48, 52, 34, 0.15, 1.15)
  g.stroke()
  g.fillStyle = 'rgba(255,255,255,.75)'
  g.beginPath()
  g.ellipse(31, 29, 6, 13, -0.45, 0, TAU)
  g.fill()
  g.fillStyle = 'rgba(255,255,255,.4)'
  g.beginPath()
  g.arc(41, 17, 2.4, 0, TAU)
  g.fill()
  g.fillStyle = mix(c, 0, 0.35)
  g.beginPath()
  g.moveTo(48, 116)
  g.lineTo(42, 126)
  g.lineTo(54, 126)
  g.closePath()
  g.fill()
})
export function balloons(e: Env): Run {
  const { W, H, r, pal, layout, dpr, q, st } = e
  const ps = Array.from({ length: Math.round(16 * Math.max(q, 0.7)) }, (_, i) => {
    const z = lerp(0.6, 1.45, r())
    const s = lerp(52, 78, r()) * z
    const x = layout === 0 ? lerp(0.05, 0.95, r()) * W : layout === 1 ? lerp(-0.1, 0.55, r()) * W : W / 2 + lerp(-0.25, 0.25, r()) * W
    return { x, y: H + s * 0.6 + r() * H * 0.3, vx: 0, vy: 0, lift: lerp(230, 340, r()) * (0.75 + 0.25 * z), wind: layout === 1 ? lerp(50, 120, r()) : lerp(-25, 25, r()), sw: lerp(18, 40, r()), f: lerp(0.5, 1.1, r()), ph: r() * TAU, s, z, c: pal[i % pal.length], start: r() * 1, tilt: 0 }
  }).sort((a, b) => a.z - b.z)
  const dur = 6.4
  return {
    dur, blend: 'normal',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const fade = clamp((dur - t) / 0.8)
      for (const p of ps) {
        if (t < p.start) continue
        const u = t - p.start
        // buoyancy against air drag, plus a lazy sway
        const tx = p.wind + Math.cos(u * p.f + p.ph) * p.sw * p.f * 2.2
        p.vx += (tx - p.vx) * 1.6 * dt
        p.vy += (-p.lift - p.vy) * 1.2 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        const R = p.s * 0.36
        // the near layer shares the conversation's depth: balloons bounce off bubbles and bump them
        if (p.z > 0.9) {
          for (let i = 0; i < st.bubs.length; i++) {
            const b = st.bubs[i]
            const cy = p.y - p.s * 0.05
            const nx = p.x - clamp(p.x, b.x, b.x + b.w), ny = cy - clamp(cy, b.y, b.y + b.h)
            const d = Math.hypot(nx, ny)
            if (d >= R || d === 0) continue
            const ux = nx / d, uy = ny / d, pen = R - d
            p.x += ux * pen; p.y += uy * pen
            const vn = p.vx * ux + p.vy * uy
            if (vn < 0) {
              p.vx -= 1.5 * vn * ux; p.vy -= 1.5 * vn * uy
              st.kick(i, -ux * -vn * 0.45, -uy * -vn * 0.45, ux * vn * 0.05, -vn * 0.0011)
              st.light(p.x, cy, p.c, 0.55, R * 3)
            }
          }
        }
        if (p.y < -p.s * 2.4) continue
        if (p.z > 0.9) st.light(p.x, p.y, p.c, 0.4 * fade, p.s * 2.2)
        p.tilt = lerp(p.tilt, clamp(p.vx * 0.004, -0.3, 0.3), 1 - Math.exp(-dt * 4))
        const S = p.s * 1.32
        const a = fade * lerp(0.55, 1, clamp((p.z - 0.6) / 0.8))
        // the string trails behind the motion, with a little wave travelling down it
        g.globalAlpha = a * 0.7
        g.strokeStyle = 'rgba(255,255,255,.6)'
        g.lineWidth = 1.1 * p.z
        const h = S * 0.85
        const sx = p.x - Math.sin(p.tilt) * S * 0.58, sy = p.y + Math.cos(p.tilt) * S * 0.58
        g.beginPath()
        g.moveTo(sx, sy)
        g.bezierCurveTo(sx - p.vx * 0.05 + Math.sin(u * 3 + p.ph) * 6, sy + h * 0.4, sx - p.vx * 0.12 + Math.sin(u * 2.4 + p.ph) * 9, sy + h * 0.8, sx - p.vx * 0.2 + Math.sin(u * 2 + p.ph) * 5, sy + h * 1.25)
        g.stroke()
        // the sprite's body centre sits 12/128 above its middle
        put(g, dpr, balloon(p.c, defocus(p.z)), p.x - Math.sin(p.tilt) * S * 0.094, p.y + Math.cos(p.tilt) * S * 0.094, S, S, p.tilt, a)
      }
      g.globalAlpha = 1
    },
  }
}

// ---------- money: bills gliding like falling leaves, gold coins spinning and glinting ----------
const bill = (c: string, back: boolean, blur: number) => soft(`bill${c}${back}`, 128, blur, (g) => {
  g.translate(64, 64)
  const w = 104, h = 50
  const base = back ? mix(c, 0, 0.3) : c
  const gr = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2)
  gr.addColorStop(0, mix(base, 255, 0.25))
  gr.addColorStop(0.5, base)
  gr.addColorStop(1, mix(base, 0, 0.25))
  g.fillStyle = gr
  g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 3); g.fill()
  g.strokeStyle = rgba(mix(base, 255, 0.6), 0.6)
  g.lineWidth = 1.5
  g.strokeRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10)
  g.fillStyle = rgba(mix(base, 0, 0.35), 0.8)
  g.beginPath(); g.ellipse(0, 0, 13, 16, 0, 0, TAU); g.fill()
  g.fillStyle = rgba(mix(base, 255, 0.75), 0.95)
  g.font = '700 22px Georgia, serif'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText('$', 0, 1)
  g.font = '700 10px Georgia, serif'
  for (const [x, y] of [[-40, -15], [40, 15]]) g.fillText('100', x, y)
})
const coin = (blur: number) => soft('coin', 64, blur, (g) => {
  const gr = g.createRadialGradient(24, 22, 2, 32, 32, 28)
  gr.addColorStop(0, '#fff6c8')
  gr.addColorStop(0.4, '#ffd34d')
  gr.addColorStop(0.85, '#c98a12')
  gr.addColorStop(1, '#8a5a06')
  g.fillStyle = gr
  g.beginPath(); g.arc(32, 32, 27, 0, TAU); g.fill()
  g.strokeStyle = 'rgba(255,240,180,.7)'
  g.lineWidth = 2
  g.beginPath(); g.arc(32, 32, 21, 0, TAU); g.stroke()
})
export function money(e: Env): Run {
  const { W, H, r, pal, layout, dpr, q, st } = e
  const green = layout % 2 === 0 ? '#3fae6a' : pal[0]
  const ps = Array.from({ length: Math.round(70 * q) }, (_, i) => {
    const z = lerp(0.55, 1.5, r())
    const isCoin = i % 3 === 0
    return { isCoin, x: r() * W, y: -40 - r() * H * (layout === 1 ? 1.4 : 0.9), vx: 0, vy: lerp(120, 220, r()), z, ph: r() * TAU, f: lerp(1.6, 2.8, r()), spin: lerp(5, 11, r()), rot: r() * TAU, amp: lerp(60, 140, r()), s: (isCoin ? lerp(22, 30, r()) : lerp(70, 96, r())) * z }
  }).sort((a, b) => a.z - b.z)
  const glints: number[] = []
  const dur = 5.6
  return {
    dur, blend: 'normal',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const fade = clamp((dur - t) / 1)
      glints.length = 0
      for (const p of ps) {
        p.ph += p.f * dt
        if (p.isCoin) {
          p.vy = Math.min(p.vy + 900 * dt, 520 * p.z)
          p.x += Math.sin(p.ph) * 12 * dt
        } else {
          // the falling leaf: a pendulum glide; the bill dips as it swings and rises at the ends
          const sw = Math.sin(p.ph)
          p.vx = Math.cos(p.ph) * p.amp
          p.vy = lerp(p.vy, (110 + 160 * Math.abs(Math.cos(p.ph))) * (0.7 + 0.3 * p.z), 1 - Math.exp(-dt * 3))
          p.rot = sw * 0.5
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        if (p.y > H + 60 || p.y < -100) continue
        const a = fade * lerp(0.5, 1, clamp((p.z - 0.55) / 0.8))
        if (p.isCoin) {
          const sx = Math.cos(t * p.spin + p.ph)
          card(g, dpr, coin(defocus(p.z)), p.x, p.y, p.s * 2, p.s * 2, Math.PI / 2, Math.max(0.12, Math.abs(sx)), a)
          if (Math.abs(sx) > 0.96 && p.z > 0.8) glints.push(p.x, p.y, p.s)
        } else {
          const flip = Math.cos(p.ph * 0.5 + p.z)
          card(g, dpr, bill(green, flip < 0, defocus(p.z)), p.x, p.y, p.s * 1.25, p.s * 1.25, p.rot, Math.max(0.25, Math.abs(flip)) * Math.sign(flip || 1), a)
        }
      }
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < glints.length; i += 3) {
        put(g, dpr, flare('#ffd75e'), glints[i], glints[i + 1], glints[i + 2] * 4, glints[i + 2] * 4, 0, fade)
        st.light(glints[i], glints[i + 1], '#ffd36b', 0.8, 220)
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
      st.coatTo('glit', 0.35 * fade)
    },
  }
}

// ---------- petals: sakura or rose petals riding gusts of wind ----------
const petal = (c: string, blur: number) => soft('petal' + c, 64, blur, (g) => {
  g.translate(32, 34)
  g.beginPath()
  g.moveTo(0, 24)
  g.bezierCurveTo(-20, 12, -18, -14, -6, -22)
  g.lineTo(0, -16)
  g.lineTo(6, -22)
  g.bezierCurveTo(18, -14, 20, 12, 0, 24)
  g.closePath()
  const gr = g.createLinearGradient(0, 24, 0, -22)
  gr.addColorStop(0, mix(c, 0, 0.15))
  gr.addColorStop(0.5, c)
  gr.addColorStop(1, mix(c, 255, 0.55))
  g.fillStyle = gr
  g.fill()
  g.strokeStyle = rgba(mix(c, 255, 0.7), 0.35)
  g.lineWidth = 1
  g.beginPath(); g.moveTo(0, 20); g.quadraticCurveTo(2, 0, 0, -14); g.stroke()
})
export function petals(e: Env): Run {
  const { W, H, r, pal, layout, dpr, q, st } = e
  const dir = layout === 1 ? -1 : 1
  const ps = Array.from({ length: Math.round(90 * q) }, () => {
    const z = lerp(0.5, 1.6, r() ** 1.2)
    return { x: lerp(-0.3, 1, r()) * W * (dir > 0 ? 1 : -1) + (dir > 0 ? 0 : W), y: lerp(-0.5, 0.7, r()) * H, z, ph: r() * TAU, f: lerp(1.2, 2.6, r()), tum: lerp(2, 5, r()), rot: r() * TAU, s: lerp(16, 26, r()) * z, c: pick(r, pal), vx: 0, vy: 0 }
  }).sort((a, b) => a.z - b.z)
  const dur = 6
  return {
    dur, blend: 'normal',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const fade = clamp((dur - t) / 1.1) * clamp(t / 0.6)
      // gusts: a slow swell of wind with a couple of stronger breaths
      const gust = (layout === 2 ? 40 : 110) + 120 * Math.max(0, Math.sin(t * 1.1)) ** 3 + 40 * Math.sin(t * 2.7)
      for (const p of ps) {
        p.ph += p.f * dt
        p.vx = lerp(p.vx, dir * gust * (0.5 + 0.5 * p.z) + Math.cos(p.ph) * 50, 1 - Math.exp(-dt * 2))
        p.vy = lerp(p.vy, (70 + 60 * Math.abs(Math.sin(p.ph))) * (0.6 + 0.4 * p.z), 1 - Math.exp(-dt * 2))
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.rot += p.tum * 0.3 * dt
        if (p.y > H + 40 || p.x < -80 || p.x > W + 80) continue
        const flip = Math.cos(t * p.tum + p.ph)
        card(g, dpr, petal(p.c, defocus(p.z)), p.x, p.y, p.s * 2.2, p.s * 2.2, p.rot, Math.max(0.15, Math.abs(flip)), fade * lerp(0.55, 1, clamp((p.z - 0.5) / 0.8)))
      }
      g.globalAlpha = 1
      // the conversation takes on a faint blush of the petals
      for (const b of st.bubs) st.light(b.x + b.w * 0.2, b.y - 10, pal[0], 0.35 * fade * clamp(t / 1.5), 80)
    },
  }
}

// ---------- bubbles: iridescent soap bubbles that rise, wobble, and pop on the chat bubbles ----------
const soap = () =>
  soft('soap', 128, 0, (g) => {
    const c = 64
    // thin film: a hue sweep around the rim, strongest at the edge
    const cg = g.createConicGradient(-0.6, c, c)
    ;['#ff6ad5', '#ffd36b', '#6bffb8', '#6bc8ff', '#b06bff', '#ff6ad5'].forEach((x, i, a) => cg.addColorStop(i / (a.length - 1), x))
    g.fillStyle = cg
    g.beginPath(); g.arc(c, c, 60, 0, TAU); g.fill()
    g.globalCompositeOperation = 'destination-in'
    const m = g.createRadialGradient(c, c, 0, c, c, 60)
    m.addColorStop(0, 'rgba(0,0,0,0.03)')
    m.addColorStop(0.72, 'rgba(0,0,0,0.12)')
    m.addColorStop(0.94, 'rgba(0,0,0,0.85)')
    m.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = m
    g.fillRect(0, 0, 128, 128)
    g.globalCompositeOperation = 'source-over'
    g.fillStyle = 'rgba(255,255,255,.85)'
    g.beginPath(); g.ellipse(40, 38, 13, 7, -0.7, 0, TAU); g.fill()
    g.fillStyle = 'rgba(255,255,255,.35)'
    g.beginPath(); g.ellipse(88, 92, 7, 3.5, -0.7, 0, TAU); g.fill()
  })
export function bubbles(e: Env): Run {
  const { W, H, r, layout, dpr, q, st, pal } = e
  const ps = Array.from({ length: Math.round(46 * q) }, () => {
    const z = lerp(0.5, 1.5, r())
    return { x: layout === 1 ? W / 2 + lerp(-0.1, 0.1, r()) * W : r() * W, y: H + 40 + r() * H * 0.7, vy: -lerp(70, 150, r()) * z, z, ph: r() * TAU, f: lerp(1, 2.2, r()), s: lerp(26, 70, r()) * z, popped: -1, vx: layout === 1 ? lerp(-90, 90, r()) : 0 }
  }).sort((a, b) => a.z - b.z)
  const pops: { x: number; y: number; t: number; s: number }[] = []
  const dur = 6
  return {
    dur, blend: 'screen',
    frame(g, t, dt) {
      g.clearRect(0, 0, W, H)
      const fade = clamp((dur - t) / 1)
      for (const p of ps) {
        if (p.popped >= 0) continue
        p.x += (p.vx + Math.sin(t * p.f + p.ph) * 22) * dt
        p.vx *= Math.exp(-dt * 0.6)
        p.y += p.vy * dt
        if (p.y < -p.s) continue
        const R = p.s / 2
        if (p.z > 0.85) {
          for (let i = 0; i < st.bubs.length; i++) {
            const b = st.bubs[i]
            if (p.x > b.x - R * 0.5 && p.x < b.x + b.w + R * 0.5 && p.y > b.y && p.y - R < b.y + b.h) {
              p.popped = t
              pops.push({ x: p.x, y: p.y - R * 0.6, t, s: p.s })
              st.kick(i, 0, -18, (r() - 0.5) * 4, 0.04)
              st.light(p.x, p.y, pick(r, pal), 0.9, 160)
              break
            }
          }
          if (p.popped >= 0) continue
        }
        const wob = 1 + 0.05 * Math.sin(t * 7 + p.ph)
        const a = fade * lerp(0.45, 1, clamp((p.z - 0.5) / 0.8))
        put(g, dpr, soap(), p.x, p.y, p.s * wob, p.s / wob, Math.sin(t * 0.7 + p.ph) * 0.6, a)
      }
      // a pop: a bright ring snapping outward and a spray of fine droplets
      g.globalCompositeOperation = 'lighter'
      for (let i = pops.length - 1; i >= 0; i--) {
        const o = pops[i], u = (t - o.t) / 0.35
        if (u > 1) { pops.splice(i, 1); continue }
        g.globalAlpha = (1 - u) * 0.9 * fade
        g.strokeStyle = 'rgba(255,255,255,.9)'
        g.lineWidth = 2 * (1 - u)
        g.beginPath(); g.arc(o.x, o.y, o.s * (0.5 + u * 0.6), 0, TAU); g.stroke()
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * TAU + o.t * 10
          put(g, dpr, glow('#d9f2ff'), o.x + Math.cos(ang) * o.s * (0.5 + u * 1.1), o.y + Math.sin(ang) * o.s * (0.5 + u * 1.1) + u * u * 30, 8, 8, 0, (1 - u) * fade)
        }
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
      st.coatTo('wet', 0.25 * fade)
    },
  }
}

