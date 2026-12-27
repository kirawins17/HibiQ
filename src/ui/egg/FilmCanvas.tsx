import { useEffect, useRef } from 'react'
import { frameCap } from '@/core/frames'
import { useFrame } from '@/styles/shared'
import { clamp, smooth, type G } from './filmKit'

const FADE = 700
type Draw = (g: G, W: number, H: number, t: number, o: { still: boolean; low: boolean }) => void

/** One canvas over the window that draws a film from the song clock. At each cut the last picture stays for a moment and fades. */
export default function FilmCanvas({ draw, cuts, fonts, reduced, lite, fade = FADE }: { draw: Draw; cuts: number[]; fonts: string[]; reduced: boolean; lite: boolean; fade?: number }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const old = useRef<{ c: HTMLCanvasElement; from: number } | null>(null)
  const last = useRef(NaN)
  const list = fonts.join('|')
  useEffect(() => { for (const f of list.split('|')) void document.fonts.load(f) }, [list])
  useFrame((t) => {
    const c = cv.current
    const g = c?.getContext('2d', { alpha: false })
    if (!c || !g) return
    const low = lite || (frameCap() > 0 && frameCap() < 60) // 60 is the everyday limit, not low power
    const k = Math.min(low ? 1 : 2, devicePixelRatio || 1, (low ? 1600 : 2560) / innerWidth)
    const [W, H] = [Math.round(innerWidth * k), Math.round(innerHeight * k)]
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; old.current = null }
    const cut = cuts.find((x) => last.current < x && t >= x)
    if (cut !== undefined && t - last.current < 500 && fade > 0) {
      const keep = old.current?.c ?? document.createElement('canvas')
      keep.width = W; keep.height = H
      keep.getContext('2d')!.drawImage(c, 0, 0)
      old.current = { c: keep, from: t }
    }
    last.current = t
    draw(g, W, H, t, { still: reduced, low })
    const o = old.current
    if (!o) return
    const a = 1 - smooth((t - o.from) / fade)
    if (a <= 0 || t < o.from) { old.current = null; return }
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalAlpha = clamp(a)
    g.drawImage(o.c, 0, 0)
    g.globalAlpha = 1
  })
  return <canvas ref={cv} className="film-cv" aria-hidden="true" />
}
