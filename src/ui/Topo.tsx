import { useEffect, useRef, useState } from 'react'
import { contours, seeded, terrain } from '@/core/contours'
import type { Palette } from '@/core/palette'
import './topo.css'

/** how far past the window the map reaches, so it can drift without showing an edge */
const PAD = 48
/** there and back in four minutes; stays inside PAD */
const driftAt = (ms: number) => { const k = -Math.cos((ms / 120_000) * Math.PI); return { x: k * 40, y: 2 + k * 28 } }

function draw(c: HTMLCanvasElement, w: number, h: number, seed: string, a: string, b: string) {
  const W = w + PAD * 2, H = h + PAD * 2
  const k = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5e6 / (W * H)))
  c.width = Math.round(W * k)
  c.height = Math.round(H * k)
  const g = c.getContext('2d')
  if (!g) return
  g.scale(k, k)
  const rand = seeded(seed)
  const fine = new Path2D(), bold = new Path2D()
  contours(terrain(rand), W, H, 9, 0.26, 330, ([x1, y1, x2, y2], index) => {
    const p = index ? bold : fine
    p.moveTo(x1, y1)
    p.lineTo(x2, y2)
  })
  // the lines take the light of the gradient they lie on
  const ink = g.createLinearGradient(0, 0, W, H)
  ink.addColorStop(0, a)
  ink.addColorStop(0.5, '#fff')
  ink.addColorStop(1, b)
  g.strokeStyle = ink
  g.lineCap = 'round'
  g.lineWidth = 1
  g.globalAlpha = 0.62
  g.stroke(fine)
  g.lineWidth = 1.5
  g.globalAlpha = 1
  g.stroke(bold)
  // the map comes and goes across the window, so it reads as light on the ground and not as wallpaper
  g.globalCompositeOperation = 'destination-out'
  g.globalAlpha = 1
  for (let i = 0; i < 3; i++) {
    const x = rand() * W, y = rand() * H, r = Math.max(W, H) * (0.28 + rand() * 0.16)
    const hole = g.createRadialGradient(x, y, 0, x, y, r)
    hole.addColorStop(0, 'rgb(0 0 0 / .8)')
    hole.addColorStop(1, 'rgb(0 0 0 / 0)')
    g.fillStyle = hole
    g.fillRect(0, 0, W, H)
  }
}

/**
 * Faint contour lines on the ambient background (3.12). Drawn once per song and window size on a 2D
 * canvas; after that it only drifts, and only when motion is allowed.
 */
export default function Topo({ seed, palette, album, home, still, off }: { seed: string; palette: Palette; album: boolean; home?: boolean; still: boolean; off?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight })
  useEffect(() => {
    let t = 0
    const on = () => { clearTimeout(t); t = window.setTimeout(() => setSize({ w: innerWidth, h: innerHeight }), 160) }
    addEventListener('resize', on)
    return () => { removeEventListener('resize', on); clearTimeout(t) }
  }, [])
  const { vivid, vivid2 } = palette
  useEffect(() => {
    const c = ref.current
    if (!c) return
    draw(c, size.w, size.h, seed, vivid, vivid2)
    if (!still) c.animate([{ opacity: 0 }, {}], { duration: 900, easing: 'ease-out' })
  }, [size, seed, vivid, vivid2]) // eslint-disable-line react-hooks/exhaustive-deps
  // under a pixel a second, so it moves twice a second: as a CSS animation it kept the whole window
  // redrawing at 60 fps on the start page, about a quarter of a core
  useEffect(() => {
    const c = ref.current
    if (!c || still) return
    const step = () => {
      if (document.hidden) return
      const { x, y } = driftAt(performance.now())
      c.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`
    }
    step()
    const t = window.setInterval(step, 500)
    return () => { clearInterval(t); c.style.transform = '' }
  }, [still])
  return <canvas ref={ref} className="topo" data-album={album || undefined} data-home={home || undefined} data-off={off || undefined} aria-hidden="true" />
}
