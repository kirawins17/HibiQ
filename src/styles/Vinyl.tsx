import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef } from 'react'
import { pauseForLift, resumeAfterDrop } from './vinylTransport'
import CursorTrail, { usePointerPan } from '@/ui/CursorTrail'
import { useHistory } from '@/state/history'
import { grab } from './grab'
import { levels } from '@/core/audio'
import { clock } from '@/core/clock'
import { coverFallback } from '@/core/palette'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import VinylCrate from './VinylCrate'
import './vinyl.css'

// a calm, slowed spin (about a third of 33⅓) so the label art stays easy to look at
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
const RPM = 11
// tonearm angles (deg), solved for this deck: pivot (0.85S, 0.12S), arm 0.5S, platter centre (0.41S, 0.39S)
const ARM_REST = -4 // parked on its rest
const ARM_OUTER = 23 // stylus in the outer groove, just inside the rim
const ARM_INNER = 43 // stylus at the run-out, just outside the label

/** one physics step for the lifted record; writes its transform and the root's data-rec state */
function stepRecord(d: { mode: string; x: number; y: number; vx: number; vy: number; raise: number; paused: boolean; t: number }, platter: HTMLElement | null, rec: HTMLElement | null, root: HTMLElement | null, reduced: boolean, armUp = 1) {
  if (!platter || !rec || !root) return
  // frame-rate independent: 1 at 60 fps, more when frames are slow
  const now = performance.now()
  const f = Math.min(12, (now - (d.t || now)) / 16.7)
  d.t = now
  if (d.mode === 'fly') {
    // thrown: slide with table friction and bounce softly off the table edges
    const fr = Math.pow(0.9, f)
    d.vx *= fr
    d.vy *= fr
    d.x += d.vx * f
    d.y += d.vy * f
    const r = rec.getBoundingClientRect(), b = root.getBoundingClientRect()
    if (r.left < b.left) (d.x += b.left - r.left), (d.vx = Math.abs(d.vx) * 0.4)
    if (r.right > b.right) (d.x -= r.right - b.right), (d.vx = -Math.abs(d.vx) * 0.4)
    if (r.top < b.top) (d.y += b.top - r.top), (d.vy = Math.abs(d.vy) * 0.4)
    if (r.bottom > b.bottom) (d.y -= r.bottom - b.bottom), (d.vy = -Math.abs(d.vy) * 0.4)
    if (Math.hypot(d.vx, d.vy) < 0.3) {
      // settled: over the platter (or anywhere on the deck) it drops back on, otherwise it rests on the table
      const p = platter.getBoundingClientRect(), dk = root.querySelector('.vt-deck')!.getBoundingClientRect()
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2
      const onDeck = cx > dk.left && cx < dk.right && cy > dk.top && cy < dk.bottom
      const onPlatter = Math.hypot(cx - (p.left + p.width / 2), cy - (p.top + p.height / 2)) < p.width * 0.4
      d.mode = onDeck || onPlatter ? 'dock' : 'rest'
    }
  } else if (d.mode === 'dock') {
    // settle back onto the spindle with a soft ease; then the music resumes
    const k = reduced ? 1 : 1 - Math.pow(0.8, f)
    d.x -= d.x * k
    d.y -= d.y * k
    if (Math.hypot(d.x, d.y) < 0.4) {
      d.x = d.y = 0
      d.mode = 'home'
      if (d.paused) {
        d.paused = false
        resumeAfterDrop()
      }
    }
  }
  // height above the platter: raised while held or away, easing down as it lands
  const want = d.mode === 'home' ? 0 : d.mode === 'dock' ? Math.min(1, Math.hypot(d.x, d.y) / 40) : d.mode === 'rest' ? 0.12 : 1
  d.raise += (want - d.raise) * (reduced ? 1 : 1 - Math.pow(0.82, f))
  // held: the record only follows once the needle is clear of it
  const g = d.mode === 'held' ? Math.min(1, Math.max(0, (armUp - 0.35) / 0.5)) : 1
  rec.style.translate = `${(d.x * g).toFixed(1)}px ${(d.y * g).toFixed(1)}px`
  rec.style.scale = (1 + d.raise * 0.07).toFixed(3)
  rec.style.setProperty('--raise', d.raise.toFixed(3))
  root.dataset.rec = d.mode
}

// the way the candle's flame points in the picture: up, which from above is away from the middle of the deck
const FLAME = 111

