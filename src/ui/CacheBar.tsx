import { useEffect, useRef, useState } from 'react'
import { useCalm } from '@/core/calm'
import './cache-bar.css'

/** HibiQ empties the cache by itself past this (shell, web.rs) */
const FULL = 100
const STEP = 1 / 120

/**
 * How full the cache is, as liquid in a glass bar. Pointing at it asks whether to clear it; a press does. The liquid's
 * edge is a damped spring that the pointer pushes and that swings out when the pointer leaves. It draws only while it moves.
 */
export default function CacheBar({ webCache }: { webCache: (clear?: boolean) => Promise<number> }) {
  const [mb, setMb] = useState<number | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const [asks, setAsks] = useState(false)
  const lite = useCalm((c) => c.on)
  const btn = useRef<HTMLButtonElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const kick = useRef<(dv: number, tilt?: number) => void>(() => {})
  const level = useRef(0)
  level.current = mb === null ? 0 : Math.min(1, mb / FULL)

  useEffect(() => { webCache().then((b) => setMb(b / 1048576), () => setState('failed')) }, [webCache])

  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!, el = btn.current!
    const calm = lite || matchMedia('(prefers-reduced-motion: reduce)').matches || !!el.closest('.reduced')
    let raf = 0, last = 0, x = level.current, v = 0, tilt = 0, tv = 0, amp = 0, phase = 0, W = 0, H = 0, dpr = 1
    const draw = () => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, W, H)
      if (x < 0.002) return
      const edge = (y: number) => Math.min(W + 30, Math.max(H * 0.34, x * W) + tilt * (0.5 - y / H) * H + amp * Math.sin((y / H) * 5.2 + phase) + Math.sin((y / H) * Math.PI) * 5)
      const line = () => { for (let y = 0; y <= H; y += 3) g.lineTo(edge(y), y) }
      const ink = getComputedStyle(el), a = ink.getPropertyValue('--liquid') || '#e5121d'
      const body = g.createLinearGradient(0, 0, 0, H)
      body.addColorStop(0, `color-mix(in oklab, ${a} 78%, white)`)
      body.addColorStop(0.32, a)
      body.addColorStop(1, `color-mix(in oklab, ${a} 62%, black)`)
      g.fillStyle = body
      g.beginPath()
      g.moveTo(0, 0)
      line()
      g.lineTo(0, H)
      g.fill()
      // the lit skin of the liquid, and the light that gathers under it
      g.lineWidth = 2
      g.strokeStyle = 'rgb(255 255 255 / .62)'
      g.beginPath()
      line()
      g.stroke()
      const lip = g.createLinearGradient(x * W - 46, 0, x * W + 8, 0)
      lip.addColorStop(0, 'rgb(255 255 255 / 0)')
      lip.addColorStop(1, 'rgb(255 255 255 / .22)')
      g.fillStyle = lip
      g.beginPath()
      g.moveTo(0, 0)
      line()
      g.lineTo(0, H)
      g.fill()
    }
    const frame = (now: number) => {
      raf = 0
      for (let dt = Math.min(0.05, last ? (now - last) / 1000 : STEP); dt > 0; dt -= STEP) {
        v += ((level.current - x) * 90 - v * 9) * STEP
        x += v * STEP
        tv += (-tilt * 170 - tv * 5.2) * STEP
        tilt += tv * STEP
        amp *= 1 - 1.9 * STEP
      }
      phase += 0.13
      last = now
      // the glass gives a little with its liquid
      el.style.setProperty('--sq', (tilt * 0.02).toFixed(4))
      draw()
      if (Math.abs(v) + Math.abs(level.current - x) > 0.0008 || Math.abs(tilt) + Math.abs(tv) * 0.05 > 0.012 || amp > 0.12) raf = requestAnimationFrame(frame)
      else { last = 0; el.style.setProperty('--sq', '0') }
    }
    kick.current = (dv, t = 0) => {
      if (calm) { x = level.current; draw(); return }
      v += dv
      tv += t
      amp = Math.min(6, amp + Math.abs(t) * 0.28 + Math.abs(dv) * 3)
      if (!raf) { last = 0; raf = requestAnimationFrame(frame) }
    }
    const fit = () => {
      W = c.clientWidth
      H = c.clientHeight
      dpr = Math.min(devicePixelRatio || 1, 2)
      c.width = Math.round(W * dpr)
      c.height = Math.round(H * dpr)
      draw()
    }
    const seen = new ResizeObserver(fit)
    seen.observe(c)
    fit()
    return () => { cancelAnimationFrame(raf); seen.disconnect(); kick.current = () => {} }
  }, [lite])
  useEffect(() => kick.current(0.12, 3), [mb]) // the first number pours in, a cleared one drains

  const busy = state === 'busy'
  const press = () => {
    if (busy) return
    if (!asks) return setAsks(true) // a finger cannot point first: its first tap asks
    setState('busy')
    kick.current(0, 26)
    webCache(true).then((b) => { setMb(b / 1048576); setState('done'); setAsks(false) }, () => setState('failed'))
  }
  const now = mb === null ? '' : mb < 1 ? 'Under 1' : String(Math.round(mb))
  const amount = mb === null ? (state === 'failed' ? 'Cache' : 'Looking…') : `${now} out of ${FULL} MB`
  return (
    <section className="panel-section" aria-label="Storage">
      <h3>Storage</h3>
      <button
        ref={btn} type="button" className="cache-bar" data-asks={(asks && !busy) || undefined} aria-disabled={busy} aria-label={`Clear cache. ${amount} used`}
        onPointerEnter={(e) => { if (e.pointerType !== 'touch') { setAsks(true); kick.current(0, e.nativeEvent.offsetX < e.currentTarget.clientWidth / 2 ? 9 : -9) } }}
        onPointerMove={(e) => kick.current(0, Math.max(-5, Math.min(5, e.movementX * 0.35)))}
        onPointerLeave={(e) => { if (e.pointerType !== 'touch') { setAsks(false); kick.current(0.25, e.nativeEvent.offsetX < e.currentTarget.clientWidth / 2 ? -34 : 34) } }}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setAsks(true)} onBlur={() => setAsks(false)} onClick={press}
      >
        <canvas ref={cv} aria-hidden="true" />
        <span className="cb-gloss" aria-hidden="true" />
        <span className="cb-text" aria-hidden="true"><b>{amount}</b><b>{busy ? 'Clearing…' : 'Clear cache?'}</b></span>
      </button>
      <p className="panel-note" role="status">
        {state === 'failed' ? 'That did not work. Restart HibiQ and try again.' : state === 'done' ? 'Cleared.' : 'At 100 MB, HibiQ clears it by itself.'}
      </p>
      <p className="panel-note">Covers and styles load a little slower once, then as before. Your settings, achievements, saved lyrics, downloaded styles and sign-ins stay.</p>
    </section>
  )
}
