import { useEffect, useRef, useState } from 'react'
import { makeVenom, type Piece } from './venom'
import './style-loader.css'

/** the Q's way in from its corner and back home (ms); App.tsx takes the old style away once it is in */
export const LOADER_IN = 430
const LOADER_OUT = 460
const AREA = 190
const Q = 118

const clamp = (t: number) => Math.min(1, Math.max(0, t))
const ease = (t: number) => { const x = clamp(t); return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2 }

/** the drops that go round: angle, how far out, size, speed */
const DROPS = Array.from({ length: 7 }, (_, i) => ({ a: (i / 7) * Math.PI * 2, out: 82 + ((i * 29) % 5) * 7, r: 7 + ((i * 17) % 7) * 1.5, w: 2.1 + (i % 3) * 0.42, p: i * 1.9 }))

/** the silver round the Q at time `t` (s); `k` 0 a thin coat on the rim, 1 the full ring with drops leaving it and coming back */
export function ring(t: number, k: number): Piece[] {
  const L: Piece[] = [], N = 11, R = Q * 0.5
  for (let i = 0; i < N; i++) {
    const at = (j: number) => { const a = (j / N) * Math.PI * 2 + t * 1.15, r = R + k * (4 + 5 * Math.sin(a * 3 - t * 3.1)); return [Math.cos(a) * r, Math.sin(a) * r, 3.5 + k * (5.5 + 3.5 * Math.sin(a * 2 + t * 2.3))] as const }
    const [ax, ay, ar] = at(i), [bx, by, br] = at(i + 1)
    L.push({ ax, ay, ar, bx, by, br })
  }
  for (const d of DROPS) {
    const a = d.a + t * d.w, far = R + (d.out - R) * k * (0.5 + 0.5 * Math.sin(t * 1.7 + d.p)), b = a - 0.16
    L.push({ ax: Math.cos(a) * far, ay: Math.sin(a) * far, ar: d.r * (0.4 + 0.6 * k), bx: Math.cos(b) * far * 0.97, by: Math.sin(b) * far * 0.97, br: d.r * 0.5 * (0.4 + 0.6 * k) })
  }
  return L
}

/**
 * Between two styles: the window goes darker and soft, the Q comes from its corner to the middle with the Venom
 * turning round it in bubbles, and flies home when the new style stands. Only one style is ever loaded. The
 * YouTube player stays above it (tile.css). Still for reduced motion and in low power mode.
 */
export default function StyleLoader({ on, name, got, still }: { on: boolean; name: string; got?: number; still: boolean }) {
  const [up, setUp] = useState(on)
  if (on && !up) setUp(true)
  const box = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const state = useRef({ on, since: 0, k: 0 })
  if (state.current.on !== on) state.current = { ...state.current, on, since: performance.now() }

  useEffect(() => {
    if (!up || on || !still) return
    const t = window.setTimeout(() => setUp(false), 200)
    return () => clearTimeout(t)
  }, [up, on, still])

  useEffect(() => {
    const el = box.current, c = cv.current, g = c?.getContext('2d')
    if (!up || still || !el || !c || !g) return
    const root = document.documentElement
    const tab = document.getElementById('qtab')?.getBoundingClientRect()
    const home = tab?.width ? { x: tab.left + tab.width / 2 - innerWidth / 2, y: tab.top + tab.height / 2 - innerHeight / 2, s: tab.width / Q } : { x: 0, y: innerHeight * 0.1, s: 0.6 }
    root.setAttribute('data-qload', '')
    const dpr = Math.min(1.25, devicePixelRatio || 1), venom = makeVenom(AREA)
    c.width = c.height = AREA * 2 * dpr
    let raf = 0, last = performance.now(), k = state.current.k
    const t0 = last
    const frame = (now: number) => {
      const dt = now - last // by the clock, also when frames are slow: the switch behind it does not wait
      last = now
      k = clamp(k + (state.current.on ? dt / LOADER_IN : -dt / LOADER_OUT))
      state.current.k = k
      if (!state.current.on && k <= 0) return setUp(false)
      const e = ease(k), t = (now - t0) / 1000
      // a little arc, so it swings in instead of sliding
      el.style.transform = `translate(${home.x * (1 - e)}px, ${home.y * (1 - e) - Math.sin(e * Math.PI) * 26}px) scale(${home.s + (1 - home.s) * e})`
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, c.width, c.height)
      g.setTransform(dpr, 0, 0, dpr, c.width / 2, c.height / 2)
      venom.draw(g, ring(t, e * (0.9 + 0.1 * Math.sin(t * 4))), now, dpr)
      raf = requestAnimationFrame(frame)
    }
    frame(t0)
    return () => { cancelAnimationFrame(raf); state.current.k = 0; root.removeAttribute('data-qload') }
  }, [up, still])

  if (!up) return null
  return (
    <div className="sl" data-on={on || undefined} data-still={still || undefined} role="status" aria-label={on ? `Loading ${name}` : undefined}>
      <div className="sl-q" ref={box}>
        {!still && <canvas ref={cv} style={{ width: AREA * 2, height: AREA * 2 }} />}
        <img src="/brand/hibiq-q-256.png" alt="" width={Q} height={Q} draggable={false} />
      </div>
      <p>{name}{got !== undefined && ` ${Math.round(got * 100)}%`}</p>
    </div>
  )
}
