import { useEffect, useMemo, useRef, useState } from 'react'
import { levels } from '@/core/audio'
import { lowPower } from '@/core/screen'

interface Bead {
  x: number
  y: number
  r: number
  squash: number
  delay: number
  life: number
}

/** Seeded random so the drop layout is stable between renders. */
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) & 0x7fffffff) / 2147483647
}

/**
 * Rain on the screen glass: water drops sitting ON the glass, above the lyrics. Each bead takes the
 * cover's colour (a live lens on each cost too much), with a dark rim and a catch-light, so it
 * reads as water on any style. Beads form, sit and evaporate; a few drops run down leaving trails,
 * faster when the music is loud. Intensity 0..1 (the Atmosphere "Rain" slider).
 */
export default function RainGlass({ intensity, reduced }: { intensity: number; reduced: boolean }) {
  const runsRef = useRef<HTMLDivElement>(null)
  // drops arrive a moment after a style switch, so they never weigh on the switch itself
  const [settled, setSettled] = useState(false)
  const raining = intensity > 0.001
  useEffect(() => {
    setSettled(false)
    if (!raining) return
    const t = window.setTimeout(() => setSettled(true), 450)
    return () => clearTimeout(t)
  }, [raining])
  const low = lowPower()
  const beads = useMemo<Bead[]>(() => {
    const r = rng(9173)
    const n = Math.round((low ? 18 : 34) + intensity * (low ? 40 : 96))
    return Array.from({ length: n }, () => ({
      x: r() * 100,
      y: r() * 100,
      r: 4 + r() ** 1.7 * 17,
      squash: 0.82 + r() * 0.3,
      delay: -r() * 14,
      life: 9 + r() * 10,
    }))
  }, [intensity, low])

  // runs: drops that slide down in stop-start bursts, each with a fading trail
  useEffect(() => {
    const host = runsRef.current
    if (reduced || !host || intensity <= 0.001 || !settled) return
    const count = Math.round(2 + intensity * 7)
    const r = rng(431)
    const runs = Array.from({ length: count }, () => {
      const el = document.createElement('i')
      el.className = 'rain-run'
      const trail = document.createElement('b')
      el.appendChild(trail)
      host.appendChild(el)
      return { el, trail, x: r() * 100, y: -10 - r() * 60, v: 0, size: 7 + r() * 7, hold: r() * 2, len: 0 }
    })
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const h = innerHeight
      for (const d of runs) {
        if (d.hold > 0) {
          d.hold -= dt
          d.v *= 0.8
        } else {
          d.v = Math.min(260, d.v + 420 * dt) * (1 + levels.energy * 0.6)
          if (Math.random() < dt * 1.4) d.hold = 0.15 + Math.random() * 0.9 // catches on the glass
        }
        const step = d.v * dt
        d.y += (step / h) * 100
        d.len = Math.min(26, d.len + step * 0.12)
        if (d.y > 112) {
          d.y = -8 - Math.random() * 30
          d.x = Math.random() * 100
          d.len = 0
          d.v = 0
        }
        d.el.style.transform = `translate(${d.x}vw, ${d.y}vh)`
        d.el.style.width = `${d.size}px`
        d.el.style.height = `${d.size * 1.25}px`
        d.trail.style.height = `${d.len}vh`
      }
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      runs.forEach((d) => d.el.remove())
    }
  }, [intensity, reduced, settled])

  if (intensity <= 0.001 || !settled) return null
  return (
    <div className={`rain-glass ${low ? 'flat' : ''}`} aria-hidden="true">
      {beads.map((b, i) => (
        <span
          key={i}
          className={`rain-bead ${b.r > 9 ? "big" : ""}`}
          style={{
            left: `${b.x}%`,
            top: `${b.y}%`,
            width: b.r * 2,
            height: b.r * 2 * b.squash,
            animationDelay: `${b.delay}s`,
            animationDuration: `${b.life}s`,
            animationPlayState: reduced ? 'paused' : undefined,
          }}
        />
      ))}
      <div ref={runsRef} className="rain-runs" />
    </div>
  )
}
