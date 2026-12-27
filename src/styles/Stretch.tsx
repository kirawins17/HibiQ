import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { analyze } from '@/core/lyrics/analysis'
import { FILLER, seeded } from './emphasis'
import { useActiveIndex, useFrame, type StyleProps } from './shared'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource/instrument-serif/400-italic.css'
import './stretch.css'

/**
 * Stretch: a music-video lyric edit. The cover, cropped close and graded a different colour each line
 * (the app's own edge light frames it). The line's one important
 * word stands huge and stretched tall in white; the other words are red, and one of them sits on a yellow
 * block. A fast sideways smear cuts from line to line. Before the first line: the cover in a round frame
 * with the title in red and the artist in yellow.
 */
const GRADES = ['teal', 'red', 'amber', 'cold'] as const

/** the word the line is about: the analysis' hero, else its longest word that is not filler */
function keyWord(words: string[], hero: number): number {
  if (hero >= 0 && hero < words.length) return hero
  let best = -1
  for (let i = 0; i < words.length; i++) {
    const bare = words[i].replace(/[^\p{L}\p{N}']/gu, '')
    if (FILLER.has(bare.toLowerCase())) continue
    if (best < 0 || bare.length > words[best].replace(/[^\p{L}\p{N}']/gu, '').length) best = i
  }
  return best < 0 ? 0 : best
}

/** which other word gets the yellow block: the second longest word that is not filler, if any */
function blockWord(words: string[], key: number): number {
  let best = -1
  for (let i = 0; i < words.length; i++) {
    if (i === key) continue
    const bare = words[i].replace(/[^\p{L}\p{N}']/gu, '')
    if (bare.length < 4 || FILLER.has(bare.toLowerCase())) continue
    if (best < 0 || bare.length > words[best].length) best = i
  }
  return best
}

const GRADE_COLOUR: Record<(typeof GRADES)[number], string> = { teal: '#2f7f86', red: '#a3121a', amber: '#b8781e', cold: '#3b4b66' }

/** the element's size as "WxH", so what was measured for the old size is done again when the window changes */
function useSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState('')
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setSize(`${el.clientWidth}x${el.clientHeight}`))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

/**
 * The shot: the cover's crop, greyed, darkened, tinted with the line's grade and vignetted, painted once per line
 * onto one canvas the size of the window (capped). Nothing is blurred, blended or scaled up live, so a big
 * screen holds one window-sized picture instead of a cover several screens wide (that ran WebView2 out of
 * graphics memory and showed stale, blocky tiles over the style and the game).
 */
function Shot({ url, crop, grade, reduced, cut, size }: { url?: string; crop: { x: number; y: number; z: number }; grade: (typeof GRADES)[number]; reduced: boolean; cut: number; size: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    setImg(null)
    if (!url) return
    const im = new Image()
    im.decoding = 'async'
    im.onload = () => setImg(im)
    im.src = url
    return () => { im.onload = null }
  }, [url])
  useLayoutEffect(() => {
    const c = ref.current
    if (!c) return
    const box = c.parentElement!.getBoundingClientRect()
    const k = Math.min(1, 1600 / Math.max(1, box.width), (window.devicePixelRatio || 1))
    const w = Math.max(2, Math.round(box.width * k)), h = Math.max(2, Math.round(box.height * k))
    if (c.width !== w) c.width = w
    if (c.height !== h) c.height = h
    const g = c.getContext('2d')
    if (!g) return
    g.globalCompositeOperation = 'source-over'
    g.fillStyle = '#070708'
    g.fillRect(0, 0, w, h)
    if (img) {
      // cover-fit the square art to the box, zoomed by crop.z, panned to crop.x / crop.y percent
      const s = Math.max(w / img.width, h / img.height) * crop.z
      const dw = img.width * s, dh = img.height * s
      const dx = (w - dw) * (crop.x / 100), dy = (h - dh) * (crop.y / 100)
      g.filter = 'grayscale(.55) contrast(1.15) brightness(.62)'
      g.drawImage(img, dx, dy, dw, dh)
      g.filter = 'none'
      g.globalCompositeOperation = 'color'
      g.fillStyle = GRADE_COLOUR[grade]
      g.fillRect(0, 0, w, h)
      g.globalCompositeOperation = 'source-over'
    }
    const v = g.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.3, w / 2, h * 0.55, Math.hypot(w, h) * 0.6)
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(0,0,0,.55)')
    g.fillStyle = v
    g.fillRect(0, 0, w, h)
  }, [img, crop, grade, size])
  useLayoutEffect(() => {
    const c = ref.current
    if (!c?.getAnimations) return // no animations in the unit tests' browser
    // the cut: a quick sideways smear that snaps sharp (transform and opacity only)
    // then a slow push-in for the rest of the line; transform only, so the canvas texture is never repainted
    c.getAnimations().forEach((a) => a.cancel())
    if (!reduced) {
      c.animate([{ transform: 'scaleX(1.35) translateX(-4%)', opacity: 0.55 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.22, 1, .36, 1)' })
      c.animate([{ transform: 'none' }, { transform: 'scale(1.06) translateX(-1.2%)' }], { duration: 16000, delay: 300, fill: 'forwards' })
    }
  }, [img, crop, grade, reduced, cut])
  return <canvas ref={ref} className="str-shot" aria-hidden="true" />
}

/** shrink a line that would leave the window: the factor its words need, written to --fit */
function useFit(ref: React.RefObject<HTMLElement | null>, dep: unknown, size: string) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let fit = 1
    el.style.setProperty('--fit', '1')
    for (let i = 0; i < 4; i++) {
      const box = el.getBoundingClientRect()
      let widest = 0
      for (const w of el.children) widest = Math.max(widest, (w as HTMLElement).getBoundingClientRect().width)
      const over = Math.max(widest / box.width, el.scrollHeight / el.clientHeight)
      if (over <= 1.001) break
      fit = fit / over * 0.97
      el.style.setProperty('--fit', fit.toFixed(3))
    }
  }, [ref, dep, size])
}

export default function Stretch({ lyrics, track, reduced }: StyleProps) {
  const lines = lyrics.lines
  const cues = useMemo(() => analyze(lyrics), [lyrics])
  const idx = useActiveIndex(lines)
  const l = idx >= 0 ? lines[idx] : null
  const words = useMemo(() => (l ? (l.words.length ? l.words.map((w) => w.text.trim()).filter(Boolean) : l.text.split(/\s+/).filter(Boolean)) : []), [l])
  const times = useMemo(() => {
    if (!l) return []
    if (l.words.length) return l.words.map((w) => w.start)
    const step = Math.max(110, (l.end - l.start) / Math.max(1, words.length))
    return words.map((_, i) => l.start + i * step)
  }, [l, words])
  const key = l ? keyWord(words, cues[idx]?.hero ?? -1) : -1
  const block = l ? blockWord(words, key) : -1

  // how many words have been sung, checked every frame, re-rendered only when it changes
  const [n, setN] = useState(0)
  const nRef = useRef(0)
  useFrame((t) => {
    let k = 0
    while (k < times.length && times[k] <= t + 50) k++
    if (k !== nRef.current) { nRef.current = k; setN(k) }
  })

  const r = useMemo(() => seeded((idx + 7) * 2654435761), [idx])
  const grade = GRADES[Math.max(0, idx) % GRADES.length]
  const crop = useMemo(() => ({ x: Math.round(r() * 100), y: Math.round(20 + r() * 50), z: 1.25 + r() * 0.5 }), [r])
  const intro = !l
  const lineRef = useRef<HTMLParagraphElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const size = useSize(rootRef)
  useFit(lineRef, idx, size)

  return (
    <div ref={rootRef} className="stretch" data-grade={intro ? 'teal' : grade}>
      <Shot url={track.artUrl ?? undefined} crop={crop} grade={intro ? 'teal' : grade} reduced={reduced} cut={idx} size={size} />
      {intro ? (
        <div className="str-intro">
          <div className="str-disc" style={track.artUrl ? { backgroundImage: `url("${track.artUrl}")` } : undefined} aria-hidden="true" />
          <p className="str-title">{track.title}</p>
          <p className="str-artist">{track.artist}</p>
        </div>
      ) : (
        <p key={idx} ref={lineRef} dir="auto" className="str-line" aria-label={l?.text}>
          {words.map((w, i) => {
            const on = i < n
            const kind = i === key ? 'key' : i === block ? 'block' : 'word'
            return (
              <span key={i} className={`str-w ${kind}${on ? ' on' : ''}`} aria-hidden="true">
                {kind === 'block' && <span className="str-block" />}
                <span className="str-t">{w}</span>
              </span>
            )
          })}
        </p>
      )}
    </div>
  )
}
