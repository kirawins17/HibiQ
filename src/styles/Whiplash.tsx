import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import '@fontsource-variable/archivo/wdth-italic.css'
import { levels } from '@/core/audio'
import { quality } from '@/core/gpu'
import { lowPower } from '@/core/screen'
import type { Line } from '@/core/lyrics/types'
import { baseVars, useFrame, type StyleProps } from './shared'
import ColourPicker from './ColourPicker'
import { WHIPLASH_SETS, climb, inks, layoutRows, riseIn, riseOut, SIZE, tokens, type Tok } from './whiplash-layout'
import './whiplash.css'

/**
 * Whiplash: lyric type that climbs a lit display. Each line is short tilted rows of one to three
 * words. The row being sung is set large on the resting line; its words shoot up into place on their
 * syllable with a vertical motion blur. When the next row starts, the rows before it climb, shrink
 * and leave over the top, and a finished line shoots off upward as the next one arrives from below.
 * The screen is tinted by the album, the words by its opposite (see `inks`). Only the entering word
 * or the leaving line carries a filter, and only for its ~300 ms.
 */
/** the rise takes ~90 ms to read; starting it this early lands the word on the syllable */
const LEAD_MS = 80
/** a finished line holds this long into a gap, then leaves so the screen breathes */
const HOLD_MS = 2500
/** the resting line, as a share of the room between the nav and the player bar */
const REST = 0.6

interface Laid { line: Line; toks: Tok[]; rows: number[][]; tilt: number[]; shift: number[]; lean: 1 | -1 }

const SET_KEY = 'hibiq.whiplash.colours'
const savedSet = () => {
  try {
    return localStorage.getItem(SET_KEY) ?? 'album'
  } catch {
    return 'album'
  }
}
const swatch = (k: { body: string; navy: string; red: string }) => `radial-gradient(circle at 50% 50%, ${k.red} 0 34%, ${k.navy} 35% 52%, ${k.body} 53%)`
/**
 * A light topographic map under the words: rings of height lines round three hills, wobbling like real
 * contours, drawn once per song (seeded by it) and only drifted after. White at low strength in an
 * overlay blend, so it lifts every colour set, dark or bright, without taking a colour of its own.
 */
