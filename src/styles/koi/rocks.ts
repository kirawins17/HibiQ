// The pond's rocks, painted once into cached canvases: rounded river stones in real rock texture
// (ambientCG Rock030, CC0), shaded as masses lit by the moon (upper right), moss in the hollows. They sit in
// natural clusters (two on the left bank, a small one in the far corner) where stones overlap and step
// down into the water: the front stones are partly submerged, so their lower part is painted on the floor
// (and refracted by the water) while only the crown breaks the surface.
import { clamp, rng } from './util'

const LIGHT = Math.atan2(-0.8, 0.55) // direction the moon light comes from
const LX = Math.cos(LIGHT), LY = Math.sin(LIGHT)

export interface Mass {
  x: number
  y: number
  rad: number
  sq: number
  tilt: number
  tone: number
  warm: number
  /** 0 dry .. ~0.7: how much of the stone is under the surface, on the side facing the pond */
  sub: number
  /** the direction from the stone toward open water */
  dir: number
  /** part of the left bank (else a corner stone the fish swim round) */
  bank: boolean
}

export interface RockLayout {
  masses: Mass[]
  /** how far the left bank reaches into the pond at height y */
  edge: (y: number) => number
  /** is (x, y) dry stone (not water)? */
  solid: (x: number, y: number) => boolean
  /** stones the fish steer round: [x, y, radius above water] */
  isles: Float64Array
}

// [anchor (0 left bank, 1 bottom-right corner), x in K from the anchor, y as a fraction of H, radius in K, tier (0 back .. 2 front), submerged]
const PLAN: [number, number, number, number, number, number][] = [
  // upper bank: a big back stone, a lower slab leaning on it, and two stepping into the water
  [0, -60, 0.06, 280, 0, 0], [0, 190, 0.0, 140, 1, 0.12], [0, 120, 0.24, 150, 1, 0.28], [0, 240, 0.3, 82, 2, 0.48], [0, 300, 0.2, 44, 2, 0.6],
  // lower bank: a headland of overlapping masses, the front ones half drowned
  [0, -50, 0.72, 300, 0, 0], [0, 150, 0.56, 140, 1, 0.18], [0, 80, 0.95, 180, 1, 0.12], [0, 250, 0.74, 165, 2, 0.4], [0, 370, 0.66, 70, 2, 0.58], [0, 345, 0.86, 52, 2, 0.62], [0, 430, 0.75, 26, 2, 0.7],
  // far corner: a low pair and a pebble, mostly under water
  [1, 10, 0.98, 190, 0, 0.12], [1, -205, 0.97, 92, 1, 0.45], [1, -60, 0.78, 58, 2, 0.55], [1, -300, 0.9, 30, 2, 0.65],
]

export function layoutRocks(W: number, H: number): RockLayout {
  const r = rng(4711)
  const K = Math.min(W / 1600, H / 900)
  const masses: Mass[] = PLAN.map(([anchor, fx, fy, rad, tier, sub]) => {
    const x = anchor === 0 ? fx * K : W + fx * K, y = H * fy
    // open water lies toward the middle of the pond
    const dir = Math.atan2(H * 0.5 - y, W * 0.55 - x) + (r() - 0.5) * 0.5
    return {
      x, y, rad: rad * K, sq: 0.7 + r() * 0.25, tilt: (r() - 0.5) * 1.0, tone: [0.32, 0.48, 0.68][tier] + (r() - 0.5) * 0.12,
      warm: r(), sub, dir, bank: anchor === 0,
    }
  })
  masses.sort((a, b) => a.tone - b.tone)
  // the left bank's reach, row by row: how far its dry stone comes out at each height
  const reach = new Float32Array(H + 1)
  for (const m of masses) {
    if (!m.bank) continue
    const rx = m.rad * (1 - m.sub * 0.9), ry = m.rad * m.sq * 1.05
    for (let y = Math.max(0, Math.floor(m.y - ry)); y <= Math.min(H, Math.ceil(m.y + ry)); y++) {
      const v = (y - m.y) / ry
      reach[y] = Math.max(reach[y], m.x + rx * Math.sqrt(Math.max(0, 1 - v * v)))
    }
  }
  const edge = (y: number) => reach[clamp(Math.round(y), 0, H)]
  const corner = masses.filter((m) => !m.bank)
  const isles = new Float64Array(corner.length * 3)
  corner.forEach((m, i) => isles.set([m.x, m.y, m.rad * (1 - m.sub * 0.75)], i * 3))
  const solid = (x: number, y: number) => {
    if (x < edge(y)) return true
    for (let i = 0; i < isles.length; i += 3) if (Math.hypot(x - isles[i], y - isles[i + 1]) < isles[i + 2] * 0.85) return true
    return false
  }
  return { masses, edge, solid, isles }
}

/** stone colour at brightness v (0..1.5): cool grey-teal in the shade, warmer sandstone in the light */
const tone = (v: number, warm: number, a = 1) => {
  const b = clamp(v, 0, 1.5)
  return `rgba(${Math.round(30 + b * 118 + warm * 30)},${Math.round(42 + b * 116 + warm * 12)},${Math.round(52 + b * 106 - warm * 22)},${a})`
}

