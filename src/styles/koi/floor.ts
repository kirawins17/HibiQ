import type { RockLayout } from './rocks'
import { rng } from './util'

/** Pond floor: dark sand, stones and pebbles, drawn once per size. */
export function paintFloor(W: number, H: number, tint: string, rocks: RockLayout) {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const bg = g.createRadialGradient(W * 0.6, H * 0.35, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.8)
  bg.addColorStop(0, '#1d3a3c')
  bg.addColorStop(0.6, '#10262a')
  bg.addColorStop(1, '#071417')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)
  g.globalAlpha = 0.08
  g.fillStyle = tint
  g.fillRect(0, 0, W, H)
  g.globalAlpha = 1
  const r = rng(4242)
  // sand grain
  for (let i = 0; i < (W * H) / 900; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.06)'
    g.fillRect(r() * W, r() * H, 1.5, 1.5)
  }
  // stones, lit from the moon (upper right)
  const stone = (x: number, y: number, s: number) => {
    const gr = g.createRadialGradient(x + s * 0.3, y - s * 0.35, s * 0.1, x, y, s * 1.1)
    const shade = 40 + r() * 40
    gr.addColorStop(0, `rgb(${shade + 50},${shade + 58},${shade + 55})`)
    gr.addColorStop(1, `rgb(${shade * 0.35},${shade * 0.42},${shade * 0.45})`)
    // an irregular pebble: a lumpy outline from a few overlapping waves, squashed and turned
    const rot = r() * 6.28, sq = 0.6 + r() * 0.3, ph = [r() * 6.28, r() * 6.28]
    const outline = (ox: number, oy: number, k: number) => {
      g.beginPath()
      for (let q = 0; q <= 24; q++) {
        const a = (q / 24) * Math.PI * 2
        const rr = s * k * (1 + 0.16 * Math.sin(a * 2 + ph[0]) + 0.09 * Math.sin(a * 3 + ph[1]))
        const px = Math.cos(a) * rr, py = Math.sin(a) * rr * sq
        g.lineTo(ox + px * Math.cos(rot) - py * Math.sin(rot), oy + px * Math.sin(rot) + py * Math.cos(rot))
      }
      g.closePath()
    }
    g.fillStyle = 'rgba(0,0,0,0.35)'
    outline(x - s * 0.15, y + s * 0.2, 1.05)
    g.fill()
    g.fillStyle = gr
    outline(x, y, 1)
    g.fill()
  }
  const k = W / 1600
  // the other banks: a few groups, each a large stone with smaller ones leaning in beside it, and
  // single pebbles between them
  const cluster = (x: number, y: number, s: number) => {
    stone(x, y, s)
    for (let q = 0; q < 2 + Math.floor(r() * 3); q++) {
      const a = r() * 6.28, d = s * (1.0 + r() * 0.9)
      stone(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, s * (0.25 + r() * 0.4))
    }
  }
  const groups: [number, number, number][] = [
    [0.55, 0.01, 40], [0.82, 0.015, 52], [0.99, 0.18, 46], [1.0, 0.47, 34], [0.97, 0.86, 56], [0.62, 1.0, 38], [0.36, 0.995, 48], [0.2, 1.0, 30],
  ]
  for (const [fx, fy, s] of groups) cluster(W * (fx + (r() - 0.5) * 0.04), H * (fy + (r() - 0.5) * 0.03), s * k * (0.85 + r() * 0.3))
  for (let i = 0; i < 26; i++) stone(rocks.edge(0) + r() * (W - rocks.edge(0)), r() * H, (3 + r() * 8) * k)
  // moss: soft green-gold patches hugging the stones
  for (let i = 0; i < 18; i++) {
    const x = r() * W, y = r() * H, rad = (20 + r() * 60) * k
    const mg = g.createRadialGradient(x, y, 0, x, y, rad)
    mg.addColorStop(0, `rgba(${70 + r() * 40},${110 + r() * 40},${50 + r() * 20},0.25)`)
    mg.addColorStop(1, 'rgba(60,100,50,0)')
    g.fillStyle = mg
    g.beginPath()
    g.arc(x, y, rad, 0, Math.PI * 2)
    g.fill()
  }
  // fine moss speckle: hundreds of tiny green flecks clustering round the big stones
  for (let i = 0; i < 250; i++) {
    const x = r() * W, y = r() * H
    const near = r() < 0.65 ? Math.pow(r(), 2) : 1
    const px = x * near + (W * 0.05) * (1 - near), py = y
    g.fillStyle = `rgba(${60 + r() * 50},${100 + r() * 50},${40 + r() * 30},${0.12 + r() * 0.2})`
    g.beginPath()
    g.arc(px, py, (0.8 + r() * 2.2) * k, 0, 6.28)
    g.fill()
  }
  // small round pebbles in loose drifts, each with a dark wet rim and a bright glint
  for (let d = 0; d < 18; d++) {
    const cx = r() * W, cy = r() * H, spread = (30 + r() * 50) * k
    for (let i = 0; i < 9; i++) {
      const a = r() * 6.28, dd = Math.sqrt(r()) * spread
      const x = cx + Math.cos(a) * dd, y = cy + Math.sin(a) * dd * 0.8, s = (2.5 + r() * 5) * k
      g.fillStyle = 'rgba(0,0,0,0.4)'
      g.beginPath()
      g.ellipse(x - s * 0.3, y + s * 0.4, s * 1.05, s * 0.85, 0, 0, 6.28)
      g.fill()
      const pg = g.createRadialGradient(x + s * 0.3, y - s * 0.35, 0, x, y, s)
      const sh = 70 + r() * 70
      pg.addColorStop(0, `rgb(${sh + 70},${sh + 70},${sh + 62})`)
      pg.addColorStop(1, `rgb(${sh * 0.35},${sh * 0.38},${sh * 0.38})`)
      g.fillStyle = pg
      g.beginPath()
      g.ellipse(x, y, s, s * 0.85, 0, 0, 6.28)
      g.fill()
      g.fillStyle = 'rgba(255,255,255,0.35)'
      g.beginPath()
      g.arc(x + s * 0.35, y - s * 0.38, s * 0.16, 0, 6.28)
      g.fill()
    }
  }
  // soft ripples in the sand
  g.lineWidth = 1.2 * k
  for (let i = 0; i < 18; i++) {
    const x = r() * W, y = r() * H, l = (50 + r() * 140) * k
    g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.07)'
    g.beginPath()
    g.moveTo(x, y)
    g.quadraticCurveTo(x + l * 0.5, y + (r() - 0.5) * 18 * k, x + l, y + (r() - 0.5) * 10 * k)
    g.stroke()
  }
  // water plants seen from straight above: rosettes of long leaves radiating all the way round,
  // each leaf shaded from its dark base to a moonlit tip, with a midrib and a soft shadow on the
  // sand, so they read as 3D clumps rising toward you (no side-on grass)
  const MOON = -0.6 // light comes from the upper right
  const leaf = (len: number, wid: number) => {
    g.beginPath()
    g.moveTo(0, 0)
    g.bezierCurveTo(len * 0.25, -wid, len * 0.75, -wid * 0.8, len, 0)
    g.bezierCurveTo(len * 0.75, wid * 0.8, len * 0.25, wid, 0, 0)
  }
  const shadeHex = (hex: string, f: number) => {
    const n = parseInt(hex.slice(1), 16)
    const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)))
    return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`
  }
  const rosette = (x: number, y: number, size: number, hue: string) => {
    // shadow first: the whole clump, offset away from the moon and blurred
    const sx = x - size * 0.16, sy = y + size * 0.2
    const sh = g.createRadialGradient(sx, sy, size * 0.2, sx, sy, size * 0.95)
    sh.addColorStop(0, 'rgba(0,0,0,0.4)')
    sh.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = sh
    g.beginPath()
    g.arc(sx, sy, size * 0.95, 0, Math.PI * 2)
    g.fill()
    // outer ring (lowest, darkest) then inner rings (higher, lighter, shorter): depth from above
    const rings = [
      { n: 9 + Math.floor(r() * 4), len: 1, wid: 0.2, lift: 0.72 },
      { n: 7 + Math.floor(r() * 3), len: 0.72, wid: 0.18, lift: 0.95 },
      { n: 5, len: 0.42, wid: 0.15, lift: 1.18 },
    ]
    rings.forEach((ring, ri) => {
      const off = r() * Math.PI * 2
      for (let q = 0; q < ring.n; q++) {
        const ang = off + (q / ring.n) * Math.PI * 2 + (r() - 0.5) * 0.35
        const len = size * ring.len * (0.8 + r() * 0.35)
        const lit = 0.75 + 0.35 * Math.cos(ang - MOON) // the side facing the moon is brighter
        g.save()
        g.translate(x, y)
        g.rotate(ang)
        const gr = g.createLinearGradient(0, 0, len, 0)
        gr.addColorStop(0, shadeHex(hue, 0.35 * ring.lift))
        gr.addColorStop(0.55, shadeHex(hue, 0.8 * ring.lift * lit))
        gr.addColorStop(1, shadeHex(hue, 1.05 * ring.lift * lit))
        g.fillStyle = gr
        g.globalAlpha = 0.92
        leaf(len, size * ring.wid)
        g.fill()
        // a thin dark edge and a pale midrib give each leaf form
        g.strokeStyle = 'rgba(0,0,0,0.28)'
        g.lineWidth = 0.8 * k
        g.stroke()
        g.strokeStyle = `rgba(255,240,225,${0.12 + 0.12 * ri})`
        g.lineWidth = 1 * k
        g.beginPath()
        g.moveTo(len * 0.08, 0)
        g.quadraticCurveTo(len * 0.5, -size * 0.01, len * 0.92, 0)
        g.stroke()
        g.restore()
      }
    })
    // the crown where the leaves meet
    const cg = g.createRadialGradient(x, y, 0, x, y, size * 0.12)
    cg.addColorStop(0, shadeHex(hue, 0.3))
    cg.addColorStop(1, 'rgba(0,0,0,0)')
    g.globalAlpha = 1
    g.fillStyle = cg
    g.beginPath()
    g.arc(x, y, size * 0.12, 0, Math.PI * 2)
    g.fill()
  }
  // a low carpet of tiny round leaves, like pennywort seen from above
  const carpet = (x: number, y: number, size: number) => {
    for (let q = 0; q < 26; q++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * size
      const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.85, pr = (3 + r() * 4) * k
      g.fillStyle = 'rgba(0,0,0,0.3)'
      g.beginPath()
      g.arc(px - pr * 0.3, py + pr * 0.4, pr, 0, Math.PI * 2)
      g.fill()
      const lg = g.createRadialGradient(px + pr * 0.3, py - pr * 0.3, 0, px, py, pr)
      lg.addColorStop(0, '#9fd38a')
      lg.addColorStop(1, '#3f7a45')
      g.fillStyle = lg
      g.beginPath()
      g.arc(px, py, pr, 0, Math.PI * 2)
      g.fill()
    }
  }
  const hues = ['#e8836b', '#f0a08a', '#d96a7a', '#f2b48c', '#c95f5f']
  // at the foot of every stone that meets the water: shingle, a cushion of pennywort, and a plant or two
  for (const m of rocks.masses) {
    if (m.sub <= 0 && m.tone < 0.4) continue
    const dx = Math.cos(m.dir), dy = Math.sin(m.dir)
    const at = (d: number, s: number): [number, number] => [m.x + (dx * d - dy * s) * m.rad, m.y + (dy * d + dx * s) * m.rad]
    for (let q = 0; q < 6; q++) stone(...at(0.8 + r() * 0.5, (r() - 0.5) * 1.8), (3 + r() * 9) * k)
    if (m.sub > 0.3) carpet(...at(0.95 + r() * 0.3, (r() - 0.5) * 1.3), (16 + r() * 18) * k)
    if (r() < 0.5) rosette(...at(1.1 + r() * 0.35, (r() - 0.5) * 1.6), (28 + r() * 34) * k, r() < 0.45 ? '#6aa86c' : hues[Math.floor(r() * hues.length)])
  }
  for (let i = 0; i < 12; i++) {
    const edge = r() < 0.7
    const x = edge ? (r() < 0.5 ? r() * W * 0.22 : W - r() * W * 0.22) : r() * W
    const y = edge ? r() * H : r() < 0.5 ? r() * H * 0.2 : H - r() * H * 0.2
    if (r() < 0.3) carpet(x, y, (30 + r() * 40) * k)
    else rosette(x, y, (34 + r() * 46) * k, r() < 0.35 ? '#6aa86c' : hues[Math.floor(r() * hues.length)])
  }
  // fallen leaves resting on the bottom: maple-ish orange, brown and gold
  for (let i = 0; i < 34; i++) {
    const x = r() * W, y = r() * H, s = (7 + r() * 9) * k, rot = r() * 6.28
    g.save()
    g.translate(x, y)
    g.rotate(rot)
    g.globalAlpha = 0.6
    g.fillStyle = ['#b5562a', '#8a4a22', '#c98a2e', '#7a3b1f'][Math.floor(r() * 4)]
    g.beginPath()
    for (let q = 0; q <= 10; q++) {
      const a = (q / 10) * Math.PI * 2
      const rr = s * (q % 2 ? 0.55 : 1)
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.85)
    }
    g.closePath()
    g.fill()
    g.strokeStyle = 'rgba(0,0,0,0.25)'
    g.lineWidth = 0.8
    g.beginPath()
    g.moveTo(-s, 0)
    g.lineTo(s * 1.4, 0)
    g.stroke()
    g.restore()
  }
  return c
}

/** Seamless caustic light tile. */
export function paintCaustics(S: number) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const r = rng(77)
  g.strokeStyle = 'rgba(200,255,240,0.55)'
  g.lineCap = 'round'
  for (let i = 0; i < 90; i++) {
    const x = r() * S, y = r() * S, a = r() * 6.28, l = 20 + r() * 50
    g.lineWidth = 0.6 + r() * 1.6
    for (const ox of [-S, 0, S])
      for (const oy of [-S, 0, S]) {
        g.beginPath()
        g.moveTo(x + ox, y + oy)
        g.quadraticCurveTo(x + ox + Math.cos(a + 1) * l, y + oy + Math.sin(a + 1) * l, x + ox + Math.cos(a) * l * 1.6, y + oy + Math.sin(a) * l * 1.6)
        g.stroke()
      }
  }
  return c
}
