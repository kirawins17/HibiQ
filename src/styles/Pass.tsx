import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { coverFallback } from '@/core/palette'
import { trackCredits } from '@/core/meta'
import { clock } from '@/core/clock'
import { levels } from '@/core/audio'
import { frameDue, IDLE_FPS } from '@/core/loops'
import type { Line } from '@/core/lyrics/types'
import { useScreen } from '@/core/screen'
import { baseVars, useActiveIndex, useFit, useFrame, type StyleProps } from './shared'
import './pass.css'

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const code = (s: string) => (s.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'GLW').toUpperCase()
const two = (n: number) => String(n).padStart(2, '0')

/** Index of the first line of each section: after a real gap, or every 8 lines in a gapless song. */
export function sectionStarts(lines: Line[]): number[] {
  const out: number[] = lines.length ? [0] : []
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].start - lines[i - 1].end >= 1800 || i - out[out.length - 1] >= 8) out.push(i)
  }
  return out
}

/**
 * Barcode level for one sample: real audio energy when something is playing, else a stand-in
 * from lyric timing (loud while a line is sung, a spike at every word onset).
 */
export function timingLevel(line: Line | undefined, t: number): number {
  if (!line || t < line.start || t > line.end + 150) return 0.08
  let since = 1e4
  for (const w of line.words) if (w.start <= t) since = t - w.start
  const onset = Math.exp(-since / 160)
  return Math.min(1, 0.3 + 0.7 * onset)
}

const COLS = 30
const GLYPHS = 'ABCDEFGHIJKLMNOPRSTUVWXYZ0123456789'
const fit = (s: string, n: number) => {
  const t = s.toUpperCase().replace(/\s+/g, ' ').trim()
  return (t.length > n ? t.slice(0, n - 1) + '…' : t).padEnd(n, ' ')
}

