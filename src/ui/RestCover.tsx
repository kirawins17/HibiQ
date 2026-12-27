import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './rest-cover.css'

/**
 * Minimised, nobody is looking: the venom has taken the whole window, liquid silver with the Q in the middle,
 * nothing moving (the shell stops drawing the page as well). Opened again: the venom drains back into the
 * Q, the app comes up from under it, and the Q flies home to its corner (the menu's Q tab).
 * The shell says when: a "rest" notice just before it stops drawing, "wake" once it draws again.
 */
const DRAIN_MS = 720
const GULP_MS = 160
const FLY_MS = 440
const SCALE = 4 // the field is worked out at a quarter of the window's size, then drawn smooth over it
const Q_SIZE = 168

type Phase = 'off' | 'rest' | 'drain'

const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3

/** the drops that hang back at the edges, then race in after the body: angle, lag, size */
const DROPS = Array.from({ length: 11 }, (_, i) => {
  const r = Math.sin(i * 91.7) * 0.5 + 0.5
  return { a: (i / 11) * Math.PI * 2 + r, lag: 0.1 + r * 0.35, size: 0.12 + ((i * 37) % 10) / 70 }
})

/**
 * The silver's colour by height, the same stops as the resting cover's CSS gradient (rest-cover.css), so the
 * first drained frame matches the still window exactly: bright sky, a dark horizon band, a lit floor.
 */
const CHROME: [number, number][] = [[0, 233], [0.22, 185], [0.46, 92], [0.5, 43], [0.58, 141], [0.78, 215], [1, 154]]
export function chromeAt(u: number) {
  const x = Math.min(1, Math.max(0, u))
  for (let i = 1; i < CHROME.length; i++) {
    const [b, vb] = CHROME[i], [a, va] = CHROME[i - 1]
    if (x <= b) return va + (vb - va) * ((x - a) / (b - a || 1))
  }
  return CHROME[CHROME.length - 1][1]
}

export function drawDrain(c: CanvasRenderingContext2D, img: ImageData, t: number, cx: number, cy: number) {
  const { width: w, height: h, data } = img
  const far = Math.hypot(w, h)
  const k = ease(t)
  // the body: the whole window shrinking to the Q
  const body = { x: cx, y: cy, r: far * (1 - k) + (Q_SIZE / 2 / SCALE) * k * (1 - t) }
  const balls = [body]
  for (const d of DROPS) {
    const p = ease((t - d.lag) / (1 - d.lag))
    const dist = far * 0.62 * (1 - p)
    const r = far * d.size * (1 - p * 0.92) * (1 - t * 0.6)
    balls.push({ x: cx + Math.cos(d.a) * dist, y: cy + Math.sin(d.a) * dist, r })
  }
  for (let y = 0, i = 0; y < h; y++) {
    const row = y / h
    for (let x = 0; x < w; x++, i += 4) {
      let f = 0
      for (const b of balls) {
        const dx = x - b.x, dy = y - b.y
        f += (b.r * b.r) / (dx * dx + dy * dy + 1)
      }
      if (f < 0.94) { data[i + 3] = 0; continue }
      // liquid silver: the chrome bands bend round each blob (thinner liquid reflects from higher up),
      // and a dark rim where it ends, so the shape reads as metal pulling into the Q
      const bend = (0.16 / Math.sqrt(Math.min(f, 6))) * Math.min(1, t * 6) // none on the first frame; even deep inside, so no dots
      const lip = f < 1.3 ? Math.min(1, 1 - (f - 1) / 0.3) : 0
      const v = chromeAt(row - bend) * (1 - lip * 0.72)
      data[i] = v; data[i + 1] = v + 2; data[i + 2] = v + 7; data[i + 3] = f < 1.06 ? ((f - 0.94) / 0.12) * 255 : 255 // a soft edge: it is drawn at a quarter size
    }
  }
  c.putImageData(img, 0, 0)
}

