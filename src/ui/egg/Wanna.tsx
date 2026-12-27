import { useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { clock } from '@/core/clock'
import { useActiveIndex, useFrame } from '@/styles/shared'
import type { Lyrics } from '@/core/lyrics/types'
import '@fontsource-variable/archivo/wdth.css'
import { clamp, smooth } from './filmKit'
import { alive, blend, crawl, fall, person, STAND, walk } from './people'
import { BEAT } from './wannaWorld'
import './wanna.css'

/**
 * Do I Wanna Know? takes the whole screen while it plays: red on black, one picture per line, after the
 * kinetic edit by hamza.isht (used with the creator's permission; credited in docs/credits.md and on screen).
 * Which picture a line gets comes from its own words, so the edit follows whatever lyrics were found and no
 * lyric text lives in this file. Between lines: the red floor and the figure crawling back.
 */
type Scene = 'crawl' | 'dial' | 'echo' | 'maybe' | 'hang' | 'fall' | 'ring' | 'bottle' | 'type'

export function sceneFor(text: string): Scene {
  const t = text.toLowerCase()
  if (/crawl/.test(t)) return 'crawl'
  if (/\bcall|phone|\bring\b|morning/.test(t)) return 'dial'
  if (/\balways\b/.test(t)) return 'echo'
  if (/\bbusy\b|\byours\b/.test(t)) return 'hang'
  if (/\bfall/.test(t)) return 'fall'
  if (/\bmaybe\b/.test(t)) return 'maybe'
  if (/thought|through/.test(t)) return 'ring'
  if (/drink|\bhigh\b|sober|bottle|cheeks|colou?r/.test(t)) return 'bottle'
  return 'type'
}

// ---------- the people of the film (people.ts), at home in these pictures too ----------

const RED = '#e3121f', INK = '#0b0b0c'
type Act = (g: CanvasRenderingContext2D, w: number, t: number, s: number, u: number) => void
/** in a space 1000 high: `t` the song, `s` since the picture came up, `u` how far through its line */
const ACTS: Partial<Record<Scene | 'rest', Act>> = {
  crawl: (g, w, _t, s) => { const go = Math.min(s * 0.085, w * 0.6); person(g, crawl(go / 600, -0.85), w * 0.17 + go, 925, 600, INK, { cut: RED }) },
  maybe: (g, w, t) => { const k = 0.5 + 0.5 * Math.sin(t / (BEAT * 0.64)), a = alive(STAND, t); person(g, blend(a, { ...a, ha: [-27, 69], hb: [27, 69], ea: 0.7, eb: -0.7, nod: 0.22 * Math.sin(t / 900) }, smooth(k)), w / 2, 742, 235, RED, { cut: INK }) },
  hang: (g, w, t) => person(g, { ...STAND, ha: [-10 + 3 * Math.sin(t / 500), 108], hb: [10 + 3 * Math.sin(t / 500 + 0.6), 108], ea: 0.3, eb: -0.3 }, w / 2, 302, 236, RED, { cut: INK, turn: Math.PI + 0.13 * Math.sin((t / BEAT) * Math.PI / 2) }),
  fall: (g, w, t, s) => { const a = 0.5 + s / 1500, h = 330; person(g, fall(t), w * 0.44 + 70 * Math.sin(t / 1300) - (h / 2) * Math.sin(a), 275 + 40 * Math.sin(t / 900) + (h / 2) * Math.cos(a), h, RED, { cut: INK, turn: a }) },
  ring: (g, w, _t, _s, u) => { const high = Math.min(0.46 * w, 600), k = Math.min((0.8 * w) / 240, high / 140), a = Math.PI * (1.08 + 0.84 * u); person(g, walk((u * 300 * k) / 210), w / 2 + 104 * k * Math.cos(a), 300 + high / 2 + 41 * k * Math.sin(a), 210, RED, { cut: INK }) },
}
ACTS.rest = ACTS.crawl
function Cast({ scene, len, reduced, start }: { scene: Scene | 'rest'; len: number; reduced: boolean; start?: number }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const born = useRef(clock.now())
  const drawn = useRef(0)
  useFrame((t) => {
    const c = cv.current, act = ACTS[scene]
    if (!c || !act) return
    const sharp = Math.min(devicePixelRatio, 1.5), W = Math.round(c.clientWidth * sharp), H = Math.round(c.clientHeight * sharp)
    if (!W || !H || (reduced && drawn.current === W * H)) return
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
    drawn.current = W * H
    const g = c.getContext('2d')!, s = reduced ? 1400 : Math.max(0, t - (start ?? born.current))
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.scale(H / 1000, H / 1000)
    act(g, (W / H) * 1000, reduced ? 700 : t, s, clamp(s / len))
  })
  return <canvas ref={cv} className="wan-cast" aria-hidden="true" />
}

// ---------- the words, sung one by one ----------

function useSung(start: number, words: { start: number }[]) {
  // counted for these words only: the last line's count would show the next one's first words early
  const [sung, setSung] = useState({ words, n: 0 })
  const ref = useRef(sung)
  useFrame((t) => {
    let k = 0
    while (k < words.length && words[k].start <= t + 60) k++
    if (t < start) k = 0
    if (k !== ref.current.n || words !== ref.current.words) setSung((ref.current = { words, n: k }))
  })
  return sung.words === words ? sung.n : 0
}

const SPRING = { type: 'spring' as const, stiffness: 520, damping: 26, mass: 0.7 }
function Words({ words, n, reduced, size }: { words: string[]; n: number; reduced: boolean; size: (w: string, i: number) => number }) {
  return (
    <p className="wan-words">
      {words.map((w, i) => (
        <motion.span
          key={i}
          className="wan-w"
          style={{ fontSize: `min(${size(w, i)}cqh, ${(size(w, i) * 0.85).toFixed(2)}cqw)` }} // by width too, for a tall window
          initial={false}
          animate={i < n ? { opacity: 1, y: 0, scale: 1, skewX: 0 } : { opacity: 0, y: reduced ? 0 : '0.35em', scale: reduced ? 1 : 0.7, skewX: reduced ? 0 : -8 }}
          transition={reduced ? { duration: 0.12 } : SPRING}
        >
          {w}
        </motion.span>
      ))}
    </p>
  )
}

/** the longest word in a line is sung biggest, the small joining words smallest */
const sizer = (words: string[], base: number) => {
  const long = Math.max(...words.map((w) => w.length), 1)
  return (w: string) => base * (w.length <= 2 ? 0.62 : w.length === long ? 1.35 : 0.9)
}

function Dial({ spin }: { spin: number }) {
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']
  return (
    <svg className="wan-dial" viewBox="-100 -100 200 200" aria-hidden="true" style={{ transform: `rotate(${spin}deg)` }}>
      <circle r={92} className="wan-thin" />
      <circle r={52} className="wan-thin" />
      {digits.map((d, i) => {
        const a = ((120 + i * 27) * Math.PI) / 180
        return <text key={d} x={Math.cos(a) * 72} y={Math.sin(a) * 72} className="wan-digit">{d}</text>
      })}
    </svg>
  )
}

function Ring({ words }: { words: string[] }) {
  const text = `${words.join(' ')} \u00b7 `.repeat(3)
  return (
    <svg className="wan-ring" viewBox="-120 -70 240 140" aria-hidden="true">
      {[18, 14, 10, 6, 2].map((d) => <ellipse key={d} cx={0} cy={d} rx={108} ry={44} className="wan-ring-side" />)}
      <ellipse cx={0} cy={0} rx={108} ry={44} className="wan-ring-top" />
      <ellipse cx={0} cy={0} rx={48} ry={18} className="wan-ring-hole" />
      <path id="wan-ring-path" d="M -80 0 A 80 30 0 1 0 80 0 A 80 30 0 1 0 -80 0" fill="none" />
      <text className="wan-ring-text"><textPath href="#wan-ring-path">{text}</textPath></text>
    </svg>
  )
}

function SceneView({ scene, words, n, reduced, t, len, start }: { scene: Scene; words: string[]; n: number; reduced: boolean; t: number; len: number; start: number }) {
  const size = sizer(words, words.length > 6 ? 9 : 12) as (w: string, i?: number) => number
  const sung = words.slice(0, n)
  switch (scene) {
    case 'crawl':
      return (
        <>
          <div className="wan-floor" />
          <Cast scene={scene} len={len} reduced={reduced} start={start} />
          <div className="wan-top"><Words words={words} n={n} reduced={reduced} size={(w) => size(w) * 1.15} /></div>
        </>
      )
    case 'dial':
      return (
        <>
          <Dial spin={reduced ? 0 : Math.sin(t / 900) * 24 - n * 12} />
          <div className="wan-center small"><Words words={words} n={n} reduced={reduced} size={() => 7} /></div>
        </>
      )
    case 'echo': {
      const word = words.find((w) => /always/i.test(w)) ?? words[0] ?? ''
      return (
        <div className="wan-echo">
          {Array.from({ length: 9 }, (_, i) => (
            <motion.span key={i} className="wan-echo-w" initial={{ opacity: 0, y: 0 }} animate={n ? { opacity: 1 - i * 0.1, y: `${i * 0.16}em` } : { opacity: 0, y: 0 }} transition={reduced ? { duration: 0.1 } : { ...SPRING, delay: i * 0.035 }} style={{ zIndex: 9 - i }}>
              {word}
            </motion.span>
          ))}
          <p className="wan-echo-rest">{sung.filter((w) => w !== word).join(' ')}</p>
        </div>
      )
    }
    case 'maybe':
      return (
        <>
          <div className="wan-horizon" />
          <Cast scene={scene} len={len} reduced={reduced} start={start} />
          <div className="wan-stack"><Words words={words} n={n} reduced={reduced} size={(w) => (/maybe/i.test(w) ? 11 : 6.5)} /></div>
        </>
      )
    case 'hang':
      return (
        <>
          <div className="wan-tilt" />
          <Cast scene={scene} len={len} reduced={reduced} start={start} />
          <div className="wan-under"><Words words={words} n={n} reduced={reduced} size={size} /></div>
        </>
      )
    case 'fall':
      return (
        <>
          <Cast scene={scene} len={len} reduced={reduced} start={start} />
          <div className="wan-scatter"><Words words={words} n={n} reduced={reduced} size={size} /></div>
          <span className="wan-spark" aria-hidden="true">+</span>
        </>
      )
    case 'ring':
      return (
        <>
          <div className={`wan-ring-wrap${reduced ? '' : ' moving'}`}><Ring words={sung.length ? sung : words.slice(0, 1)} /></div>
          <Cast scene={scene} len={len} reduced={reduced} start={start} />
        </>
      )
    case 'bottle':
      return (
        <>
          <div className="wan-slope" />
          <svg className={`wan-bottle${reduced ? '' : ' moving'}`} viewBox="0 0 40 100" aria-hidden="true">
            <path d="M15 2h10v22c0 4 9 8 9 18v52a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V42c0-10 9-14 9-18z" className="wan-glass" />
            <path d="M6 64h28v30a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" className="wan-wine" />
          </svg>
          <div className={`wan-ball${reduced ? '' : ' moving'}`} />
          <div className="wan-top right"><Words words={words} n={n} reduced={reduced} size={size} /></div>
        </>
      )
    default:
      return (
        <>
          <div className="wan-horizon low" />
          <div className="wan-center"><Words words={words} n={n} reduced={reduced} size={size} /></div>
        </>
      )
  }
}

export default function Wanna({ lyrics, reduced }: { lyrics: Lyrics; reduced: boolean }) {
  const lines = lyrics.lines
  const idx = useActiveIndex(lines)
  const l = idx >= 0 ? lines[idx] : null
  const live = l && clock.now() < l.end + 400 ? l : null
  const words = useMemo(() => (live ? (live.words.length ? live.words.map((w) => w.text.trim()).filter(Boolean) : live.text.split(/\s+/)) : []), [live])
  const timing = useMemo(() => {
    if (!live) return []
    if (live.words.length) return live.words
    const step = Math.max(120, (live.end - live.start) / Math.max(1, words.length))
    return words.map((_, i) => ({ start: live.start + i * step }))
  }, [live, words])
  const n = useSung(live?.start ?? 0, timing)
  const [t, setT] = useState(0)
  // with reduced motion nothing moves, but a finished line still has to go
  useFrame((now) => setT(reduced ? Number(!!l && now >= l.end + 400) : Math.round(now / 40) * 40))
  const scene: Scene | 'rest' = live ? sceneFor(live.text) : 'rest'

  return (
    <div className="wanna" role="img" aria-label={live ? live.text : 'Do I Wanna Know?'}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={live ? `l${idx}` : 'rest'}
          className="wan-scene"
          data-scene={scene}
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.06 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, transition: { duration: 0.18 } }}
          transition={{ duration: reduced ? 0.15 : 0.32, ease: [0.22, 1, 0.36, 1] }}
        >
          {scene === 'rest' ? (
            <>
              <div className="wan-floor" />
              <Cast scene="rest" len={4000} reduced={reduced} />
              <p className="wan-title">Do I wanna know?</p>
            </>
          ) : (
            <SceneView scene={scene} words={words} n={n} reduced={reduced} t={t} len={live ? live.end - live.start + 400 : 4000} start={live?.start ?? 0} />
          )}
        </motion.div>
      </AnimatePresence>
      <p className="wan-credit">after hamza.isht</p>
    </div>
  )
}
