import { useEffect, useRef } from 'react'
import { parseHex } from '@/core/palette'

/**
 * Aurora's cursor ribbon: a chain of springs, each ribbon drawn as ONE tapered filled shape with a
 * gradient fade. (Drawing it as many overlapping round-capped segments, each with its own alpha,
 * stacks into bright beads with dark gaps between them.) Never captures input; off when reduced.
 */
export default function AuroraTrail({ colors, width = 13, points = 28, reduced = false }: { colors: string[]; width?: number; points?: number; reduced?: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (reduced) return
    const c = cv.current!
    const ctx = c.getContext('2d')!
    const dpr = Math.min(2, devicePixelRatio || 1)
    const rgb = colors.map((h) => parseHex(h).join(','))
    const fit = () => {
      c.width = innerWidth * dpr
      c.height = innerHeight * dpr
    }
    fit()
    addEventListener('resize', fit)
    const target = { x: innerWidth / 2, y: innerHeight / 2 }
    let seen = false
    let lastMove = 0
    const ribbons = colors.map((_, k) => ({
      spring: 0.42 - k * 0.07,
      friction: 0.5 + k * 0.04,
      pts: Array.from({ length: points }, () => ({ x: target.x, y: target.y, vx: 0, vy: 0 })),
    }))
    const move = (e: PointerEvent) => {
      target.x = e.clientX
      target.y = e.clientY
      if (!seen) for (const rb of ribbons) for (const p of rb.pts) Object.assign(p, { x: target.x, y: target.y })
      seen = true
      lastMove = performance.now()
    }
    addEventListener('pointermove', move)
    let raf = 0
    let alpha = 0
    const frame = () => {
      raf = requestAnimationFrame(frame)
      alpha += ((seen && performance.now() - lastMove < 1600 ? 1 : 0) - alpha) * 0.06
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, c.width, c.height)
      if (alpha < 0.01) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ribbons.forEach((rb, k) => {
        const pts = rb.pts
        let lead = target
        for (const p of pts) {
          p.vx = (p.vx + (lead.x - p.x) * rb.spring) * rb.friction
          p.vy = (p.vy + (lead.y - p.y) * rb.spring) * rb.friction
          p.x += p.vx
          p.y += p.vy
          lead = p
        }
        // offset every point along its normal by a tapering half-width: one closed outline
        const half = (width * (1 - k * 0.2)) / 2
        const L: number[][] = []
        const R: number[][] = []
        for (let i = 0; i < pts.length; i++) {
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
          let nx = -(b.y - a.y), ny = b.x - a.x
          const n = Math.hypot(nx, ny) || 1
          const f = 1 - i / (pts.length - 1)
          const w = Math.max(0.5, half * f * f * Math.min(1, 0.3 + (1 - f) * 9))
          nx = (nx / n) * w
          ny = (ny / n) * w
          L.push([pts[i].x + nx, pts[i].y + ny])
          R.push([pts[i].x - nx, pts[i].y - ny])
        }
        const tail = pts[pts.length - 1]
        const g = ctx.createLinearGradient(pts[0].x, pts[0].y, tail.x, tail.y)
        const peak = alpha * (0.3 - k * 0.06)
        g.addColorStop(0, `rgba(${rgb[k]},${peak})`)
        g.addColorStop(1, `rgba(${rgb[k]},0)`)
        ctx.globalCompositeOperation = 'lighter'
        ctx.fillStyle = g
        ctx.shadowColor = `rgba(${rgb[k]},${alpha * 0.8})`
        ctx.shadowBlur = 12
        ctx.beginPath()
        ctx.moveTo(L[0][0], L[0][1])
        for (let i = 1; i < L.length; i++) ctx.lineTo(L[i][0], L[i][1])
        for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1])
        ctx.closePath()
        ctx.fill()
      })
      ctx.shadowBlur = 0
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', fit)
      removeEventListener('pointermove', move)
    }
  }, [reduced, width, points, colors])
  if (reduced) return null
  return <canvas ref={cv} className="cursor-trail" aria-hidden="true" />
}
