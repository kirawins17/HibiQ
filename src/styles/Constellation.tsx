import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { levels } from '@/core/audio'
import { analyze } from '@/core/lyrics/analysis'
import { useCalm } from '@/core/calm'
import { onQuality, quality } from '@/core/gpu'
import { parseHex } from '@/core/palette'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import { DEFAULT_INSETS, fieldSky, layoutSky, mulberry32, skyPoint, starShade, webOf, type Insets, type Star } from './constellationSky'
import StarWater, { type Drop } from './StarWater'
import './constellation.css'

/**
 * Constellation: every sung WORD becomes a star. The sky is laid out from a seed taken from the lyrics
 * (the same song always draws the same sky), with blue-noise placement, a long tail of word sizes and a
 * shade of its own for every star. Each line's words land as stars joined in the order they are sung, each
 * written beside its star as it is sung. Finished lines never go dark: their stars keep twinkling on their
 * own phases and now and then glitter, dimmer than the line being sung so the past still reads as past. Words are
 * written clear of the two bars; a finished figure then opens out into the whole sky, which runs off every edge.
 *
 * Under it lies the album cover in clear water (StarWater.tsx): each word sung drops a ripple and clears the blur round
 * its star. The stars have the colours real stars have, blue and white to gold and rose, leaning on the album's.
 */

const SPRITE = 64
const OPEN = 2600 // ms a finished figure takes to open out into the whole sky
const TWINKLE = 48 // dust motes that twinkle live; the rest are painted once
const sprites = new Map<string, HTMLCanvasElement>()
/** a soft round glow in one tint, drawn once and stamped per star (bucketed to 12 levels per channel) */
function glow(rgb: number[]) {
  const q = rgb.map((v) => Math.min(255, Math.round(v / 12) * 12))
  const key = q.join(',')
  let c = sprites.get(key)
  if (!c) {
    c = document.createElement('canvas')
    c.width = c.height = SPRITE
    const g = c.getContext('2d')!
    const h = SPRITE / 2
    const grd = g.createRadialGradient(h, h, 0, h, h, h)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.16, `rgba(${q},0.85)`)
    grd.addColorStop(0.45, `rgba(${q},0.2)`)
    grd.addColorStop(1, `rgba(${q},0)`)
    g.fillStyle = grd
    g.fillRect(0, 0, SPRITE, SPRITE)
    sprites.set(key, c)
  }
  return c
}

/** the strips the top bar and the player bar take, from the same CSS variables every style uses */
const readInsets = (): Insets => {
  const css = getComputedStyle(document.documentElement)
  const px = (name: string, or: number) => parseFloat(css.getPropertyValue(name)) || or
  return { ...DEFAULT_INSETS, top: px('--top-safe', DEFAULT_INSETS.top), bottom: px('--bar-safe', DEFAULT_INSETS.bottom) }
}
const measure = () => ({ w: innerWidth, h: innerHeight, inset: readInsets() })

