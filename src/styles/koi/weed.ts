// Long ribbons of eelgrass on the pond floor, seen from above (from 3.1): each clump is a few tapered
// blades streaming with the current. Some grow from the foot of the stones and lean out into open water.
// Every blade is rebuilt in place each repaint, then the lot is three fills (one per colour) and one stroke.
import type { RockLayout } from './rocks'

const WEED = ['rgba(46,104,66,0.85)', 'rgba(64,124,72,0.8)', 'rgba(34,82,56,0.9)']

interface Weed { x: number; y: number; n: number; len: number; ph: number; pts: Float64Array }

export function createWeeds() {
  let weeds: Weed[] = []
  return {
    get count() { return weeds.length },
    build(W: number, H: number, rocks: RockLayout, r: () => number) {
      const k = W / 1600
      const clump = (x: number, y: number, ph: number, len: number): Weed => {
        const n = 4 + Math.floor(r() * 5)
        return { x, y, n, len: len * k, ph, pts: new Float64Array(n * 28) }
      }
      weeds = []
      // at the stones' feet, streaming away from them
      for (const m of rocks.masses) {
        if (m.sub <= 0) continue
        for (let q = 0; q < 2; q++) {
          const s = (r() - 0.5) * 1.4, d = 0.75 + r() * 0.3
          const x = m.x + (Math.cos(m.dir) * d - Math.sin(m.dir) * s) * m.rad, y = m.y + (Math.sin(m.dir) * d + Math.cos(m.dir) * s) * m.rad
          weeds.push(clump(x, y, m.dir + (r() - 0.5) * 0.8, 45 + r() * 60))
        }
      }
      // and scattered over the floor, most near the banks
      while (weeds.length < 18) {
        const e = r() < 0.6
        const y = r() * H
        const x = e ? (r() < 0.5 ? rocks.edge(y) + r() * W * 0.12 : W - r() * W * 0.15) : r() * W
        weeds.push(clump(x, y, r() * 6.28, 40 + r() * 70))
      }
    },
    /** draw the first n clumps into b at time t */
    draw(b: CanvasRenderingContext2D, t: number, n: number, dpr: number) {
      n = Math.min(n, weeds.length)
      for (let wi = 0; wi < n; wi++) {
        const w = weeds[wi]
        for (let i = 0; i < w.n; i++) {
          const len = w.len * (1.4 + ((i * 37) % 10) / 10)
          let px = w.x + (i - w.n / 2) * 3 * dpr, py = w.y, ang = w.ph + (i - w.n / 2) * 0.07
          let o = i * 28
          for (let s = 0; s <= 6; s++) {
            const half = (2.6 - s * 0.4) * dpr
            const nx = -Math.sin(ang), ny = Math.cos(ang)
            w.pts[o++] = px + nx * half
            w.pts[o++] = py + ny * half
            w.pts[o++] = px - nx * half
            w.pts[o++] = py - ny * half
            ang += Math.sin(t * 0.9 + w.ph + i * 0.7 + s * 0.8) * 0.14
            px += (Math.cos(ang) * len) / 6
            py += (Math.sin(ang) * len) / 6
          }
        }
      }
      for (let ci = 0; ci < 3; ci++) {
        b.fillStyle = WEED[ci]
        b.beginPath()
        for (let wi = 0; wi < n; wi++) {
          const w = weeds[wi], p = w.pts
          for (let i = ci; i < w.n; i += 3) {
            const o = i * 28
            b.moveTo(p[o], p[o + 1])
            for (let s = 1; s <= 6; s++) b.lineTo(p[o + s * 4], p[o + s * 4 + 1])
            for (let s = 6; s >= 0; s--) b.lineTo(p[o + s * 4 + 2], p[o + s * 4 + 3])
            b.closePath()
          }
        }
        b.fill()
      }
      b.strokeStyle = 'rgba(170,220,170,0.16)'
      b.lineWidth = 0.8 * dpr
      b.beginPath()
      for (let wi = 0; wi < n; wi++) {
        const w = weeds[wi], p = w.pts
        for (let i = 0; i < w.n; i++) {
          const o = i * 28
          b.moveTo(p[o], p[o + 1])
          for (let s = 1; s <= 6; s++) b.lineTo(p[o + s * 4], p[o + s * 4 + 1])
        }
      }
      b.stroke()
    },
  }
}