// bulbs along the fairy-light wire (points on the path above)
const FAIRY: [number, number][] = [[40, 52], [120, 76], [200, 86], [280, 82], [360, 66], [440, 44], [520, 26], [600, 18], [680, 26], [760, 44], [840, 68], [920, 86], [990, 78]]

/**
 * Vinyl: a turntable seen from straight above on a walnut table, under a brass lamp at the top left.
 * The deck, its arm, the can, the candle and the lamp are pictures rendered from 3D models in one
 * scene (tools/vinyl-scene.mjs), so they share a camera and a light. The record turns slowly with
 * real inertia; the light on its grooves is a layer of its own that stays where the lamp is, and the
 * label is the album art. While playing, the tonearm sits on the record and tracks inward over the
 * song; pause and it lifts and swings back to its rest. The room pans gently with the mouse (one
 * frame, so nothing separates), a warm ribbon follows the cursor, and the lyrics sit to the side.
 */
export default function Vinyl({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const art = track.artUrl ?? coverFallback(palette, track.id)
  // covers of the songs played before this one, in order (newest first)
  const history = useHistory((h) => h.list)
  const covers = history.filter((h) => h.id !== track.id).map((h) => h.artUrl).filter((u): u is string => !!u).slice(0, 3)
  // the props you can pick up and move around the table
  const props = useRef<Record<string, HTMLElement | null>>({})
  useEffect(() => {
    const table = () => root.current!.getBoundingClientRect()
    const deck = () => root.current?.querySelector('.vt-deck')?.getBoundingClientRect() ?? null
    const offs = Object.entries(props.current).map(([k, el]) => (el ? grab(el, { key: `vinyl.${k}`, bounds: table, avoid: k === 'stack' ? undefined : deck }) : () => {}))
    return () => offs.forEach((f) => f())
  }, [])
  const disc = useRef<HTMLDivElement>(null)
  const dots = useRef<HTMLDivElement>(null)
  const arm = useRef<HTMLDivElement>(null)
  const lamp = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const st = useRef({ ang: 0, vel: 0, arm: ARM_REST, av: 0, lift: 1, up: true, t: 0 })
  const candle = useRef<HTMLDivElement>(null)
  const flame = useRef<HTMLElement>(null)
  const pool = useRef<HTMLElement>(null)
  const halo = useRef<HTMLElement>(null)
  const wrote = useRef({ arm: '', lift: '' })
  // the record you can lift off the platter: held (following the pointer), flying (thrown, sliding
  // on the table), resting (left on the table) or home (on the platter)
  const rec = useRef<HTMLDivElement>(null)
  const platter = useRef<HTMLDivElement>(null)
  const dragState = useRef({ mode: 'home' as 'home' | 'held' | 'fly' | 'rest' | 'dock', x: 0, y: 0, vx: 0, vy: 0, raise: 0, paused: false, t: 0 })
  useEffect(() => {
    const el = rec.current
    if (!el) return
    const d = dragState.current
    let last = { x: 0, y: 0, t: 0 }
    const down = (e: PointerEvent) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      d.mode = 'held'
      d.vx = d.vy = 0
      last = { x: e.clientX, y: e.clientY, t: performance.now() }
    }
    const move = (e: PointerEvent) => {
      if (d.mode !== 'held') return
      const now = performance.now()
      const dx = e.clientX - last.x, dy = e.clientY - last.y
      d.x += dx
      d.y += dy
      d.vx = (dx / Math.max(1, now - last.t)) * 16
      d.vy = (dy / Math.max(1, now - last.t)) * 16
      last = { x: e.clientX, y: e.clientY, t: now }
      // once it clears the platter the needle lifts and the music pauses
      if (!d.paused && Math.hypot(d.x, d.y) > 18) d.paused = pauseForLift()
    }
    const up = (e: PointerEvent) => {
      if (d.mode !== 'held') return
      el.releasePointerCapture(e.pointerId)
      if (performance.now() - last.t > 80) d.vx = d.vy = 0
      d.mode = 'fly'
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      // leaving the style with the record off the deck: don't leave the song stopped
      if (d.paused) resumeAfterDrop()
    }
  }, [])
  usePointerPan(root, reduced)
  const duration = track.durationMs || lines.at(-1)?.end || 180000

  const dust = useMemo(() => Array.from({ length: 26 }, (_, i) => ({ x: 8 + ((i * 37) % 60), y: 10 + ((i * 53) % 70), d: 6 + (i % 7) * 2.2, s: 1 + (i % 3) })), [])

  useFrame(() => {
    const s = st.current
    const d = dragState.current
    stepRecord(d, platter.current, rec.current, root.current, reduced, s.lift)
    // the record is off the platter: the deck is idle whatever the player reports
    const playing = clock.isPlaying() && d.mode === 'home'
    const dt = 1 / 60
    // platter inertia: about a second to reach speed, a little longer to coast down
    const target = playing ? (RPM / 60) * 360 : 0
    s.vel += (target - s.vel) * (playing ? 0.045 : 0.03)
    if (!reduced) s.ang = (s.ang + s.vel * dt) % 360
    if (disc.current) disc.current.style.rotate = `${s.ang}deg`
    if (dots.current) dots.current.style.rotate = `${s.ang}deg`
    // tonearm: on the record while playing (tracking inward with the song), parked when paused or
    // when the record is lifted. A damped spring swings it; it lifts first, swings, then lowers.
    const progress = Math.min(1, Math.max(0, clock.now() / duration))
    const armTarget = playing ? ARM_OUTER + (ARM_INNER - ARM_OUTER) * progress : ARM_REST
    const now = performance.now()
    const h = Math.min(0.05, (now - (s.t || now)) / 1000)
    s.t = now
    const away = Math.abs(armTarget - s.arm)
    // hysteresis so the spring's overshoot cannot make the stylus bounce up again
    s.up = playing ? (s.up ? away > 0.8 : away > 3) : true
    s.lift += ((s.up ? 1 : 0) - s.lift) * (reduced ? 1 : 1 - Math.pow(0.0005, h))
    if (reduced) (s.arm = armTarget), (s.av = 0)
    else if (s.lift > 0.8 || !s.up) {
      // k 70, damping at 0.7 of critical: a soft swing with a hint of overshoot
      const acc = 70 * (armTarget - s.arm) - 11.7 * s.av
      s.av += acc * h
      s.arm += s.av * h
    } else s.av *= 0.8
    if (arm.current) {
      // tracking moves it by hundredths of a degree: only touch the page when there is something to show
      const a = `${s.arm.toFixed(2)}deg`, l = s.lift.toFixed(2)
      if (a !== wrote.current.arm) arm.current.style.setProperty('--arm', (wrote.current.arm = a))
      if (l !== wrote.current.lift) arm.current.style.setProperty('--lift', (wrote.current.lift = l))
    }
    // candle: layered noise (slow sway, quick shimmer, the odd gust) drives flame and light pool
    if (candle.current) {
      const t = now / 1000
      const gust = Math.max(0, Math.sin(t * 0.7) * Math.sin(t * 1.9 + 1)) ** 4
      const fl = reduced ? 1 : 0.9 + 0.07 * Math.sin(t * 5.3) * Math.sin(t * 3.1) + 0.05 * Math.sin(t * 13.7 + 2) - 0.12 * gust
      const sway = reduced ? 0 : Math.sin(t * 1.7) * 1.6 + Math.sin(t * 4.3) * 0.8 + gust * 2.2
      if (flame.current) flame.current.style.transform = `translate(-50%, -100%) rotate(${(FLAME + sway * 1.8).toFixed(2)}deg) scale(${(0.96 + (fl - 0.9) * 0.6).toFixed(3)}, ${(0.92 + (fl - 0.9) * 1.3).toFixed(3)})`
      if (halo.current) halo.current.style.opacity = fl.toFixed(3)
      if (pool.current) pool.current.style.opacity = (fl * 0.95).toFixed(3)
    }
    if (root.current) root.current.dataset.playing = playing ? '1' : '0'
    if (lamp.current) lamp.current.style.opacity = String(0.85 + levels.energy * 0.15)
  })

  const line = lines[active]
  const prev = lines[active - 1]
  const next = lines[active + 1]
  return (
    <div ref={root} className="vinyl-top" style={{ ...baseVars(settings, palette), '--art': `url("${art}")` } as React.CSSProperties}>
      <div className="vt-pan" aria-hidden="true">
      <div className="vt-table" />
      <div ref={lamp} className="vt-lamp" />
      <div className="vt-lampfix" />
      <div className="vt-stage">
        <div className="vt-sleeve" />
        <div className="vt-deck">
          <div ref={platter} className="vt-platter">
            <div ref={dots} className="vt-dots" />
            <div ref={rec} className="vt-rwrap" title="Lift the record">
              <div ref={disc} className="vt-record">
                <div className="vt-label" />
                <svg className="vt-print" viewBox="0 0 100 100">
                  <path id="vt-up" d="M 12 50 A 38 38 0 0 1 88 50" fill="none" />
                  <path id="vt-dn" d="M 7.5 50 A 42.5 42.5 0 0 0 92.5 50" fill="none" />
                  <text><textPath href="#vt-up" startOffset="50%">{clip(track.title, 24)}</textPath></text>
                  <text><textPath href="#vt-dn" startOffset="50%">{clip(track.artist, 28)}</textPath></text>
                </svg>
              </div>
              <div className="vt-sheen" />
            </div>
            <div className="vt-spindle" />
          </div>
          <div className="vt-led" />
          <div ref={arm} className="vt-arm">
            <i className="a-shadow" />
            <i />
          </div>
        </div>
        {/* the sleeves of the last songs you played, newest on top */}
        <div className="vt-stack vt-prop" ref={(el) => { props.current.stack = el }}>
          {[2, 1, 0].map((k) => (
            <i key={k} className={`s${k + 1}`} style={{ background: `url("${covers[k] ?? art}") ${['30% 20%', '70% 60%', '50% 90%'][k]} / ${covers[k] ? 'cover' : '240%'}` }} />
          ))}
        </div>
        {/* a cold Diet Coke beside the deck: pick it up */}
        <div className="vt-can vt-prop" ref={(el) => { props.current.can = el }} title="Pick up the can">
          <i className="p-shadow" />
          <img src="/scenes/vinyl/can.webp" alt="" draggable={false} />
        </div>
        {/* a candle burning in its jar */}
        <div className="vt-candle vt-prop" ref={(el) => { props.current.candle = el; candle.current = el }}>
          <i className="c-pool" ref={pool} />
          <i className="p-shadow" />
          <img src="/scenes/vinyl/candle.webp" alt="" draggable={false} />
          <i className="c-halo" ref={halo} />
          <i className="c-flame" ref={flame} />
        </div>
        {/* polaroids of the songs before this one */}
        <div className="vt-polaroid p1 vt-prop" ref={(el) => { props.current.p1 = el }}><i style={{ backgroundImage: `url("${art}")` }} /></div>
        <div className="vt-polaroid p2 vt-prop" ref={(el) => { props.current.p2 = el }}><i style={{ backgroundImage: `url("${art}")` }} /></div>
      </div>
      {/* a string of fairy lights draped along the top of the table */}
      <div className="vt-fairy">
        <svg viewBox="0 0 1000 120" preserveAspectRatio="none">
          <path d="M-10 30 C 150 95, 300 95, 420 50 S 700 -5, 820 60 S 980 110, 1010 70" />
        </svg>
        {/* bulbs are plain glowing dots (gradients, no filters): cheap to paint, even mid-transition */}
        {FAIRY.map(([x, y], i) => (
          <i key={i} style={{ left: `${x / 10}%`, top: `${(y / 120) * 100}%`, animationDelay: `${-((i * 0.37) % 3)}s`, animationDuration: `${2.6 + ((i * 7) % 5) * 0.45}s` }}>
            <b />
          </i>
        ))}
      </div>
      </div>
      {/* the crate of records moves with the room, but it is a real control */}
      <div className="vt-pan vt-near"><VinylCrate reduced={reduced} /></div>
      <CursorTrail colors={['#ffc98a', '#ff9f6b']} reduced={reduced} />
      <div className="vt-dust" aria-hidden="true">
        {dust.map((p, i) => (
          <i key={i} style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.s, height: p.s, animationDuration: `${p.d}s`, animationDelay: `${-i * 1.3}s` }} />
        ))}
      </div>
      <div className="vt-lyrics">
        <p className="vt-prev">{prev?.text ?? ''}</p>
        <AnimatePresence mode="popLayout" initial={false}>
          {line && (
            <motion.p
              key={active}
              className="vt-line"
              initial={{ opacity: 0, y: reduced ? 0 : 14, filter: reduced ? 'none' : 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: reduced ? 0 : -14, filter: reduced ? 'none' : 'blur(4px)' }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            >
              {line.text}
            </motion.p>
          )}
        </AnimatePresence>
        <p className="vt-next">{next?.text ?? ''}</p>
      </div>
    </div>
  )
}
