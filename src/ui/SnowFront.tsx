import { useEffect, useRef } from 'react'

/**
 * Foreground snow: a few large six-armed crystals drifting down in front of everything (the fine
 * snow stays in the background). Closer flakes are bigger, faster and a little soft; now and then
 * one lands on the "glass", sits for a moment and melts into a bead. Scales with the Snow setting.
 */
function crystal(size: number, seed: number) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const r = (() => {
    let s = seed
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
  })()
  g.translate(size / 2, size / 2)
  g.strokeStyle = 'rgba(255,255,255,0.95)'
  g.lineCap = 'round'
  g.shadowColor = 'rgba(200,225,255,0.9)'
  g.shadowBlur = size * 0.04
  const R = size * 0.44
  // one arm with its branches, mirrored, repeated six times
  const branches = Array.from({ length: 3 }, (_, k) => ({ at: 0.3 + k * 0.2 + (r() - 0.5) * 0.06, len: 0.18 + r() * 0.16 - k * 0.04 }))
  for (let a = 0; a < 6; a++) {
    g.save()
    g.rotate((a * Math.PI) / 3)
    g.lineWidth = size * 0.028
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(0, -R)
    g.stroke()
    g.lineWidth = size * 0.018
    for (const b of branches)
      for (const sd of [1, -1]) {
        g.beginPath()
        g.moveTo(0, -R * b.at)
        g.lineTo(sd * R * b.len * 0.8, -R * (b.at + b.len * 0.65))
        g.stroke()
      }
    g.restore()
  }
  // a little hexagonal plate at the centre
  g.fillStyle = 'rgba(255,255,255,0.85)'
  g.beginPath()
  for (let k = 0; k < 6; k++) g.lineTo(Math.cos((k * Math.PI) / 3) * size * 0.06, Math.sin((k * Math.PI) / 3) * size * 0.06)
  g.fill()
  return c
}

interface Flake { x: number; y: number; z: number; rot: number; spin: number; sway: number; sprite: number; land: number; stuck: number; melt: number }

export default function SnowFront({ amount, reduced }: { amount: number; reduced: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const amt = useRef(amount)
  amt.current = amount
  useEffect(() => {
    if (reduced) return
    const c = cv.current!
    const g = c.getContext('2d')!
    const sprites = [0, 1, 2, 3, 4].map((i) => crystal(128, 101 + i * 977))
    let W = 0, H = 0
    const fit = () => {
      W = c.width = innerWidth
      H = c.height = innerHeight
    }
    fit()
    addEventListener('resize', fit)
    const make = (top: boolean): Flake => {
      const z = Math.random()
      return { x: Math.random() * W, y: top ? -40 - Math.random() * H * 0.3 : Math.random() * H, z, rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.6, sway: Math.random() * 6.28, sprite: Math.floor(Math.random() * sprites.length), land: Math.random() < 0.22 ? H * (0.15 + Math.random() * 0.75) : Infinity, stuck: 0, melt: 0 }
    }
    let flakes: Flake[] = []
    let raf = 0
    let last = performance.now()
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const want = Math.round(amt.current * 16)
      while (flakes.length < want) flakes.push(make(flakes.length > 0))
      if (flakes.length > want) flakes.length = want
      g.clearRect(0, 0, W, H)
      if (!want) return
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i]
        const size = 14 + f.z * 46
        if (f.stuck > 0) {
          // landed on the glass: hold, then melt into a bead and slide off
          f.stuck -= dt
          if (f.stuck <= 0) f.melt = 1
        } else if (f.melt > 0) {
          f.melt -= dt * 0.6
          f.y += dt * 18
          if (f.melt <= 0) flakes[i] = make(true)
        } else {
          f.y += dt * (22 + f.z * 60)
          f.sway += dt * (0.6 + f.z * 0.6)
          f.x += Math.sin(f.sway) * dt * (10 + f.z * 18)
          f.rot += f.spin * dt
          if (f.y >= f.land) f.stuck = 1.6 + Math.random() * 2.2
          if (f.y > H + 60) flakes[i] = make(true)
        }
        const s = f.melt > 0 ? size * (0.35 + f.melt * 0.65) : size
        g.save()
        g.globalAlpha = f.melt > 0 ? f.melt * 0.8 : 0.55 + f.z * 0.4
        g.filter = f.z > 0.8 ? 'blur(1.5px)' : 'none'
        g.translate(f.x, f.y)
        g.rotate(f.rot)
        if (f.melt > 0 && f.melt < 0.6) {
          // a bead of water where the crystal was
          g.fillStyle = 'rgba(220,235,255,0.5)'
          g.beginPath()
          g.ellipse(0, 0, s * 0.18, s * 0.24, 0, 0, Math.PI * 2)
          g.fill()
        } else g.drawImage(sprites[f.sprite], -s / 2, -s / 2, s, s)
        g.restore()
      }
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', fit)
    }
  }, [reduced])
  if (reduced) return null
  return <canvas ref={cv} className="snow-front" aria-hidden="true" />
}