/**
 * Paint every stone. `above` holds what breaks the surface (drawn over the water), `under` the full
 * stones that are partly submerged (for the floor, where the water refracts and tints them).
 */
export function paintRocks(W: number, H: number, layout: RockLayout, img: HTMLImageElement | null) {
  const above = document.createElement('canvas')
  above.width = W
  above.height = H
  const g = above.getContext('2d')!
  const under = document.createElement('canvas')
  under.width = W
  under.height = H
  const ug = under.getContext('2d')!
  const r = rng(4711)
  const k = W / 1600
  const tmp = document.createElement('canvas')
  const pat = img ? g.createPattern(img, 'repeat') : null

  const mass = (g: CanvasRenderingContext2D, m: Mass) => {
    // a rounded river stone: a smooth lumpy outline from a few low waves on the radius, squashed and turned
    const n = 26
    const ca = Math.cos(m.tilt), sa = Math.sin(m.tilt)
    const ph = [r() * 6.28, r() * 6.28, r() * 6.28]
    const pts: [number, number][] = []
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const rr = m.rad * 0.92 * (1 + 0.14 * Math.sin(a * 2 + ph[0]) + 0.08 * Math.sin(a * 3 + ph[1]) + 0.04 * Math.sin(a * 5 + ph[2]))
      const px = Math.cos(a) * rr * 1.1, py = Math.sin(a) * rr * m.sq
      pts.push([m.x + px * ca - py * sa, m.y + px * sa + py * ca])
    }
    const outline = () => {
      g.beginPath()
      for (let i = 0; i < n; i++) {
        const [x, y] = pts[i], [nx, ny] = pts[(i + 1) % n]
        if (i === 0) g.moveTo((x + nx) / 2, (y + ny) / 2)
        else g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2)
      }
      const [x0, y0] = pts[0], [x1, y1] = pts[1]
      g.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2)
      g.closePath()
    }
    // soft shadow thrown onto what lies below and to the left
    g.save()
    g.filter = `blur(${Math.round(m.rad * 0.12)}px)`
    g.fillStyle = 'rgba(0,6,10,0.5)'
    g.translate(-m.rad * 0.14, m.rad * 0.18)
    outline()
    g.fill()
    g.restore()
    g.save()
    outline()
    g.clip()
    // the stone itself: real rock texture (or a plain tone), then shaded into a rounded mass lit from the moon
    const box = [m.x - m.rad * 1.7, m.y - m.rad * 1.7, m.rad * 3.4, m.rad * 3.4] as const
    if (pat) {
      g.save()
      g.translate(r() * 512, r() * 512)
      g.fillStyle = pat
      g.fillRect(box[0] - 512, box[1] - 512, box[2] + 1024, box[3] + 1024)
      g.restore()
      // pull the texture toward this stone's own tone: back stones cooler and darker, front ones lighter
      g.globalCompositeOperation = 'soft-light'
      g.fillStyle = tone(m.tone * 1.25, m.warm)
      g.fillRect(...box)
      g.globalCompositeOperation = 'source-over'
    } else {
      g.fillStyle = tone(m.tone, m.warm)
      g.fillRect(...box)
    }
    const lx = m.x + LX * m.rad * 0.45, ly = m.y + LY * m.rad * 0.45
    const shade = g.createRadialGradient(lx, ly, m.rad * 0.05, m.x, m.y, m.rad * 1.2)
    shade.addColorStop(0, `rgba(210,225,240,${0.12 + m.tone * 0.18})`)
    shade.addColorStop(0.45, 'rgba(0,0,0,0.04)')
    shade.addColorStop(1, `rgba(0,0,0,${0.75 - m.tone * 0.35})`)
    g.fillStyle = shade
    g.fillRect(...box)
    // moss in the hollows on the shaded side
    for (let i = 0; i < 8; i++) {
      const a = LIGHT + Math.PI + (r() - 0.5) * 2.4, d = m.rad * (0.5 + r() * 0.4)
      const mx = m.x + Math.cos(a) * d, my = m.y + Math.sin(a) * d * m.sq
      const mg = g.createRadialGradient(mx, my, 0, mx, my, m.rad * 0.24)
      mg.addColorStop(0, 'rgba(70,96,52,0.45)')
      mg.addColorStop(1, 'rgba(70,96,52,0)')
      g.fillStyle = mg
      g.fillRect(mx - m.rad * 0.3, my - m.rad * 0.3, m.rad * 0.6, m.rad * 0.6)
    }
    // the foot of the stone is darker and wet: a broad soft band just inside the outline
    g.save()
    g.filter = `blur(${Math.round(m.rad * 0.06 + 2)}px)`
    outline()
    g.strokeStyle = 'rgba(2,14,20,0.4)'
    g.lineWidth = m.rad * 0.16
    g.stroke()
    g.restore()
    // a few cushions of moss where the stone meets the water
    const tufts = Math.round(1 + m.sub * 5)
    for (let i = 0; i < tufts; i++) {
      const a = m.dir + (r() - 0.5) * 2.4, at = 0.4 + r() * 0.3
      const mx = m.x + Math.cos(a) * m.rad * at, my = m.y + Math.sin(a) * m.rad * m.sq * at
      for (let q = 0; q < 8; q++) {
        const aa = r() * 6.28, dd = Math.sqrt(r()) * m.rad * 0.08
        const qx = mx + Math.cos(aa) * dd, qy = my + Math.sin(aa) * dd * 0.85, pr = (1.8 + r() * 2.8) * k
        g.fillStyle = 'rgba(0,0,0,0.3)'
        g.beginPath()
        g.arc(qx - pr * 0.3, qy + pr * 0.4, pr, 0, 6.28)
        g.fill()
        const lg = g.createRadialGradient(qx + pr * 0.3, qy - pr * 0.3, 0, qx, qy, pr)
        lg.addColorStop(0, '#8fc47c')
        lg.addColorStop(1, '#36693d')
        g.fillStyle = lg
        g.beginPath()
        g.arc(qx, qy, pr, 0, 6.28)
        g.fill()
      }
    }
    // moonlit rim on the upper-right edge
    g.filter = `blur(${Math.max(1, Math.round(m.rad * 0.015))}px)`
    g.strokeStyle = 'rgba(220,232,245,0.26)'
    g.lineWidth = m.rad * 0.07
    g.beginPath()
    g.arc(m.x - m.rad * 0.08, m.y + m.rad * 0.08 * m.sq, m.rad * 1.0, -Math.PI * 0.62, -Math.PI * 0.02)
    g.stroke()
    g.restore()
    return outline
  }

  for (const m of layout.masses) {
    if (m.sub <= 0) {
      mass(g, m)
      continue
    }
    // a partly submerged stone: paint it whole on its own and keep that copy for the floor. Seen from
    // above, only its crown breaks the surface: the outline shrunk toward the side away from open water.
    // The waterline is soaked dark on the stone and lapped by a thin, broken sheen on the water.
    const pad = m.rad * 1.9
    const bx = Math.floor(m.x - pad), by = Math.floor(m.y - pad), sz = Math.ceil(pad * 2)
    tmp.width = tmp.height = sz
    const tg = tmp.getContext('2d')!
    tg.translate(-bx, -by)
    const outline = mass(tg, m)
    ug.drawImage(tmp, bx, by)
    const s = 1 - m.sub * 0.75
    const ax = m.x - Math.cos(m.dir) * m.rad * 0.45 * m.sub, ay = m.y - Math.sin(m.dir) * m.rad * 0.45 * m.sub
    const crown = (c: CanvasRenderingContext2D, f: number) => {
      c.save()
      c.translate(ax, ay)
      c.scale(s * f, s * f)
      c.translate(-ax, -ay)
      outline()
      c.restore()
    }
    tg.save()
    tg.globalCompositeOperation = 'destination-in'
    tg.filter = `blur(${Math.max(1, Math.round(2 * k))}px)`
    crown(tg, 1)
    tg.fill()
    tg.globalCompositeOperation = 'source-atop'
    tg.filter = `blur(${Math.round(m.rad * s * 0.06 + 2)}px)`
    tg.strokeStyle = 'rgba(2,16,22,0.6)'
    tg.lineWidth = m.rad * s * 0.22
    crown(tg, 1)
    tg.stroke()
    tg.restore()
    // the sheen: a soft halo and a bright broken line just outside the crown, where the water laps it
    tg.save()
    {
      const dx = Math.cos(m.dir), dy = Math.sin(m.dir), R = m.rad * 2
      const ox = ax - dx * m.rad * 0.15 * s, oy = ay - dy * m.rad * 0.15 * s
      tg.beginPath()
      tg.moveTo(ox - dy * R, oy + dx * R)
      tg.lineTo(ox - dy * R + dx * R, oy + dx * R + dy * R)
      tg.lineTo(ox + dy * R + dx * R, oy - dx * R + dy * R)
      tg.lineTo(ox + dy * R, oy - dx * R)
      tg.clip()
    }
    tg.globalCompositeOperation = 'destination-over'
    tg.filter = `blur(${Math.max(1, Math.round(3 * k))}px)`
    tg.strokeStyle = 'rgba(190,225,235,0.16)'
    tg.lineWidth = 7 * k
    crown(tg, 1.06)
    tg.stroke()
    tg.filter = 'none'
    tg.strokeStyle = 'rgba(215,238,244,0.34)'
    tg.lineWidth = Math.max(1, 1.3 * k)
    tg.setLineDash([m.rad * 0.25, m.rad * 0.08, m.rad * 0.1, m.rad * 0.12])
    crown(tg, 1.035)
    tg.stroke()
    tg.restore()
    g.drawImage(tmp, bx, by)
  }
  return { above, under }
}