export function RestCover({ reduced }: { reduced: boolean }) {
  const [phase, setPhase] = useState<Phase>('off')
  const cv = useRef<HTMLCanvasElement>(null)
  const q = useRef<HTMLImageElement>(null)
  const phaseRef = useRef<Phase>('off')
  phaseRef.current = phase

  useEffect(() => window.hibiq?.onShell?.((m) => {
    if (m.type === 'rest') setPhase('rest')
    else if (m.type === 'wake' && phaseRef.current === 'rest') setPhase('drain')
  }), [])

  // if a "wake" never arrives, the page coming back into view, getting focus or a click still plays the cover
  // away, so a lost notice can never leave a covered window that swallows every click
  useEffect(() => {
    if (phase !== 'rest') return
    const wake = () => { if (phaseRef.current === 'rest' && document.visibilityState === 'visible') setPhase('drain') }
    const onVis = () => { if (document.visibilityState === 'visible') wake() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', wake)
    window.addEventListener('pointerdown', wake, true)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', wake)
      window.removeEventListener('pointerdown', wake, true)
    }
  }, [phase])

  // the YouTube player is never hidden: while the cover is up it sits above it (src/ui/search/tile.css)
  useEffect(() => {
    const root = document.documentElement
    if (phase === 'off') root.removeAttribute('data-rest')
    else root.setAttribute('data-rest', phase)
    return () => root.removeAttribute('data-rest')
  }, [phase])

  // before the browser paints: after it, the app flashed through for one frame between the still cover and the first drop
  useLayoutEffect(() => {
    if (phase !== 'drain') return
    const el = cv.current, qe = q.current
    const c = el?.getContext('2d')
    if (!el || !qe || !c) return void setPhase('off')
    const W = innerWidth, H = innerHeight
    el.width = Math.ceil(W / SCALE)
    el.height = Math.ceil(H / SCALE)
    const img = c.createImageData(el.width, el.height)
    const home = document.getElementById('qtab')?.getBoundingClientRect()
    const to = home && home.width ? { x: home.left + home.width / 2, y: home.top + home.height / 2, s: Math.max(0.2, home.width / Q_SIZE) } : null
    const drain = reduced ? 0 : DRAIN_MS
    const end = drain + (reduced ? 0 : GULP_MS) + (reduced ? 220 : FLY_MS)
    const t0 = performance.now()
    let raf = 0
    const frame = (now: number) => {
      const ms = now - t0
      if (!reduced && ms < drain) drawDrain(c, img, ms / drain, el.width / 2, el.height / 2)
      else c.clearRect(0, 0, el.width, el.height)
      const gulp = reduced ? 0 : Math.max(0, ms - drain)
      let s = 1, x = 0, y = 0, o = 1
      if (!reduced && gulp < GULP_MS) s = 1 + Math.sin((gulp / GULP_MS) * Math.PI) * 0.14
      const fly = (ms - drain - (reduced ? 0 : GULP_MS)) / (reduced ? 220 : FLY_MS)
      if (fly > 0) {
        const k = ease(fly)
        if (to && !reduced) {
          x = (to.x - W / 2) * k
          y = (to.y - H / 2) * k
          s = 1 + (to.s - 1) * k
          o = 1 - Math.max(0, (fly - 0.75) / 0.25)
        } else o = 1 - k
      }
      if (reduced) el.style.opacity = String(Math.max(0, 1 - ms / 220))
      qe.style.transform = `translate(${x}px, ${y}px) scale(${s})`
      qe.style.opacity = String(o)
      if (ms < end) raf = requestAnimationFrame(frame)
      else setPhase('off')
    }
    // drawn once at once, so the first frame back is the silver window and never the app
    frame(t0)
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [phase, reduced])

  if (phase === 'off') return null
  return (
    <div className="rest-cover" data-phase={phase} aria-hidden="true">
      <canvas ref={cv} className="rest-venom" />
      <img ref={q} className="rest-q" src="/brand/hibiq-q-256.png" alt="" width={Q_SIZE} height={Q_SIZE} draggable={false} />
    </div>
  )
}