/** One split-flap row. Cells are written once by React; later changes flip imperatively. */
function Flap({ text, cols, reduced, lead = 0 }: { text: string; cols: number; reduced: boolean; lead?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [init] = useState(() => fit(text, cols))
  const prev = useRef(init)
  useEffect(() => {
    const next = fit(text, cols)
    const was = prev.current
    prev.current = next
    const cells = ref.current?.children
    if (!cells) return
    const timers: number[] = []
    for (let i = 0; i < cols; i++) {
      if (next[i] === was[i]) continue
      const el = cells[i] as HTMLElement
      if (reduced) {
        el.textContent = next[i]
        continue
      }
      const d = lead + i * 16
      const steps = 2 + (i % 2)
      for (let k = 0; k <= steps; k++) {
        timers.push(
          window.setTimeout(() => {
            el.textContent = k === steps ? next[i] : GLYPHS[(Math.random() * GLYPHS.length) | 0]
            el.animate([{ transform: 'rotateX(-88deg)' }, { transform: 'rotateX(0deg)' }], { duration: 120, easing: 'cubic-bezier(.3,.7,.4,1)' })
          }, d + k * 70),
        )
      }
    }
    return () => timers.forEach(clearTimeout)
  }, [text, cols, reduced, lead])
  return (
    <span className="pass-flap" ref={ref} aria-label={text}>
      {[...init].map((c, i) => (
        <i key={i} aria-hidden="true">{c}</i>
      ))}
    </span>
  )
}

const BARS = 46

/** Barcode from the waveform: bar width tracks level, newest bar enters from the right. */
function Barcode({ lines, reduced, handle }: { lines: Line[]; reduced: boolean; handle: { current: HTMLCanvasElement | null } }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const ring = useRef<number[]>(Array.from({ length: BARS }, (_, i) => 0.2 + 0.5 * Math.abs(Math.sin(i * 1.7))))
  const last = useRef(0)
  const idx = useRef(0)
  useFrame((t) => {
    const now = performance.now()
    if (now - last.current < (reduced ? 400 : 80)) return
    last.current = now
    const c = ref.current
    if (!c) return
    idx.current = Math.max(0, Math.min(lines.length - 1, idx.current))
    while (idx.current < lines.length - 1 && lines[idx.current + 1].start <= t) idx.current++
    while (idx.current > 0 && lines[idx.current].start > t) idx.current--
    const live = levels.energy > 0.015 ? Math.min(1, levels.energy * 1.8 + levels.beat * 0.3) : -1
    const v = live >= 0 ? live : timingLevel(lines[idx.current], t)
    ring.current.push(v)
    ring.current.shift()
    const g = c.getContext('2d')
    if (!g) return
    g.clearRect(0, 0, c.width, c.height)
    g.fillStyle = '#17130f'
    let x = c.width
    for (let i = ring.current.length - 1; i >= 0 && x > 0; i--) {
      const w = 2 + Math.round(ring.current[i] * 7)
      x -= w
      g.fillRect(Math.max(0, x), 0, w - (i % 3 === 0 ? 0 : 0), c.height)
      x -= 2 + (i % 4 === 0 ? 3 : 0)
    }
  })
  return (
    <canvas
      width={260}
      height={64}
      className="pass-barcode"
      aria-hidden="true"
      ref={(el) => {
        ref.current = el
        handle.current = el
      }}
    />
  )
}

interface Ghost { id: number; sec: number; img: string; art: string }

/**
 * Boarding pass: the track as a travel pass (generic, no real airline or wallet branding).
 * The pass tilts with the cursor under a holographic foil, a split-flap board turns the lines
 * over, the barcode is the live waveform, and a stub tears off at every new section.
 */
export default function Pass({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const lines = lyrics.lines
  const active = useActiveIndex(lines)
  const starts = useMemo(() => sectionStarts(lines), [lines])
  const sec = Math.max(0, starts.filter((s) => s <= active).length - 1)
  const timeRef = useRef<HTMLSpanElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const joltRef = useRef<HTMLDivElement>(null)
  const foilRef = useRef<HTMLDivElement>(null)
  const foilAt = useRef(0)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const ptr = useRef({ x: 0, y: 0, at: -1e9 })
  const tilt = useRef({ x: 0, y: 0, t: 0 })
  const [ghosts, setGhosts] = useState<Ghost[]>([])
  const prevSec = useRef(sec)
  const gid = useRef(0)
  const art = track.artUrl ?? coverFallback(palette, track.id)

  useEffect(() => {
    if (reduced) return
    const move = (e: PointerEvent) => {
      ptr.current = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1, at: performance.now() }
    }
    addEventListener('pointermove', move, { passive: true })
    return () => removeEventListener('pointermove', move)
  }, [reduced])

  useFrame(() => {
    const p = clock.position()
    if (timeRef.current) timeRef.current.textContent = fmt(p)
    if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(1, p / Math.max(1, track.durationMs))})`
    if (reduced) return
    const now = performance.now()
    const dt = Math.min(0.05, (now - (tilt.current.t || now)) / 1000)
    tilt.current.t = now
    const idle = now - ptr.current.at > 2500
    const tx = idle ? Math.sin(now / 2300) * 0.45 : ptr.current.x
    const ty = idle ? Math.cos(now / 3100) * 0.35 : ptr.current.y
    const k = 1 - Math.exp(-dt * 6)
    tilt.current.x += (tx - tilt.current.x) * k
    tilt.current.y += (ty - tilt.current.y) * k
    const { x, y } = tilt.current
    if (cardRef.current) cardRef.current.style.transform = `rotateY(${(x * 9).toFixed(2)}deg) rotateX(${(-y * 7).toFixed(2)}deg)`
    // the foil is painted again each time it turns: every other frame looks the same
    if (foilRef.current && frameDue(now, foilAt.current, IDLE_FPS)) {
      foilAt.current = now
      foilRef.current.style.backgroundPosition = `${(50 + x * 38).toFixed(1)}% ${(50 + y * 38).toFixed(1)}%, 0 0, ${(50 + x * 55).toFixed(1)}% 50%`
      foilRef.current.style.setProperty('--sx', `${(50 + x * 45).toFixed(1)}%`)
      foilRef.current.style.setProperty('--sy', `${(40 + y * 45).toFixed(1)}%`)
    }
  })

  // a new section starts: the stub tears off along the perforation
  useEffect(() => {
    const was = prevSec.current
    prevSec.current = sec
    if (sec <= was) return
    const img = canvasRef.current?.toDataURL() ?? ''
    const id = ++gid.current
    setGhosts((g) => [...g.slice(-1), { id, sec: was, img, art }])
    if (!reduced) {
      joltRef.current?.animate(
        [{ transform: 'translateX(0) rotate(0)' }, { transform: 'translateX(-7px) rotate(-.35deg)', offset: 0.18 }, { transform: 'translateX(2px) rotate(.1deg)', offset: 0.5 }, { transform: 'none' }],
        { duration: 520, easing: 'ease-out' },
      )
    }
  }, [sec, art, reduced])

  const text = (i: number) => (lines[i]?.text ?? '')
  const stamp = (i: number) => (lines[i] ? fmt(lines[i].start) : '')
  const rows: Array<[number, string]> = [[active - 1, 'DONE'], [active, 'NOW'], [active + 1, 'NEXT']]
  const line = lines[active]

  // a long line or a large Size makes the whole card smaller, never cut off
  const { w: W, h: H } = useScreen()
  useFit(() => cardRef.current, (el) => {
    const box = el.closest<HTMLElement>('.pass')!, cs = getComputedStyle(box)
    const px = (v: string) => parseFloat(cs.getPropertyValue(v)) || 0
    // centred in the window, so it has to clear the taller of the top buttons and the player bar on both sides
    return Math.min(box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 8, H <= 560 ? Infinity : H - 2 * Math.max(px('--top-safe'), px('--bar-safe')))
  }, [active, settings.size, settings.font, W, H])

  return (
    <div className={`pass${reduced ? ' still' : ''}`} style={baseVars(settings, palette)}>
      <div className="pass-jolt" ref={joltRef}>
        <div className="pass-card" ref={cardRef}>
          <div className="pass-main">
            <div className="pass-top">
              <span className="pass-brand"><b /> HibiQ Air</span>
              <span className="pass-top-r">Boarding pass</span>
            </div>
            <div className="pass-row">
              <div>
                <p className="pass-label">From</p>
                <p className="pass-code">{code(trackCredits(track))}</p>
                <p className="pass-sub">{trackCredits(track)}</p>
              </div>
              <div className="pass-plane" aria-hidden="true"><span /></div>
              <div className="pass-right">
                <p className="pass-label">To</p>
                <p className="pass-code">{code(track.title)}</p>
                <p className="pass-sub">{track.title}</p>
              </div>
            </div>
            <div className="pass-grid">
              <div><p className="pass-label">Gate</p><p className="pass-val">{track.album || 'Single'}</p></div>
              <div><p className="pass-label">Time</p><p className="pass-val"><span ref={timeRef}>00:00</span> / {fmt(track.durationMs)}</p></div>
              <div><p className="pass-label">Line</p><p className="pass-val">{active >= 0 ? `${active + 1} of ${lines.length}` : 'Boarding'}</p></div>
            </div>
            <div className="pass-lyric">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.p
                  key={active}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: -14 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                >
                  {line?.text ?? 'Now boarding'}
                </motion.p>
              </AnimatePresence>
            </div>
            <div className="pass-board" aria-hidden="true">
              {rows.map(([i, status], r) => (
                <div className={`pass-board-row${r === 1 ? ' on' : ''}`} key={r}>
                  <Flap text={stamp(i)} cols={5} reduced={reduced} lead={r * 40} />
                  <Flap text={i < 0 && r === 1 ? 'NOW BOARDING' : text(i)} cols={COLS} reduced={reduced} lead={r * 40} />
                  <Flap text={lines[i] ? status : ''} cols={4} reduced={reduced} lead={r * 40} />
                </div>
              ))}
            </div>
            <div className="pass-progress"><div ref={barRef} /></div>
          </div>
          <div className="pass-slot">
            <div className="pass-stub" key={sec}>
              <div className="pass-sec"><span>Section</span><b>{two(sec + 1)}<i>/{two(Math.max(1, starts.length))}</i></b></div>
              <img src={art} alt="" />
              <Barcode lines={lines} reduced={reduced} handle={canvasRef} />
            </div>
            {ghosts.map((g) => (
              <div
                className="pass-stub torn"
                key={g.id}
                onAnimationEnd={(e) => e.target === e.currentTarget && setGhosts((x) => x.filter((y) => y.id !== g.id))}
              >
                <div className="pass-sec"><span>Section</span><b>{two(g.sec + 1)}<i>/{two(Math.max(1, starts.length))}</i></b></div>
                <img src={g.art} alt="" />
                {g.img && <img className="pass-barcode" src={g.img} alt="" />}
              </div>
            ))}
          </div>
          <div className="pass-foil" ref={foilRef} aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}
