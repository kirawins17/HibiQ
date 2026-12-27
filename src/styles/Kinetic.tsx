import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { levels } from '@/core/audio'
import { analyze } from '@/core/lyrics/analysis'
import { stickerArt, stickerPicker, stickersFor, warmStickers, type StickerArt } from '@/core/stickers'
import { useScreen } from '@/core/screen'
import { accentColor, baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import { seeded } from './emphasis'
import { fullScript } from './textWidth'
import { placeSticker, type Box } from './stickerPlace'
import './press.css'

/** per-play seed: the sheet is laid out differently every time the song plays */
const PLAY_SEED = Math.floor(Math.random() * 1e9)
const PLACES = ['bl', 'tl', 'br', 'mid'] as const
const STICKER_MS = 2200

/** linear-light luminance of #rrggbb */
function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const c = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * c(n >> 16) + 0.7152 * c((n >> 8) & 255) + 0.0722 * c(n & 255)
}

/**
 * The album accent as a printable spot colour: bright enough that black ink reads on it (4.5:1,
 * the chorus prints on a full spot sheet) and dark enough to show on the paper.
 */
export function spotColor(hex: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return '#ff3b14'
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  if (Math.max(...rgb) - Math.min(...rgb) < 36) return '#ff3b14' // grey covers: the house red
  const out = (k: number) => '#' + rgb.map((v) => Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1)).toString(16).padStart(2, '0')).join('')
  let k = 1
  for (let i = 0; i < 40 && lum(out(k)) < 0.22; i++) k += 0.025
  for (let i = 0; i < 40 && lum(out(k)) > 0.46; i++) k -= 0.025
  return out(k)
}

/** width in em of a run of this condensed type: `latin` per letter, a whole em for a square one */
const ems = (text: string, latin: number) => Array.from(text).reduce((n, ch) => n + (fullScript(ch) ? 1 : latin), 0)

interface Stuck { id: number; emoji: string; box: Box; rot: number }

/** the die-cut: a hard offset print shadow, an ink cut line, a paper border, then the art */
function Sticker({ art }: { art: StickerArt }) {
  const [x, y, w, h] = art.viewBox
  const pad = 10
  const html = { __html: art.body }
  return (
    <svg viewBox={`${x - pad} ${y - pad} ${w + pad * 2} ${h + pad * 2}`} className="press-art">
      <g className="halo shadow" transform="translate(3.2 3.6)" dangerouslySetInnerHTML={html} />
      <g className="halo cut" dangerouslySetInnerHTML={html} />
      <g className="halo edge" dangerouslySetInnerHTML={html} />
      <g className="art" dangerouslySetInnerHTML={html} />
    </svg>
  )
}

/**
 * CapCut edit, "Press Run": the song as a run of streetwear posters. Off-white stock, black ink, one
 * spot colour pulled from the cover and printed slightly off-register.
 *  - the sung word flips to a black block; the line's hero word prints huge and condensed
 *  - a picturable word slaps its die-cut sticker on
 *  - the chorus flips the stock: the whole sheet prints on the spot colour
 * Nothing here blurs or blends, and only transforms and opacity move, so it runs on integrated graphics.
 */