export default function Constellation({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const lite = useCalm((c) => c.on)
  const art = settings.artBackdrop ? track.artUrl : undefined
  const drops = useRef<Drop[]>([])
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const cues = useMemo(() => analyze(lyrics), [lyrics])
  const canvas = useRef<HTMLCanvasElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [win, setWin] = useState(measure)
  // a song in another language has its caption (one row or two) over the player bar: no word is written there
  const caption = useMemo(() => {
    const rows = +lines.some((l) => /(?!\p{Script=Latin})\p{L}/u.test(l.text)) + +lines.some((l) => l.translation)
    return rows ? 40 + rows * 28 : 0 // the English may wrap onto a second row
  }, [lines])
  const vp = useMemo(() => ({ ...win, inset: { ...win.inset, bottom: win.inset.bottom + caption } }), [win, caption])

  useEffect(() => {
    let id = 0
    const on = () => {
      clearTimeout(id)
      id = window.setTimeout(() => setWin(measure()), 150)
    }
    addEventListener('resize', on)
    return () => (clearTimeout(id), removeEventListener('resize', on))
  }, [])

  const basePx = Math.min(42, Math.max(16, vp.w * 0.017)) * settings.size
  const seed = useMemo(() => lines.map((l) => l.text).join('\n'), [lines])
  const figures = useMemo<Star[][]>(
    () => layoutSky(lines.map((l) => l.words), lines.map((_, i) => cues[i]?.hero ?? -1), seed, vp, basePx, vp.inset),
    [lines, cues, seed, vp, basePx],
  )
  const rest = useMemo(() => figures.map((f) => f.map((st) => skyPoint(st, vp, vp.inset))), [figures, vp])
  const field = useMemo(() => fieldSky(seed, vp), [seed, vp])
  const webs = useMemo(() => figures.map((f) => webOf(f, vp)), [figures, vp])
  // each star's own shade, derived from the album's two accents
  const [shades, fieldShades] = useMemo(() => {
    const a = parseHex(palette.vivid)
    const b = parseHex(palette.vivid2)
    return [figures.map((f) => f.map((st) => starShade(a, b, st))), field.map((st) => starShade(a, b, st))]
  }, [figures, field, palette.vivid, palette.vivid2])

  // background dust of tiny stars
  const dust = useMemo(() => {
    const rnd = mulberry32(9157)
    return Array.from({ length: 260 }, () => ({ x: rnd(), y: rnd(), r: rnd() ** 3 * 1.4 + 0.3, p: rnd() * 6.28 }))
  }, [])

  // the still dust is painted once per size; only a few motes twinkle live
  const still = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const c = canvas.current!
    const fit = () => {
      const dpr = Math.min(quality.dpr(), 2)
      c.width = innerWidth * dpr
      c.height = innerHeight * dpr
      const o = (still.current ??= document.createElement('canvas'))
      o.width = c.width
      o.height = c.height
      const g = o.getContext('2d')!
      g.fillStyle = '#fff'
      g.globalAlpha = 0.3
      for (let i = TWINKLE; i < dust.length; i++) g.fillRect(dust[i].x * o.width, dust[i].y * o.height, dust[i].r * dpr, dust[i].r * dpr)
      g.globalAlpha = 0.07
      g.strokeStyle = '#fff'
      g.lineWidth = 0.8 * dpr
      g.beginPath()
      for (const a of field) for (const k of a.to) (g.moveTo(a.x * o.width, a.y * o.height), g.lineTo(field[k].x * o.width, field[k].y * o.height))
      g.stroke()
      // clouds of far light in the stars' own colours; with a cover the water is the sky, and they stay out of its way
      const cloud = mulberry32(field.length * 7919 + 13)
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 7; i++) {
        const x = cloud() * o.width, y = cloud() * o.height, r = (0.2 + cloud() * 0.22) * Math.max(o.width, o.height)
        const fog = g.createRadialGradient(x, y, 0, x, y, r), rgb = fieldShades[Math.floor(cloud() * fieldShades.length)]
        fog.addColorStop(0, `rgb(${rgb})`)
        fog.addColorStop(0.5, `rgb(${rgb} / .35)`.replace(/,/g, ' '))
        fog.addColorStop(1, `rgb(${rgb} / 0)`.replace(/,/g, ' '))
        g.globalAlpha = art ? 0.05 : 0.15
        g.fillStyle = fog
        g.fillRect(x - r, y - r, r * 2, r * 2)
      }
      // the brightest far stars carry the four points a lens gives them
      g.lineWidth = 0.9 * dpr
      field.forEach((st, i) => {
        if (st.s < 0.8) return
        const L = 15 * st.s * dpr, x = st.x * o.width, y = st.y * o.height
        for (const [dx, dy] of [[L, 0], [0, L * 1.3]]) {
          const ray = g.createLinearGradient(x - dx, y - dy, x + dx, y + dy)
          ray.addColorStop(0, 'transparent')
          ray.addColorStop(0.5, `rgb(${fieldShades[i]})`)
          ray.addColorStop(1, 'transparent')
          g.globalAlpha = 0.7
          g.strokeStyle = ray
          g.beginPath()
          g.moveTo(x - dx, y - dy)
          g.lineTo(x + dx, y + dy)
          g.stroke()
        }
      })
      g.globalCompositeOperation = 'source-over'
    }
    fit()
    addEventListener('resize', fit)
    const off = onQuality(fit)
    return () => (removeEventListener('resize', fit), off())
  }, [dust, field, fieldShades, art])

  // which word dropped last, and the clearings: a new line's open one by one while the old line's close
  const fell = useRef({ line: -1, word: -1, last: 0 })
  // every word keeps its clearing in the blur; only the line's biggest word sends out a ring
  const wet = (lit: number) => {
    const f = fell.current, now = performance.now(), d = drops.current
    const step = Math.min(0.1, (now - f.last) / 1000)
    f.last = now
    if (f.line !== active || lit < f.word) (f.line = active), (f.word = -1), (kept.current = d.length)
    for (; f.word < lit; f.word++) {
      const st = figures[active][f.word + 1]
      if (st) d.push({ x: st.x, y: st.y, at: now, k: 0.01, ring: f.word + 1 === cues[active]?.hero ? 0.55 : 0 })
    }
    d.forEach((o, i) => (o.k = i < kept.current ? o.k - step * 0.9 : Math.min(1, o.k + step * 3)))
    while (d.length && d[0].k <= 0) (d.shift(), kept.current--)
    if (d.length > 16) (d.splice(0, d.length - 16), (kept.current = Math.max(0, kept.current - 1)))
  }
  const kept = useRef(0)
  // the far stars and the lines long sung: they only twinkle, so their sheet is painted a few times a second, not every frame
  const far = useRef<{ c: HTMLCanvasElement; at: number; line: number; of: unknown } | null>(null)

  useFrame((t) => {
    const c = canvas.current
    if (!c) return
    const front = c.getContext('2d')!
    let g = front
    const W = c.width, H = c.height, s = W / innerWidth
    const sec = t / 1000
    const stamp = (st: Pick<Star, 'x' | 'y'>, rgb: number[], r: number, a: number) => {
      const d = r * 14
      g.globalAlpha = Math.min(1, a)
      g.drawImage(glow(rgb), st.x * W - d / 2, st.y * H - d / 2, d, d)
    }
    const fieldNow = () => field.forEach((st, i) => stamp(st, fieldShades[i], 2.1 * Math.sqrt(st.s) * s, 0.72 * (reduced ? 0.85 : 0.75 + 0.25 * Math.sin(sec * st.rate + st.phase))))
    // a thread takes the colour of the star at each of its ends
    const thread = (a: Pick<Star, 'x' | 'y'>, b: Pick<Star, 'x' | 'y'>, ca: number[], cb: number[], p = 1) => {
      const x = a.x * W, y = a.y * H, X = b.x * W, Y = b.y * H
      const ink = g.createLinearGradient(x, y, X, Y)
      ink.addColorStop(0, `rgb(${ca})`)
      ink.addColorStop(1, `rgb(${cb})`)
      g.strokeStyle = ink
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + (X - x) * p, y + (Y - y) * p)
      g.stroke()
    }
    const glitter = (st: Star, rgb: number[], k: number) => {
      const u = (sec + st.go) % st.gp
      if (u > 0.5) return
      const e = Math.sin((u / 0.5) * Math.PI) ** 2 * k
      const L = (7 + 9 * Math.sqrt(st.s)) * s * e
      g.globalAlpha = 0.9 * e
      g.strokeStyle = `rgb(${Math.min(255, rgb[0] + 60)},${Math.min(255, rgb[1] + 60)},${Math.min(255, rgb[2] + 60)})`
      g.lineWidth = 1 * s
      g.beginPath()
      g.moveTo(st.x * W - L, st.y * H)
      g.lineTo(st.x * W + L, st.y * H)
      g.moveTo(st.x * W, st.y * H - L)
      g.lineTo(st.x * W, st.y * H + L)
      g.stroke()
    }
    // finished lines: threads fade with age to a faint floor; the stars never go out, they twinkle and glitter
    const past = (i: number) => {
      const age = active - i
      // just finished: still opening out from where it was sung to its place in the sky
      const u = reduced || age > 2 ? 1 : Math.min(1, Math.max(0, (t - lines[i + 1].start) / OPEN))
      const k = u * u * (3 - 2 * u)
      const fig = figures[i].map((st, j) => ({ ...st, x: st.x + (rest[i][j].x - st.x) * k, y: st.y + (rest[i][j].y - st.y) * k }))
      if (age <= 6) {
        g.globalAlpha = Math.max(0.03, 0.12 - age * 0.015)
        g.strokeStyle = '#fff'
        g.lineWidth = 0.8 * s
        g.beginPath()
        fig.forEach((st, j) => (j ? g.lineTo(st.x * W, st.y * H) : g.moveTo(st.x * W, st.y * H)))
        g.stroke()
      }
      const base = Math.max(0.34, 0.6 - age * 0.012)
      const sh = shades[i]
      fig.forEach((st, j) => {
        const tw = reduced ? 1 : 0.72 + 0.28 * Math.sin(sec * st.rate + st.phase)
        stamp(st, sh[j], 2.3 * Math.sqrt(st.s) * s, Math.min(1, base * 1.25) * tw)
        if (!reduced && quality.tier < 2) glitter(st, sh[j], 0.8)
      })
    }
    const sheet = (far.current ??= { c: document.createElement('canvas'), at: -1e9, line: -1, of: null })
    const now = performance.now(), size = sheet.c.width !== W || sheet.c.height !== H
    if (size || sheet.line !== active || sheet.of !== shades || now - sheet.at > (quality.tier < 2 ? 30 : 64)) {
      if (size) (sheet.c.width = W), (sheet.c.height = H)
      Object.assign(sheet, { at: now, line: active, of: shades })
      g = sheet.c.getContext('2d')!
      g.globalAlpha = 1
      g.clearRect(0, 0, W, H)
      if (still.current) g.drawImage(still.current, 0, 0)
      g.fillStyle = '#fff'
      for (let i = 0; i < TWINKLE; i++) {
        const d = dust[i]
        g.globalAlpha = 0.25 + (reduced ? 0.2 : 0.2 * Math.sin(t / 900 + d.p))
        g.fillRect(d.x * W, d.y * H, d.r * s, d.r * s)
      }
      fieldNow()
      for (let i = 0; i < active - 2 && i < figures.length; i++) past(i)
      g = front
    }
    g.globalAlpha = 1
    g.clearRect(0, 0, W, H)
    g.drawImage(sheet.c, 0, 0)
    for (let i = Math.max(0, active - 2); i < active && i < figures.length; i++) past(i)
    // the current line: stars appear word by word, the thread draws itself to each new star
    const line = lines[active]
    const fig = figures[active]
    if (!line || !fig) return
    let lit = -1
    line.words.forEach((w, j) => t >= w.start && (lit = j))
    if (art) wet(lit)
    const hue = shades[active]
    for (let j = 1; j <= lit && j < fig.length; j++) {
      const p = j === lit ? Math.min(1, (t - line.words[j].start) / 260) : 1
      g.globalAlpha = 0.85
      g.lineWidth = 1.5 * s
      thread(fig[j - 1], fig[j], hue[j - 1], hue[j], p)
      // and a finer one to the nearest star before that, which closes the figure into a web
      const k = webs[active][j]
      if (k < 0) continue
      g.globalAlpha = 0.34
      g.lineWidth = 0.9 * s
      thread(fig[j], fig[k], hue[j], hue[k], j === lit ? Math.min(1, Math.max(0, (t - line.words[j].start - 160) / 420)) : 1)
    }
    for (let j = 0; j <= lit && j < fig.length; j++) {
      const st = fig[j]
      const newest = j === lit
      const age = (t - line.words[j].start) / 1000
      const flare = newest && !reduced ? Math.max(0, 1 - age * 2.5) : 0
      const tw = reduced ? 1 : 0.85 + 0.15 * Math.sin(sec * st.rate * 1.4 + st.phase)
      const r = (2.6 + flare * 2.4 + (newest ? levels.beat * 1.6 : 0)) * Math.sqrt(st.s) * s
      stamp(st, hue[j], r, tw)
      if (newest) {
        // the word being sung wears a ring and a cross, which close in on its star as it lands
        const inn = reduced ? 1 : 1 - (1 - Math.min(1, age / 0.42)) ** 3
        const R = (11 + 5 * Math.sqrt(st.s)) * s * (2.1 - 1.1 * inn) * (1 + (reduced ? 0 : levels.beat * 0.07))
        const x = st.x * W, y = st.y * H, L = R * 1.65
        g.globalAlpha = 0.9 * inn
        g.strokeStyle = `rgb(${hue[j].map((v) => Math.round(v + (255 - v) * 0.45))})`
        g.lineWidth = 1.2 * s
        g.beginPath()
        g.arc(x, y, R, 0, 6.2832)
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          g.moveTo(x + dx * R * 0.34, y + dy * R * 0.34)
          g.lineTo(x + dx * L, y + dy * L)
        }
        g.stroke()
      } else if (!reduced) glitter(st, shades[active][j], 1)
    }
    g.globalAlpha = 1
    // query the live line by its key: the exiting line's element must not be the one we update
    const spans = root.current?.querySelectorAll<HTMLElement>(`.const-words[data-line="${active}"] .cw`)
    line.words.forEach((w, j) => spans?.[j]?.classList.toggle('on', t >= w.start))
  })

  const line = lines[active]
  const fig = figures[active]
  return (
    <div ref={root} className="constellation" data-water={art ? '' : undefined} style={baseVars(settings, palette)}>
      {art && <StarWater art={art} drops={drops} still={reduced || lite} />}
      <canvas ref={canvas} className="const-canvas" aria-hidden="true" />
      <AnimatePresence>
        {line && fig && (
          <motion.div
            key={active}
            data-line={active}
            className="const-words"
            aria-label={line.text}
            exit={{ opacity: 0, filter: reduced ? 'none' : 'blur(10px)', transition: { duration: 0.7 } }}
          >
            {line.words.map((w, j) => {
              const st = fig[j]
              if (!st) return null
              const gap = 10 + 3 * st.s
              return (
                <span
                  key={j}
                  className={`cw ${j === cues[active]?.hero ? 'hero' : ''}`}
                  style={{
                    left: `${st.x * 100}%`,
                    top: `${st.y * 100}%`,
                    fontSize: basePx * st.s,
                    translate: st.left ? `calc(-100% - ${gap}px) -50%` : `${gap}px -50%`,
                    '--c': `rgb(${shades[active][j]})`,
                  } as React.CSSProperties}
                >
                  {w.text}
                </span>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
