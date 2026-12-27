import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { analyze } from '@/core/lyrics/analysis'
import type { Line } from '@/core/lyrics/types'
import { useScreen } from '@/core/screen'
import { baseVars, inGap, useActiveIndex, useFrame, type StyleProps } from './shared'
import { FILLER, impact, seeded } from './emphasis'
import { STILLS } from './caredit/stills'
import './scrawl.css'

/**
 * Scrawl: a grainy music-video edit. Marker words slam in one or two at a time over the cover,
 * posterised into a two-colour wash (red, blue, black or the album colour, each with white).
 *  - every line is a hard cut to a new crop of the photo; every section changes the colour pair
 *  - a word smears in sideways and settles with a small tilt
 *  - a section start gets one faint white flash
 * The photo is filtered once per cut and then only moved with transforms, so it stays light.
 */

interface Pair { ink: string; mid: string; hi: string }
const RED: Pair = { ink: '#c4101b', mid: '#f0503f', hi: '#fff3ec' }
const BLUE: Pair = { ink: '#1531c4', mid: '#5a82ff', hi: '#eef3ff' }
const MONO: Pair = { ink: '#0d0d10', mid: '#5c5c63', hi: '#f3f2ee' }

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const toHex = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
function lum(c: number[]) {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
}

/** the album colour as a pair: darkened until white text reads on it at 4.5:1 or better */
function albumPair(vivid: string): Pair | null {
  if (!/^#[0-9a-f]{6}$/i.test(vivid)) return null
  let c = rgb(vivid)
  if (Math.max(...c) - Math.min(...c) < 40) return null // grey covers already have the mono pair
  for (let i = 0; i < 30 && lum(c) > 0.17; i++) c = c.map((v) => v * 0.92)
  const mid = c.map((v) => v + (255 - v) * 0.35)
  const hi = c.map((v) => 243 + (v / 255) * 12)
  return { ink: toHex(c), mid: toHex(mid), hi: toHex(hi) }
}

/** photos the app already ships (credited in docs/credits.md), cut to when a song has no real cover */
const POOL = [`${import.meta.env.BASE_URL}scenes/tetons/photo.webp`, ...STILLS.map((s) => s.src)]

const hash = (s: string) => Array.from(s).reduce((a, ch) => (Math.imul(a, 31) + ch.charCodeAt(0)) | 0, 7) >>> 0

/** a channel of the duotone: dark, dark, mid, light, light, so the photo posterises into flat shapes */
const table = (p: Pair, ch: number) => [p.ink, p.ink, p.mid, p.hi, p.hi].map((h) => (rgb(h)[ch] / 255).toFixed(3)).join(' ')

interface Shot { id: number; pair: Pair; split: Pair | null; s: number; ox: number; oy: number; flip: boolean; seed: number; src: string; cover: boolean }
interface Card { line: number; from: number; to: number; rows: number[][] }

/** the words a line shows together: a filler word rides with the word after it; short lines may stack whole */
function cardsFor(l: Line, r: () => number): Card[] {
  const ws = l.words
  if (!ws.length) return []
  if (ws.length <= 6 && l.text.length <= 30 && ws.length >= 3 && r() < 0.35) {
    const rows: number[][] = [[]]
    const per = Math.ceil(l.text.length / (l.text.length > 16 ? 3 : 2))
    let n = 0
    ws.forEach((w, j) => {
      if (n > 0 && n + w.text.length > per && rows.length < 3) (rows.push([]), (n = 0))
      rows[rows.length - 1].push(j)
      n += w.text.length + 1
    })
    return [{ line: l.index, from: 0, to: ws.length - 1, rows }]
  }
  const out: Card[] = []
  let cur: number[] = []
  ws.forEach((w, j) => {
    cur.push(j)
    const bare = w.text.replace(/[^\p{L}\p{N}']/gu, '').toLowerCase()
    const last = j === ws.length - 1
    if (last || !FILLER.has(bare) || cur.length >= 2) {
      const twoRows = cur.length === 2 && cur.every((k) => ws[k].text.length >= 4)
      out.push({ line: l.index, from: cur[0], to: cur[cur.length - 1], rows: twoRows ? cur.map((k) => [k]) : [cur] })
      cur = []
    }
  })
  return out
}

/**
 * The scrawl, as the reel letters it ("CloSER", "hotEl", "moVED to thE City"): E, R, S, D, V and K
 * stand as capitals inside a small-letter word, and now and then a short word is all capitals.
 */
function scrawlCase(text: string, r: () => number) {
  const v = r()
  if (text.length <= 4 && v < 0.3) return text.toUpperCase()
  return [...text].map((c) => (/[ersdvk]/.test(c) && r() < 0.8 ? c.toUpperCase() : c)).join('')
}

const GRAIN = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -.55"/></filter><rect width="180" height="180" filter="url(#n)"/></svg>')}")`

function Photo({ shot, onFail, fid, W, H, reduced, dur, half }: { shot: Shot; onFail: () => void; fid: string; W: number; H: number; reduced: boolean; dur: number; half?: boolean }) {
  const crop = useRef<HTMLDivElement>(null)
  const p = half && shot.split ? shot.split : shot.pair
  // the photo rasters at no more than ~900 px and the compositor scales it up: the posterise hides it
  const k = Math.min(1, 900 / Math.max(W, H))
  const at = (s: number) => {
    const tx = -(s - 1) * W * shot.ox + (shot.flip ? W * s : 0)
    const ty = -(s - 1) * H * shot.oy
    return `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${((shot.flip ? -1 : 1) * s) / k}, ${s / k})`
  }
  useLayoutEffect(() => {
    const el = crop.current
    if (!el) return
    el.style.transform = at(shot.s)
    if (reduced) return
    // the slow push-in a held shot gets, moved by the compositor only
    const a = el.animate([{ transform: at(shot.s) }, { transform: at(shot.s * 1.06) }], { duration: Math.max(1200, dur), easing: 'cubic-bezier(.3,0,.6,1)', fill: 'forwards' })
    return () => a.cancel()
  }, [shot, W, H, reduced, dur])
  const id = `${fid}${half ? 'b' : 'a'}`
  return (
    <div className={`sc-half ${half ? 'right' : ''}`} style={{ '--ink': p.ink } as React.CSSProperties}>
      <div ref={crop} className="sc-crop" style={{ width: W * k, height: H * k }}>
        <svg width="100%" height="100%" aria-hidden="true">
          <filter id={id} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
            {/* the photo as grey, roughed up with a little smoke so flat areas still break into shapes */}
            <feTurbulence type="fractalNoise" baseFrequency={`${(0.004 + (shot.seed % 5) * 0.001) / k} ${(0.007 + (shot.seed % 7) * 0.0012) / k}`} numOctaves={3} seed={shot.seed % 997} result="noise" />
            <feColorMatrix in="noise" type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1" result="smoke" />
            <feColorMatrix in="SourceGraphic" type="matrix" values="0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0 0 0 0 1" result="photo" />
            <feComposite in="photo" in2="smoke" operator="arithmetic" k1="0" k2="0.9" k3="0.3" k4="-0.12" />
            <feGaussianBlur stdDeviation={0.7} />
            <feComponentTransfer>
              <feFuncR type="linear" slope="1.7" intercept="-0.22" />
              <feFuncG type="linear" slope="1.7" intercept="-0.22" />
              <feFuncB type="linear" slope="1.7" intercept="-0.22" />
            </feComponentTransfer>
            <feComponentTransfer>
              <feFuncR type="discrete" tableValues={table(p, 0)} />
              <feFuncG type="discrete" tableValues={table(p, 1)} />
              <feFuncB type="discrete" tableValues={table(p, 2)} />
            </feComponentTransfer>
          </filter>
          <image href={shot.src} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" filter={`url(#${id})`} onError={onFail} />
        </svg>
      </div>
      <div className="sc-scrim" />
    </div>
  )
}

export default function Scrawl({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const { w: W, h: H } = useScreen()
  const fid = 'scf' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const [artFailed, setArtFailed] = useState(false)
  // the app's generated cover (a plain gradient) posterises to one blob, so it counts as no photo
  const cover = track.artUrl && !artFailed && !track.artUrl.startsWith('data:image/svg') ? track.artUrl : null
  const seed = useMemo(() => hash(track.id || track.title || 'scrawl'), [track.id, track.title])

  const plan = useMemo(() => {
    const cues = analyze(lyrics)
    const pairs = [RED, BLUE, MONO, albumPair(palette.vivid)].filter((p): p is Pair => !!p)
    // colour pair per section, from the track: the same song always cuts to the same colours
    const pairOf: Pair[] = []
    const secOf: number[] = []
    let sec = -1
    let last = -1
    lines.forEach((_, i) => {
      // a section always cuts to a new pair; inside a long section about one line in four does too
      const fresh = i === 0 || cues[i]?.sectionStart
      if (fresh) sec++
      if (fresh || seeded(seed + i * 4241)() < 0.25) {
        const r = seeded(seed + sec * 7919 + (fresh ? 0 : i))
        let pick = Math.floor(r() * pairs.length)
        if (pick === last) pick = (pick + 1) % pairs.length
        last = pick
      }
      secOf[i] = sec
      pairOf[i] = pairs[last]
    })
    const cards = lines.map((l) => cardsFor(l, seeded(seed ^ (l.index * 2654435761))))
    const shown = lines.map((l) => {
      const r = seeded(seed + l.index * 104729)
      return l.words.map((w) => scrawlCase(w.text, r))
    })
    return { cues, pairs, pairOf, secOf, cards, shown }
  }, [lyrics, lines, seed, palette.vivid])

  // the shot: a new crop on every line (one per section when motion is reduced)
  const shotKey = active < 0 ? -1 : reduced ? plan.secOf[active] : active
  const shot = useMemo<Shot>(() => {
    const r = seeded(seed + shotKey * 31337 + 11)
    const i = Math.max(0, active)
    const pair = plan.pairOf[i] ?? RED
    const others = plan.pairs.filter((p) => p !== pair)
    const split = !reduced && plan.cues[i]?.chorus && r() < 0.2 && others.length ? others[Math.floor(r() * others.length)] : null
    const s = 1.05 + r() * 0.75
    const src = cover ?? POOL[seeded(seed + shotKey * 9973)() * POOL.length | 0]
    return { id: shotKey, pair, split, s, ox: r(), oy: r(), flip: r() < 0.3, seed: (seed + plan.secOf[i] * 13) >>> 0, src, cover: !!cover }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shotKey, plan, seed, reduced, cover])
  const line = active >= 0 ? lines[active] : null
  const shotDur = line ? (reduced ? 0 : Math.max(800, line.end - line.start + 600)) : 4000

  // the previous shot stays under the new one only while motion is reduced (a crossfade, not a cut)
  const [under, setUnder] = useState<Shot | null>(null)
  const prevShot = useRef<Shot | null>(null)
  useLayoutEffect(() => {
    if (reduced && prevShot.current && prevShot.current.id !== shot.id) setUnder(prevShot.current)
    prevShot.current = shot
  }, [shot, reduced])

  const [card, setCard] = useState<Card | null>(null)
  const [hidden, setHidden] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const flash = useRef<HTMLDivElement>(null)
  const cardEl = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const f = useRef({ card: '', shown: -1, line: -2, flashAt: -1e9 })

  useFrame((t) => {
    const st = f.current
    const l = lines[active]
    const gap = inGap(lines, active, t)
    if (gap !== hidden) setHidden(gap)
    if (active !== st.line) {
      st.line = active
      // a section start comes in overexposed and settles, as the reel's cuts do: never more than one in three seconds
      if (l && plan.cues[active]?.sectionStart && !reduced && t - st.flashAt > 3000) {
        st.flashAt = t
        flash.current?.animate([{ opacity: 0.5 }, { opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.2,.7,.3,1)' })
      }
    }
    if (!l) return
    const cs = plan.cards[active]
    let ci = 0
    cs.forEach((c, i) => t >= l.words[c.from].start - 40 && (ci = i))
    const c = cs[ci]
    if (!c) return
    const key = `${active}:${ci}`
    if (key !== st.card) {
      st.card = key
      st.shown = -1
      setCard(c)
      return
    }
    // words of the card arrive in time; each new one smears in
    const el = cardEl.current
    if (!el) return
    let newest = -1
    for (let j = c.from; j <= c.to; j++) if (t >= l.words[j].start - 40) newest = j
    if (newest <= st.shown) return
    const spans = el.querySelectorAll<HTMLElement>('.sc-w')
    el.classList.add('lit')
    for (let j = Math.max(c.from, st.shown + 1); j <= newest; j++) {
      const w = spans[j - c.from]
      if (!w) continue
      w.classList.add('on')
      if (reduced) continue
      const dir = (j + active) % 2 ? 1 : -1
      const ms = 170 * settings.motion
      w.animate(
        [
          { transform: `translateX(${-dir * 0.7}em) skewX(${dir * 22}deg) scaleX(1.45)`, filter: 'blur(5px)', opacity: 0.45 },
          { transform: `translateX(${dir * 0.04}em) skewX(${-dir * 4}deg) scaleX(1.04)`, filter: 'blur(1.5px)', opacity: 1, offset: 0.55 },
          { transform: 'none', filter: 'none', opacity: 1 },
        ],
        { duration: ms, easing: 'cubic-bezier(.15,.9,.25,1)' },
      )
      // the streak behind it: stretched, soft copies trailing the way it came from
      w.querySelectorAll<HTMLElement>('.sc-ghost').forEach((g, n) =>
        g.animate(
          [
            { transform: `translateX(${-dir * (0.5 + n * 0.45)}em) scaleX(${2.2 - n * 0.3})`, filter: 'blur(4px)', opacity: 0.5 - n * 0.12 },
            { transform: `translateX(${-dir * (0.15 + n * 0.2)}em) scaleX(1.2)`, filter: 'blur(2px)', opacity: 0 },
          ],
          { duration: ms * 1.5, easing: 'ease-out' },
        ),
      )
    }
    st.shown = newest
  })

  // size the card to the safe box between the nav and the player bar
  const look = useMemo(() => {
    if (!card) return null
    const l = lines[card.line]
    const r = seeded(seed + card.line * 613 + card.from * 17)
    const cue = plan.cues[card.line]
    const words = plan.shown[card.line]
    const maxChars = Math.max(...card.rows.map((row) => row.reduce((n, j) => n + words[j].length + 1, -1)))
    const one = card.from === card.to
    const k = one ? Math.min(1.2, Math.max(0.85, impact(l.words[card.from].text, card.from, l.words.length, cue?.hero === card.from, !!cue?.chorus) * 0.75)) : 1
    const size = Math.min(H * 0.42, (W * 0.88) / Math.max(2.4, maxChars * 0.46), (H * 0.7) / card.rows.length / 1.05) * k * Math.min(1.3, settings.size)
    return {
      size,
      tilt: (r() - 0.5) * 7,
      dx: (r() - 0.5) * 8,
      dy: (r() - 0.5) * 8,
      tilts: l.words.map(() => (r() - 0.5) * 6),
      drift: 1 + 0.035 + r() * 0.03,
      until: (lines[card.line].words[card.to + 1]?.start ?? lines[card.line].end) - l.words[card.from].start,
    }
  }, [card, lines, plan, seed, W, H, settings.size])

  useLayoutEffect(() => {
    const el = cardEl.current
    const b = box.current
    if (!el || !b || !look) return
    const refit = () => {
      let fit = 1
      el.style.setProperty('--fit', '1')
      // the room it really takes: tilted, nudged off centre and at the end of its slow push-in
      const a0 = (Math.abs(look.tilt) * Math.PI) / 180
      for (let i = 0; i < 5; i++) {
        const w = el.offsetWidth
        const h = el.offsetHeight
        const over = Math.max(
          ((w * Math.cos(a0) + h * Math.sin(a0)) * look.drift + (2 * Math.abs(look.dx) * w) / 100) / b.clientWidth,
          ((h * Math.cos(a0) + w * Math.sin(a0)) * look.drift + (2 * Math.abs(look.dy) * h) / 100) / b.clientHeight,
        )
        if (over <= 1) break
        fit *= Math.max(0.3, 1 / over) * 0.99
        el.style.setProperty('--fit', fit.toFixed(3))
      }
    }
    refit()
    // the box shrinks when a caption or a bigger player takes some of its room
    const ro = new ResizeObserver(refit)
    ro.observe(b)
    if (reduced) return () => ro.disconnect()
    const a = el.animate([{ transform: `translate(${look.dx}%, ${look.dy}%) rotate(${look.tilt}deg) scale(1)` }, { transform: `translate(${look.dx}%, ${look.dy}%) rotate(${look.tilt}deg) scale(${look.drift})` }], {
      duration: Math.max(900, look.until + 400),
      easing: 'cubic-bezier(.2,.6,.4,1)',
      fill: 'forwards',
    })
    return () => (ro.disconnect(), a.cancel())
  }, [look, reduced])

  const l = card ? lines[card.line] : null
  const words = card ? plan.shown[card.line] : []
  const label = l && card ? l.words.slice(card.from, card.to + 1).map((w) => w.text).join(' ') : ''

  return (
    <div ref={root} className={`scrawl ${reduced ? 'reduced' : ''}`} style={{ ...baseVars(settings, palette), textAlign: 'center' }}>
      {under && reduced && (
        <div key={`u${under.id}`} className="sc-shot">
          <Photo shot={under} onFail={() => setArtFailed(true)} fid={`${fid}u`} W={W} H={H} reduced dur={0} />
        </div>
      )}
      <div key={shot.id} className={`sc-shot ${reduced ? 'fade' : ''}`} onAnimationEnd={() => setUnder(null)}>
        <Photo shot={shot} onFail={() => setArtFailed(true)} fid={fid} W={W} H={H} reduced={reduced} dur={shotDur} />
        {shot.split && <Photo shot={shot} onFail={() => setArtFailed(true)} fid={fid} W={W} H={H} reduced={reduced} dur={shotDur} half />}
      </div>
      {!reduced && <div className="sc-grain" style={{ backgroundImage: GRAIN }} aria-hidden="true" />}
      <div ref={box} className="sc-box">
        {card && look && l && (
          <div
            ref={cardEl}
            key={`${card.line}:${card.from}`}
            className={`sc-card ${hidden ? 'gone' : ''} ${/[^\p{Script=Latin}\p{Script=Common}]/u.test(label) ? 'tall' : ''}`}
            role="text"
            aria-label={label}
            style={{ fontSize: `calc(${look.size.toFixed(1)}px * var(--fit, 1))`, transform: `translate(${look.dx}%, ${look.dy}%) rotate(${look.tilt}deg)`, '--ink': shot.pair.ink } as React.CSSProperties}
          >
            {card.rows.map((row, ri) => (
              <div key={ri} className="sc-row" dir="auto" aria-hidden="true">
                {row.map((j) => (
                  <span key={j} className="sc-w" style={{ rotate: `${look.tilts[j].toFixed(2)}deg` }}>
                    {words[j]}
                    {!reduced && <span className="sc-ghost">{words[j]}</span>}
                    {!reduced && <span className="sc-ghost">{words[j]}</span>}
                    {!reduced && <span className="sc-ghost">{words[j]}</span>}
                  </span>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <div ref={flash} className="sc-flash" aria-hidden="true" />
    </div>
  )
}
