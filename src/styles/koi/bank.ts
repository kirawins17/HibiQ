// Bank plants seen from above (from 3.1): tufts of grass, ferny blades and a few cattail reeds overhanging
// the top bank, the upper right bank and the bottom-right corner, leaning out over the water.
import { rng } from './util'

/**
 * Tufts of grass growing at the water's edge, seen from above: clumps of long thin blades radiating
 * from a dark base, along parts of the top and right banks and the bottom-right corner.
 */
export function paintGrass(g: CanvasRenderingContext2D, W: number, H: number) {
  const r = rng(321)
  const k = W / 1600
  const spots: [number, number, boolean][] = []
  for (let i = 0; i < 11; i++) spots.push([W * (0.3 + r() * 0.7), -6 + r() * 26 * k, r() < 0.3]) // top bank
  for (let i = 0; i < 8; i++) spots.push([W + 6 - r() * 30 * k, H * (0.06 + r() * 0.4), r() < 0.3]) // right bank, upper
  for (let i = 0; i < 8; i++) spots.push([W - r() * W * 0.18, H + 6 - r() * 30 * k, r() < 0.3]) // bottom-right corner
  // one tapered, curved blade: a filled sliver with a lighter edge on the moon side
  const blade = (x: number, y: number, a: number, len: number, wid: number, bend: number, c0: string, c1: string) => {
    const ex = x + Math.cos(a + bend) * len, ey = y + Math.sin(a + bend) * len
    const mx = x + Math.cos(a) * len * 0.55, my = y + Math.sin(a) * len * 0.55
    const nx = -Math.sin(a) * wid, ny = Math.cos(a) * wid
    const gr = g.createLinearGradient(x, y, ex, ey)
    gr.addColorStop(0, c0)
    gr.addColorStop(1, c1)
    g.fillStyle = gr
    g.beginPath()
    g.moveTo(x + nx, y + ny)
    g.quadraticCurveTo(mx + nx * 0.8, my + ny * 0.8, ex, ey)
    g.quadraticCurveTo(mx - nx * 0.8, my - ny * 0.8, x - nx, y - ny)
    g.fill()
    g.strokeStyle = 'rgba(200,235,170,0.22)'
    g.lineWidth = Math.max(0.5, wid * 0.35)
    g.beginPath()
    g.moveTo(x + nx * 0.4, y + ny * 0.4)
    g.quadraticCurveTo(mx + nx * 0.3, my + ny * 0.3, ex, ey)
    g.stroke()
  }
  const pal: [string, string][] = [['#14301a', '#4f8f45'], ['#1a3a1c', '#6aa84f'], ['#10281a', '#3a7a40'], ['#223c18', '#8ab85a']]
  for (const [x, y, reed] of spots) {
    const base = g.createRadialGradient(x, y, 0, x, y, 34 * k)
    base.addColorStop(0, 'rgba(6,16,8,0.75)')
    base.addColorStop(1, 'rgba(6,16,8,0)')
    g.fillStyle = base
    g.fillRect(x - 34 * k, y - 34 * k, 68 * k, 68 * k)
    const n = 26 + Math.floor(r() * 18)
    // blades lean away from the bank, into the pond
    const lean = Math.atan2(H * 0.5 - y, W * 0.55 - x)
    for (let b = 0; b < n; b++) {
      const a = lean + (r() - 0.5) * 2.6
      const p = pal[Math.floor(r() * pal.length)]
      g.globalAlpha = 0.8 + r() * 0.2
      blade(x, y, a, (30 + r() * 62) * k, (1 + r() * 1.5) * k, (r() - 0.5) * 0.7, p[0], p[1])
    }
    g.globalAlpha = 1
    if (reed) {
      // a few tall reeds, each ending in a dark brown cattail head
      for (let b = 0; b < 4; b++) {
        const a = lean + (r() - 0.5) * 1.3, len = (80 + r() * 60) * k, bend = (r() - 0.5) * 0.3
        blade(x, y, a, len, 1.7 * k, bend, '#1c3a1c', '#6f9a4a')
        const hx = x + Math.cos(a + bend) * len, hy = y + Math.sin(a + bend) * len
        g.save()
        g.translate(hx, hy)
        g.rotate(a + bend)
        g.fillStyle = '#4a2f1e'
        g.beginPath()
        g.ellipse(-6 * k, 0, 9 * k, 3.2 * k, 0, 0, 6.28)
        g.fill()
        g.fillStyle = 'rgba(220,190,150,0.25)'
        g.beginPath()
        g.ellipse(-7 * k, -1.2 * k, 6 * k, 1 * k, 0, 0, 6.28)
        g.fill()
        g.restore()
      }
    }
  }
}
