import { useCalm } from '@/core/calm'
import { useEffect, useRef } from 'react'

/**
 * A soft ribbon of light that trails the cursor. The idea and the spring-chain motion are adapted
 * from the "Ribbons" cursor in React Bits by David Haz (reactbits.dev, MIT + Commons Clause),
 * rewritten here as a small 2D canvas with no WebGL dependency. It fades away when the pointer
 * rests, never captures input, and is off under reduced motion.
 */
export default function CursorTrail({ colors, width = 12, points = 30, reduced = false }: { colors: string[]; width?: number; points?: number; reduced?: boolean }) {
  const lite = useCalm((c) => c.on)
  const off = reduced || lite
  const cv = useRef<HTMLCanvasElement>(null)
  const cols = useRef(colors)
  cols.current = colors
  useEffect(() => {
    if (off) return
    const c = cv.current!
    const ctx = c.getContext('2d')!
    const dpr = Math.min(2, devicePixelRatio || 1)
    const fit = () => {
      c.width = innerWidth * dpr
      c.height = innerHeight * dpr
    }
    fit()
    addEventListener('resize', fit)
    const target = { x: innerWidth / 2, y: innerHeight / 2 }
    let seen = false
    let lastMove = 0
    // each ribbon is a chain of points; the head chases the pointer, every point chases the one ahead
    const ribbons = cols.current.map((_, k) => ({
      spring: 0.42 - k * 0.07,
      friction: 0.5 + k * 0.04,
      pts: Array.from({ length: points }, () => ({ x: target.x, y: target.y, vx: 0, vy: 0 })),
    }))
    const move = (e: PointerEvent) => {
      const r = c.getBoundingClientRect()
      target.x = e.clientX - r.left
      target.y = e.clientY - r.top
      if (!seen) for (const rb of ribbons) for (const p of rb.pts) Object.assign(p, { x: target.x, y: target.y })
      seen = true
      lastMove = performance.now()
    }
    addEventListener('pointermove', move)
    let raf = 0
    let alpha = 0
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const rest = performance.now() - lastMove
      alpha += ((seen && rest < 1600 ? 1 : 0) - alpha) * 0.06
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, c.width, c.height)
      if (alpha < 0.01) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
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
        const col = cols.current[k % cols.current.length]
        // taper from head to tail, drawn as short smoothed segments
        for (let i = 1; i < pts.length - 1; i++) {
          const f = 1 - i / pts.length
          ctx.strokeStyle = col
          ctx.globalAlpha = alpha * f * f * (0.34 - k * 0.08)
          ctx.lineWidth = Math.max(1, width * f * (1 - k * 0.2))
          ctx.shadowColor = col
          ctx.shadowBlur = 14 * f
          ctx.beginPath()
          const a = pts[i - 1], b = pts[i], n = pts[i + 1]
          ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2)
          ctx.quadraticCurveTo(b.x, b.y, (b.x + n.x) / 2, (b.y + n.y) / 2)
          ctx.stroke()
        }
      })
      ctx.globalAlpha = 1
      ctx.shadowBlur = 0
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', fit)
      removeEventListener('pointermove', move)
    }
  }, [off, width, points])
  if (off) return null
  return <canvas ref={cv} className="cursor-trail" aria-hidden="true" />
}

/**
 * Eased pointer pan for a photo scene: writes --px / --py (-1..1) on the element every frame.
 * One transform moves the whole picture, so layers can never separate and show a seam.
 */
export function usePointerPan(el: React.RefObject<HTMLElement | null>, reduced: boolean) {
  useEffect(() => {
    if (reduced) return
    const tgt = { x: 0, y: 0 }
    const cur = { x: 0, y: 0 }
    const move = (e: PointerEvent) => {
      tgt.x = (e.clientX / innerWidth) * 2 - 1
      tgt.y = (e.clientY / innerHeight) * 2 - 1
    }
    addEventListener('pointermove', move)
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      cur.x += (tgt.x - cur.x) * 0.045
      cur.y += (tgt.y - cur.y) * 0.045
      el.current?.style.setProperty('--px', cur.x.toFixed(4))
      el.current?.style.setProperty('--py', cur.y.toFixed(4))
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('pointermove', move)
    }
  }, [el, reduced])
}