function Topography({ seed }: { seed: string }) {
  const d = useMemo(() => {
    let h = 2166136261
    for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
    const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296
    const out: string[] = []
    for (let k = 0; k < 3; k++) {
      const cx = 200 + rnd() * 1200, cy = 150 + rnd() * 700, ph = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3]
      for (let ring = 1; ring <= 13; ring++) {
        const base = ring * (34 + k * 9)
        const pts: string[] = []
        for (let i = 0; i <= 72; i++) {
          const a = (i / 72) * Math.PI * 2
          const r = base * (1 + 0.16 * Math.sin(3 * a + ph[0] + ring * 0.21) + 0.09 * Math.sin(5 * a + ph[1] - ring * 0.13) + 0.05 * Math.sin(9 * a + ph[2]))
          pts.push(`${(cx + Math.cos(a) * r * 1.25).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`)
        }
        out.push(`M${pts.join('L')}Z`)
      }
    }
    return out.join('')
  }, [seed])
  return (
    <svg className="wl-topo" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

const SETS = WHIPLASH_SETS.map((s) => ({ id: s.id, name: s.name, swatch: s.sky ? `linear-gradient(150deg, ${s.sky.join(', ')})` : swatch(s.inks) }))

/** one layout per line object, so it never changes between frames */
const LAID = new WeakMap<Line, Laid & { aspect: number }>()

function lay(line: Line, aspect: number): Laid {
  const toks = tokens(line, line.index * 7919 + line.text.length)
  const rows = layoutRows(toks, aspect)
  const flip = line.index % 2 ? 1 : -1
  return {
    line, toks, rows,
    // rows lean alternately, a few degrees, and sit a touch off centre like hand-set type
    tilt: rows.map((_, i) => (i % 2 ? -1 : 1) * flip * (2 + ((line.index * 3 + i * 5) % 7) * 0.55)),
    shift: rows.map((_, i) => (((line.index * 11 + i * 7) % 9) - 4) * 0.5),
    lean: line.index % 3 === 1 ? 1 : -1,
  }
}

function Stack({ laid, refFn, out }: { laid: Laid; refFn?: (el: HTMLDivElement | null) => void; out?: boolean }) {
  const { line, toks, rows, tilt } = laid
  return (
    <div className={`wl-line${out ? ' out' : ''}`} ref={refFn} data-line={line.index}>
      <div className="wl-squash">
        {rows.map((r, i) => (
          <div key={i} className="wl-row">
            <div className="wl-words" dir="auto" style={{ rotate: `${tilt[i]}deg` }}>
              {r.map((j) => (
                <span key={j} className={`wl-w ${toks[j].role} ${toks[j].ink}${toks[j].plain ? ' plain' : ''}`} data-i={j}>
                  <span className="wl-g">{toks[j].text}</span>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function Whiplash({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const lines = lyrics.lines
  // every word in song order, for one binary search per frame
  const flat = useMemo(() => lines.flatMap((l) => l.words.filter((w) => w.text.trim()).map((w) => ({ start: w.start, end: l.end > w.end ? l.end : w.end, line: l.index }))), [lines])
  const [shown, setShown] = useState<{ cur: number; out: number }>({ cur: -1, out: -1 })
  const get = (i: number) => {
    // portrait and landscape screens stack the same line differently
    const aspect = Math.round((root.current ? root.current.clientWidth / Math.max(1, root.current.clientHeight) : 16 / 9) * 4) / 4
    let l = LAID.get(lines[i])
    if (!l || l.aspect !== aspect) LAID.set(lines[i], (l = { ...lay(lines[i], aspect), aspect }))
    return l
  }
  const root = useRef<HTMLDivElement>(null)
  const bloom = useRef<HTMLDivElement>(null)
  const live = useRef<HTMLDivElement | null>(null)
  // `ceiling`: px from the resting line up to the nav. `rowH`, `rowPx`, `ww`: measured on the real type
  const st = useRef({ cur: -1, landed: 0, at: -1, beat: -1, ceiling: 300, gap: 10, rowH: [] as number[], rowPx: [] as number[], ww: [] as number[] })
  const lean = lowPower() || quality.tier === 2
  const motion = Math.max(0.25, settings.motion)

  /** sets every row as large as its own words allow, and finds the resting line */
  const fit = () => {
    const el = live.current
    const box = root.current
    if (!el || !box) return
    const s = st.current
    const cs = getComputedStyle(box)
    const top = parseFloat(cs.paddingTop) || 0, bottom = parseFloat(cs.paddingBottom) || 0
    const W = box.clientWidth, H = Math.max(120, box.clientHeight - top - bottom)
    const rest = H * REST
    el.style.setProperty('--rest', `${(top + rest).toFixed(1)}px`)
    s.ceiling = rest
    s.gap = H * 0.015
    const most = Math.min(W * 0.165, H * 0.34) * settings.size
    const ws: number[] = []
    s.rowH = []; s.rowPx = []
    el.querySelectorAll<HTMLElement>('.wl-words').forEach((row, i) => {
      row.style.fontSize = '100px'
      // the row must also fit under the resting line, between it and the caption or the bar
      const k = Math.min((W * 0.86) / Math.max(1, row.scrollWidth), most / 100, ((H - rest) * 1.9) / Math.max(1, row.offsetHeight))
      const px = Math.max(12, 100 * k)
      row.style.fontSize = `${px.toFixed(1)}px`
      s.rowPx[i] = px
      s.rowH[i] = row.offsetHeight
      row.querySelectorAll<HTMLElement>('.wl-w').forEach((w) => void (ws[Number(w.dataset.i)] = w.offsetWidth))
    })
    // word widths at the final size, so a row can stay centred on the words sung so far
    s.ww = ws
    s.at = -1
    s.landed = -1
  }

  // lay out and fit the new line before it paints
  const [ver, setVer] = useState(0)
  useLayoutEffect(fit, [shown.cur, ver]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // a resize re-stacks the line (portrait takes more rows) and refits it
    const re = () => setVer((v) => v + 1)
    window.addEventListener('resize', re)
    document.fonts?.ready.then(re)
    return () => window.removeEventListener('resize', re)
  }, [settings.size, settings.font, settings.weight]) // eslint-disable-line react-hooks/exhaustive-deps

  /** shoots a word up into place: a fast rise, streaked along its travel, that stops dead */
  const rise = (w: HTMLElement, tok: Tok, px: number) => {
    if (reduced) {
      w.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' })
      return
    }
    const ms = 340 * motion
    // the outer box stretches K times on y while the type inside is squeezed back by 1/K, so the
    // blur (applied in the box's own space) smears only along the motion
    const K = lean ? 1 : 5
    const { outer, inner } = riseIn((root.current?.clientHeight ?? 800) * 0.34, 7 * tok.dir, K, Math.min(22, px * SIZE[tok.role] * (lean ? 0.05 : 0.1)))
    w.animate(outer, { duration: ms })
    if (K > 1) w.firstElementChild!.animate(inner, { duration: ms })
  }

  useFrame((now) => {
    const s = st.current
    const t = now + (reduced ? 30 : LEAD_MS)
    let lo = 0, hi = flat.length - 1, ans = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (flat[mid].start <= t) (ans = mid), (lo = mid + 1)
      else hi = mid - 1
    }
    const cur = ans >= 0 && t - flat[ans].end <= HOLD_MS ? flat[ans].line : -1
    if (cur !== s.cur) {
      setShown({ cur, out: s.cur })
      s.cur = cur
      return
    }
    const el = live.current
    if (el && cur >= 0) {
      const { toks, rows, shift } = get(cur)
      let n = 0
      while (n < toks.length && toks[n].start <= t) n++
      if (n !== s.landed) {
        const rowOf = (j: number) => Math.max(0, rows.findIndex((r) => r.includes(j)))
        el.querySelectorAll<HTMLElement>('.wl-w').forEach((w) => {
          const j = Number(w.dataset.i)
          const on = j < n
          if (on !== w.classList.contains('on')) {
            w.classList.toggle('on', on)
            // only words that land now rise; a seek into a line just shows what is already sung
            if (on && t - toks[j].start < 400) rise(w, toks[j], s.rowPx[rowOf(j)] ?? 60)
          }
          w.classList.toggle('ladder-cur', j === n - 1) // tests/ladder-sync.mjs reads it
        })
        s.landed = n
        const at = n ? rowOf(n - 1) : 0
        const moved = at !== s.at
        const places = climb(s.rowH, at, s.ceiling, s.gap)
        el.querySelectorAll<HTMLElement>('.wl-row').forEach((row, i) => {
          // the row stays centred on the words it has so far, as the unsung ones keep their room
          let rest = 0
          for (const j of rows[i]) if (j >= Math.max(n, rows[i][0] + 1)) rest += (s.ww[j] ?? 0) + (s.rowPx[i] ?? 0) * 0.3
          ;(row.firstElementChild as HTMLElement).style.translate = `${(rest / 2).toFixed(1)}px 0`
          if (!moved) return
          const p = places[i]
          // the first placement after a fit is where the line starts, not a move
          row.style.transition = s.at < 0 ? 'none' : ''
          row.style.transform = `translate(${i < at ? shift[i] : 0}vw, ${p.y.toFixed(1)}px) scale(${p.scale})`
          row.style.opacity = p.on ? '1' : '0'
        })
        s.at = at
      }
    }
    // the display breathes on the beat: one opacity write on a composited layer
    const b = reduced ? 0 : Math.round(levels.beat * 20) / 20
    if (b !== s.beat && bloom.current) {
      s.beat = b
      bloom.current.style.opacity = String(0.55 + b * 0.45 * Math.min(1.5, settings.glow + 0.4))
    }
  })

  /** the live stack; a line that comes back while still leaving (a seek) drops its exit */
  const keep = (el: HTMLDivElement | null) => {
    live.current = el
    if (el?.dataset.leaving) {
      delete el.dataset.leaving
      el.getAnimations({ subtree: true }).forEach((a) => a.cancel())
    }
  }

  // the finished line shoots off the top
  const outRef = (el: HTMLDivElement | null) => {
    if (!el || el.dataset.leaving) return
    el.dataset.leaving = '1'
    const sq = el.firstElementChild as HTMLElement
    const ms = 300 * motion
    const done = () => setShown((v) => (v.out === Number(el.dataset.line) ? { ...v, out: -1 } : v))
    if (reduced) {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).onfinish = done
      return
    }
    const K = lean ? 1 : 4
    const { outer, inner } = riseOut((root.current?.clientHeight ?? 800) * 0.75, 4 * get(Number(el.dataset.line)).lean, K, lean ? 0 : 9)
    el.animate(outer, { duration: ms, fill: 'forwards' }).onfinish = done
    if (K > 1) sq.animate(inner, { duration: ms, fill: 'forwards' })
  }

  const [set, setSet] = useState(savedSet)
  const album = useMemo(() => inks(palette, settings.accentSource === 'album' ? undefined : settings.accent), [palette, settings.accentSource, settings.accent])
  const chosen = WHIPLASH_SETS.find((s) => s.id === set)
  const ink = chosen?.inks ?? album
  const sky = chosen?.sky
  const vars = {
    ...baseVars(settings, palette),
    '--wl-red': ink.red,
    '--wl-wt': settings.weight,
    '--wl-navy': settings.textColor === 'auto' ? ink.navy : settings.textColor,
    '--wl-teal': ink.teal,
    '--wl-hot': ink.hot,
    '--wl-body': ink.body,
    '--wl-fall': ink.fall,
    '--wl-edge': ink.edge,
  } as CSSProperties

  return (
    <div ref={root} className={`whiplash${reduced ? ' reduced' : ''}`} style={vars}>
      <div className="wl-screen" aria-hidden="true" />
      {sky && <div key={set} className="wl-sky" style={{ '--a': sky[0], '--b': sky[1], '--c': sky[2] } as CSSProperties} aria-hidden="true" />}
      <Topography seed={track.id} />
      <div ref={bloom} className="wl-bloom" aria-hidden="true" />
      {shown.out >= 0 && shown.out !== shown.cur && lines[shown.out] && <Stack key={shown.out} laid={get(shown.out)} refFn={outRef} out />}
      {shown.cur >= 0 && lines[shown.cur] && <Stack key={shown.cur} laid={get(shown.cur)} refFn={keep} />}
      <div className="wl-vignette" aria-hidden="true" />
      <ColourPicker label="Whiplash colours" sets={[{ id: 'album', name: 'Album', swatch: swatch(album) }, ...SETS]} id={set} pick={(id) => {
        setSet(id)
        try {
          localStorage.setItem(SET_KEY, id)
        } catch {
          /* private mode: the choice lasts this session */
        }
      }} />
    </div>
  )
}