export default function Kinetic({ lyrics, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const cues = analyze(lyrics)
  const { w: W, h: H } = useScreen()
  const sheet = useRef<HTMLDivElement>(null)
  const dots = useRef<HTMLDivElement>(null)
  const band = useRef<HTMLDivElement>(null)
  const lineEl = useRef<HTMLParagraphElement>(null)
  const last = useRef({ word: -1, line: -1, beat: 0 })
  const pick = useRef(stickerPicker())
  const [sticker, setSticker] = useState<Stuck | null>(null)

  const marks = useMemo(() => lines.map((l) => l.words.map((w) => stickersFor(w.text))), [lines])
  useEffect(() => {
    pick.current = stickerPicker()
    warmStickers([...new Set(marks.flat(2))])
  }, [marks])
  useEffect(() => {
    if (!sticker) return
    const t = window.setTimeout(() => setSticker(null), STICKER_MS)
    return () => clearTimeout(t)
  }, [sticker])

  useFrame((t) => {
    const s = sheet.current
    const line = lines[active]
    if (!s || !line) return
    let newest = -1
    line.words.forEach((w, j) => t >= w.start - 40 && (newest = j))
    const f = last.current
    if (newest !== f.word || active !== f.line) {
      const ws = s.querySelectorAll<HTMLElement>(`[data-line="${active}"] .pw`)
      ws.forEach((el, j) => {
        el.classList.toggle('on', j <= newest)
        el.classList.toggle('now', j === newest)
      })
      if (active !== f.line) setSticker(null) // the last line's sticker would lie on the new words
      f.word = newest
      f.line = active
      const pool = newest >= 0 ? marks[active]?.[newest] : null
      const now = performance.now()
      // the picker rotates a word's emoji and spares a hook that repeats the same one on every line
      const emoji = pool?.length ? pick.current(pool.filter((e) => stickerArt(e)), now) : null
      if (emoji) {
        // measured once per sticker: free space beside the sung word, never over the type
        const o = s.getBoundingClientRect()
        const boxes = [...ws].map((el) => {
          const b = el.getBoundingClientRect()
          return { x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height }
        })
        const at = boxes[newest] ?? { x: W / 2, y: H / 2, w: 0, h: 0 }
        setSticker({ id: now, emoji, box: placeSticker(boxes, at, o.width, o.height, Math.min(o.width, o.height) * 0.26), rot: (Math.random() - 0.5) * 14 })
      }
      if (newest === cues[active]?.hero) hit(1)
    }
    if (levels.beat > 0.92 && f.beat <= 0.92) hit(0.5)
    f.beat = levels.beat
  })

  /** the press comes down: the sheet kicks and the dots swell, then settle */
  const hit = (k: number) => {
    if (reduced) return
    const ms = 260 * settings.motion
    sheet.current?.animate([{ transform: `translate(${-5 * k}px, ${7 * k}px) scale(${1 + 0.018 * k})` }, { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.1,.9,.2,1)' })
    dots.current?.animate([{ transform: `scale(${1 + 0.1 * k}) rotate(${-2 * k}deg)` }, { transform: 'none' }], { duration: ms * 1.8, easing: 'cubic-bezier(.1,.9,.2,1)' })
  }

  const line = active >= 0 ? lines[active] : null
  const art = sticker && stickerArt(sticker.emoji)
  const cue = cues[active]
  const spot = useMemo(() => spotColor(accentColor(settings, palette)), [settings, palette])
  const layout = useMemo(() => {
    if (!line) return null
    const r = seeded(PLAY_SEED + line.index * 7919)
    const hero = cue && cue.hero >= 0 ? ems(line.words[cue.hero].text, 0.47) : 0
    const rest = line.words.reduce((n, w, j) => (j === cue?.hero ? n : n + ems(w.text, 0.56) + 0.56), 0)
    const k = settings.size
    // sized from the line's own length, so a long line still fits in three rows
    return {
      place: PLACES[Math.floor(r() * PLACES.length)],
      base: Math.min(H * 0.125, (W * 2.3) / Math.max(8, rest)) * Math.min(1.25, k),
      hero: Math.min(H * 0.4, (W * 0.86) / Math.max(2, hero)) * Math.min(1.05, k),
      dots: [r() * 70 - 5, r() * 60 - 10],
    }
  }, [line, cue, W, H, settings.size])

  // fit the line to the free band between the nav and the bar: shrink every size by one factor
  useLayoutEffect(() => {
    const p = lineEl.current
    const room = (band.current?.clientHeight ?? 0) - 8
    if (!p || room <= 0) return
    let fit = 1
    p.style.setProperty('--fit', '1')
    for (let i = 0; i < 4 && p.offsetHeight > room; i++) {
      fit *= Math.max(0.3, room / p.offsetHeight) * 0.97
      p.style.setProperty('--fit', fit.toFixed(3))
    }
  }, [layout, W, H])

  return (
    <div className={`press-root ${cue?.chorus ? 'chorus' : ''} ${reduced ? 'reduced' : ''}`} style={{ ...baseVars(settings, palette), '--spot': spot } as React.CSSProperties}>
      <div className="press-stock" />
      <div ref={dots} className="press-dots" style={layout ? { left: `${layout.dots[0]}%`, top: `${layout.dots[1]}%` } : undefined} aria-hidden="true" />
      <div className="press-tooth" aria-hidden="true" />
      <div ref={sheet} className="press-sheet">
        <div ref={band} className="press-band" aria-hidden="true" />
        {line && layout && (
          <p ref={lineEl} key={line.index} data-line={line.index} dir="auto" className={`press-line ${layout.place}`} style={{ fontSize: `calc(${layout.base}px * var(--fit, 1))` }}>
            {line.words.map((w, j) => {
              const hero = j === cue?.hero
              return (
                <span key={j} className={`pw ${hero ? 'hero' : ''} ${w.sp === false ? 'tight' : ''}`} style={hero ? { fontSize: `calc(${layout.hero}px * var(--fit, 1))` } : undefined}>
                  {w.text}
                </span>
              )
            })}
          </p>
        )}
      </div>
      {sticker && (
        <div key={sticker.id} className="press-sticker" style={{ left: sticker.box.x, top: sticker.box.y, width: sticker.box.w, height: sticker.box.h, rotate: `${sticker.rot}deg` }} aria-hidden="true">
          {art && <Sticker art={art} />}
        </div>
      )}
    </div>
  )
}
