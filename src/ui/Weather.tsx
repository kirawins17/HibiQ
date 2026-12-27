import { useEffect, useRef } from 'react'
import { levels } from '@/core/audio'
import { lowPower } from '@/core/screen'

interface Flake {
  x: number
  y: number
  r: number
  v: number
  d: number
  kind: 0 | 1 | 2 // 0 star, 1 snow, 2 dust
}

/**
 * Atmosphere drawn in FRONT of the content (used over the album view): twinkling stars, falling
 * snow and drifting dust, at the strengths set in Atmosphere. The background shader draws the
 * same weather behind the lyrics; this puts it on top of the cover.
 */
export default function Weather({ snow, dust, stars = 0.6, reduced }: { snow: number; dust: number; stars?: number; reduced: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const cfg = useRef({ snow, dust, stars, reduced })
  cfg.current = { snow, dust, stars, reduced }

  useEffect(() => {
    const c = canvas.current!
    const g = c.getContext('2d')!
    let W = 0, H = 0, dpr = 1
    const flakes: Flake[] = []
    const fit = () => {
      dpr = Math.min(1.5, devicePixelRatio)
      W = c.width = Math.round(innerWidth * dpr)
      H = c.height = Math.round(innerHeight * dpr)
      flakes.length = 0
      const n = lowPower() ? 0.5 : 1
      for (let i = 0; i < 120 * n; i++) flakes.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() ** 3 * 2.2 + 0.5, v: 0, d: Math.random() * 6.28, kind: 0 })
      for (let i = 0; i < 220 * n; i++) flakes.push({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.6, v: 0.4 + Math.random() * 0.9, d: Math.random() * 6.28, kind: 1 })
      for (let i = 0; i < 90 * n; i++) flakes.push({ x: Math.random() * W, y: Math.random() * H, r: 0.6 + Math.random() * 1.4, v: 0.1 + Math.random() * 0.2, d: Math.random() * 6.28, kind: 2 })
    }
    fit()
    addEventListener('resize', fit)
    let raf = 0
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const { snow: sn, dust: du, stars: st, reduced: rm } = cfg.current
      g.clearRect(0, 0, W, H)
      const t = performance.now() / 1000
      for (const f of flakes) {
        const amt = f.kind === 0 ? st : f.kind === 1 ? sn : du
        if (amt <= 0.01) continue
        if (f.kind === 1 && Math.random() > amt * 1.2) continue // fewer flakes at low snow
        if (!rm) {
          if (f.kind === 1) {
            f.y += f.v * dpr * (1 + levels.energy)
            f.x += Math.sin(t * 0.8 + f.d) * 0.4 * dpr
          } else if (f.kind === 2) {
            f.y -= f.v * dpr
            f.x += Math.sin(t * 0.4 + f.d) * 0.3 * dpr
          }
          if (f.y > H + 5) f.y = -5
          if (f.y < -5) f.y = H + 5
        }
        if (f.kind === 0) {
          const tw = rm ? 0.6 : 0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + f.r * 0.4) + f.d))
          g.globalAlpha = tw * amt * (0.6 + levels.beat * 0.4)
          g.fillStyle = '#fff'
          g.fillRect(f.x - f.r / 2, f.y - f.r / 2, f.r * dpr, f.r * dpr)
          if (f.r > 1.8) {
            g.globalAlpha *= 0.5
            g.fillRect(f.x - f.r * 2, f.y - 0.5, f.r * 4, 1)
            g.fillRect(f.x - 0.5, f.y - f.r * 2, 1, f.r * 4)
          }
        } else {
          g.globalAlpha = (f.kind === 1 ? 0.75 : 0.35) * Math.min(1, amt * 1.5)
          g.fillStyle = f.kind === 1 ? '#fff' : '#ffe4b8'
          g.beginPath()
          g.arc(f.x, f.y, f.r * dpr * (f.kind === 1 ? 1 : 0.8), 0, Math.PI * 2)
          g.fill()
        }
      }
      g.globalAlpha = 1
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', fit)
    }
  }, [])

  return <canvas ref={canvas} className="weather" aria-hidden="true" />
}
