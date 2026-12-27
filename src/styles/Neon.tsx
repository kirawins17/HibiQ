import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { levels } from '@/core/audio'
import { coverFallback } from '@/core/palette'
import { accentColor, baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import NeonWater, { HORIZON, distinct, rgbOf, type WaterState } from './NeonWater'
import { drift, hang, signLook, type Box } from './neonScene'
import { letterPieces } from './textWidth'
import SoundFx from '@/ui/SoundFx'
import './neon.css'

const STEP = 70 // ms per flicker step
const STRIKE = ['0.2', '1', '0.45', '1', '0.75', '1']
const DROP = ['0.12', '1', '0.35', '1']

/** Opacity of the one failing tube, a slow buzz that repeats every 3.3 s. */
function buzzOp(ph: number) {
  if (ph < 0.62 || ph >= 0.89) return 1
  if (ph < 0.64) return 0.15
  if (ph < 0.65) return 0.7
  if (ph < 0.66) return 0.1
  if (ph < 0.68) return 1
  if (ph < 0.7) return 0.55
  if (ph < 0.88) return 1
  return 0.85
}

const REST = { x: 0, y: 0, r: 0 }
const rgbCss = (a: number[]) => `rgb(${Math.round(a[0] * 255)} ${Math.round(a[1] * 255)} ${Math.round(a[2] * 255)})`
const mix = (a: number[], t: number) => `rgb(${Math.round((a[0] + (1 - a[0]) * t) * 255)} ${Math.round((a[1] + (1 - a[1]) * t) * 255)} ${Math.round((a[2] + (1 - a[2]) * t) * 255)})`
const rgba = (a: number[], al: number) => `rgb(${Math.round(a[0] * 255)} ${Math.round(a[1] * 255)} ${Math.round(a[2] * 255)} / ${al})`

/**
 * A neon sign and the album cover hanging in nothing, over black water with no far shore. The tubes are the
 * only light there is: they glow, they drift a little, and the water gives back a faint broken mirror image.
 * Every word is a glass tube: unsung tubes show only their outline, a word strikes alight when sung, and one
 * letter per line buzzes like a failing tube. Each song hangs its sign its own way (neonScene.ts). An
 * offscreen canvas redraws the set at rest for the reflection, only when something on it changes; the
 * drifting costs the water one uniform.
 */
export default function Neon({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const root = useRef<HTMLDivElement>(null)
  const stack = useRef<HTMLDivElement>(null)
  const cover = useRef<HTMLDivElement>(null)
  const art = useRef<HTMLImageElement | null>(null)
  const look = useMemo(() => signLook(track.id), [track.id])
  const src = track.artUrl || coverFallback(palette, track.id)
  const [noGl, setNoGl] = useState(false)
  const [water] = useState<WaterState>(() => ({ cv: document.createElement('canvas'), ver: 0, a: [1, 0.2, 0.6], b: [0.5, 0.3, 1], bass: 0, beat: 0, fade: 0, speed: 1, amp: 1, sign: [0.5, 0.55, 0.3, 0.1], cover: [0.2, 0.6, 0.1, 0.1], float: [0, 0, 0, 0], hits: [] }))
  const accent = accentColor(settings, palette)
  const vivid2 = palette.vivid2

  // per-frame state, all mutated in place
  const st = useRef({
    words: [] as HTMLElement[],
    lit: [] as boolean[],
    strike: [] as number[],
    step: [] as number[],
    buzz: null as HTMLElement | null,
    buzzOp: 1,
    drop: null as HTMLElement | null,
    dropAt: 0,
    dropStep: -1,
    nextDrop: 0,
    prevBeat: 0,
    changed: 0,
    last: 0,
    dirty: false,
    box: null as { cover: Box; sign: Box } | null,
    off: { x: 0, y: 0 }, // the sign's drift right now, px
  })

  /** A bass onset from the audio adds a subtle extra drop; lyrics never do. */
  const hit = (a: number) => {
    if (water.hits.length < 2) water.hits.push(a)
  }

  /** Redraw the cover and every letter of the sign into the reflection canvas, each where it hangs at rest. */
  const draw = () => {
    const r = root.current
    const s = stack.current
    const card = cover.current
    if (!r || !s || !card || noGl) return
    const rr = r.getBoundingClientRect()
    if (rr.width < 2 || rr.height < 2) return
    const cw = Math.round(Math.min(1024, rr.width))
    const ch = Math.max(1, Math.round((cw * rr.height) / rr.width))
    const cv = water.cv
    if (cv.width !== cw || cv.height !== ch) {
      cv.width = cw
      cv.height = ch
    }
    const ctx = cv.getContext('2d')!
    const k = cw / rr.width
    const { box, off } = st.current
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, cw, ch)
    const deg = Math.PI / 180

    // the cover, its tube and its glow
    if (box) {
      const c = box.cover, half = (c.w / 2) * k
      ctx.translate(c.x * k, c.y * k)
      ctx.rotate(look.coverTilt * deg)
      ctx.shadowColor = rgba(water.b, 1)
      ctx.shadowBlur = half * 0.55
      ctx.fillStyle = rgba(water.b, 1)
      ctx.fillRect(-half, -half, half * 2, half * 2)
      ctx.shadowBlur = 0
      if (art.current) ctx.drawImage(art.current, -half, -half, half * 2, half * 2)
      ctx.strokeStyle = mix(water.b, 0.6)
      ctx.lineWidth = Math.max(1.5, half * 0.03)
      const f = half * 1.13
      ctx.strokeRect(-f, -f, f * 2, f * 2)
    }

    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'center'
    ctx.lineJoin = 'round'
    const glow = Math.min(1.6, Math.max(0.6, settings.glow))
    const cos = Math.cos(look.tilt * deg), sin = Math.sin(look.tilt * deg)
    for (const p of Array.from(s.children) as HTMLElement[]) {
      const cs = getComputedStyle(p)
      const fpx = parseFloat(cs.fontSize) * k
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fpx}px ${cs.fontFamily}`
      const m = ctx.measureText('Hg')
      const shift = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2
      const live = p.classList.contains('live')
      for (const w of Array.from(p.querySelectorAll<HTMLElement>('.nw'))) {
        const tube = !live || w.classList.contains('alt') ? water.b : water.a
        const halo = rgba(tube, 1)
        const lit = w.classList.contains('lit')
        const wo = parseFloat(w.style.opacity) || 1
        for (const el of Array.from(w.children) as HTMLElement[]) {
          const b = el.getBoundingClientRect()
          const ch1 = el.textContent ?? ''
          ctx.setTransform(cos, sin, -sin, cos, (b.left + b.width / 2 - rr.left - off.x) * k, (b.top + b.height / 2 - rr.top - off.y) * k)
          ctx.globalAlpha = wo * (parseFloat(el.style.opacity) || 1) * (live ? 1 : 0.85)
          if (lit) {
            ctx.shadowColor = halo
            ctx.fillStyle = halo
            ctx.shadowBlur = fpx * 0.7 * glow
            ctx.fillText(ch1, 0, shift)
            ctx.shadowBlur = fpx * 0.18
            ctx.fillText(ch1, 0, shift)
            ctx.shadowBlur = 0
            ctx.fillStyle = mix(tube, 0.8)
            ctx.fillText(ch1, 0, shift)
          } else {
            ctx.shadowBlur = 0
            ctx.fillStyle = rgba(tube, 0.28)
            ctx.fillText(ch1, 0, shift)
          }
        }
      }
    }
    ctx.globalAlpha = 1
    ctx.shadowBlur = 0
    if (box) {
      const uv = (b: Box) => [b.x / rr.width, 1 - b.y / rr.height, b.w / 2 / rr.width, b.h / 2 / rr.height]
      water.sign = uv(box.sign)
      water.cover = uv(box.cover)
    }
    water.ver++
  }
  const drawRef = useRef(draw)
  drawRef.current = draw

  /** Hang the cover and the sign for this window, and set the lettering as large as its place allows. */
  const fit = () => {
    const r = root.current
    const s = stack.current
    const card = cover.current
    if (!r || !s || !card) return
    const W = r.clientWidth, H = r.clientHeight
    if (W < 2 || H < 2) return
    const safe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-safe')) || 104
    const box = hang(W, H, Math.max(safe + 12, H * 0.09), H * (1 - HORIZON - 0.04), look)
    const put = (el: HTMLElement, b: Box) => {
      el.style.left = `${b.x - b.w / 2}px`
      el.style.top = `${b.y}px`
      el.style.width = `${b.w}px`
    }
    put(card, box.cover)
    put(s, box.sign)
    // smaller lettering wraps into fewer rows, so shrink a step at a time until it fits
    let ns = 1
    for (let i = 0; i < 16; i++) {
      s.style.setProperty('--ns', ns.toFixed(3))
      if (s.offsetHeight <= box.sign.h && s.scrollWidth <= box.sign.w + 1) break
      ns *= 0.92
    }
    st.current.box = { cover: box.cover, sign: { ...box.sign, h: Math.min(box.sign.h, s.offsetHeight) } }
    drawRef.current()
  }
  const fitRef = useRef(fit)
  fitRef.current = fit

  // colours for the shader and the reflection
  useLayoutEffect(() => {
    water.a = rgbOf(accent)
    water.b = distinct(water.a, rgbOf(vivid2))
    root.current?.style.setProperty('--gl-accent2', rgbCss(water.b))
    st.current.dirty = true
  }, [accent, vivid2, water])

  // the cover for the reflection: only an image the canvas may read, else the glow alone stands in for it
  useEffect(() => {
    art.current = null
    let live = true
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.onload = () => {
      if (!live) return
      art.current = im
      st.current.dirty = true
    }
    im.src = src
    st.current.dirty = true
    return () => void (live = false)
  }, [src])

  useLayoutEffect(() => {
    const r = root.current
    if (!r) return
    const ro = new ResizeObserver(() => fitRef.current())
    ro.observe(r)
    const f = () => fitRef.current()
    document.fonts?.addEventListener('loadingdone', f)
    void document.fonts?.ready.then(f)
    return () => {
      ro.disconnect()
      document.fonts?.removeEventListener('loadingdone', f)
    }
  }, [])

  const from = Math.max(0, active - Math.max(0, settings.lines - 1))
  const shown = active >= 0 ? lines.slice(from, active + 1) : []

  // a new line (or any change of look) rebuilds the cached elements and refits the sign
  useLayoutEffect(() => {
    const c = st.current
    const r = root.current
    if (!r) return
    c.words = Array.from(r.querySelectorAll<HTMLElement>(`[data-line="${active}"] .nw`))
    c.lit = c.words.map((w) => w.classList.contains('lit'))
    c.strike = c.words.map(() => 0)
    c.step = c.words.map(() => -1)
    c.buzz = r.querySelector<HTMLElement>(`[data-line="${active}"] .nl.buzz`)
    c.drop = null
    c.changed = performance.now()
    fitRef.current()
  }, [active, from, settings.size, settings.font, settings.weight, settings.align, settings.lines, noGl, accent, vivid2, reduced, water, look])

  useFrame((t) => {
    const r = root.current
    if (!r) return
    const c = st.current
    const now = performance.now()
    const l = lines[active]
    // hanging in nothing: the sign and the cover each drift on their own, and the mirror image drifts with them
    const W = r.clientWidth || 1, H = r.clientHeight || 1
    const size = Math.min(W, H * 1.4), sec = now / 1000
    const a = reduced ? REST : drift(sec, look.ph[0], look.ph[1], size)
    const b = reduced ? REST : drift(sec, look.ph[2], look.ph[3], size)
    if (stack.current) stack.current.style.transform = `translate3d(${a.x.toFixed(2)}px, calc(-50% + ${a.y.toFixed(2)}px), 0) rotate(${(look.tilt + a.r).toFixed(3)}deg)`
    if (cover.current) cover.current.style.transform = `translate3d(${b.x.toFixed(2)}px, calc(-50% + ${b.y.toFixed(2)}px), 0) rotate(${(look.coverTilt + b.r * 1.6).toFixed(3)}deg)`
    c.off.x = a.x
    c.off.y = a.y
    water.float[0] = a.x / W
    water.float[1] = -a.y / H
    water.float[2] = b.x / W
    water.float[3] = -b.y / H
    // bass onsets from the audio add a little extra to the pool's own rhythm
    if (!reduced && levels.energy > 0.02 && levels.beat > 0.85 && c.prevBeat < 0.6) hit(0.3 + levels.bass * 0.6)
    c.prevBeat = levels.beat
    // words light as they are sung
    if (l) {
      for (let j = 0; j < c.words.length && j < l.words.length; j++) {
        const on = t >= l.words[j].start
        if (on !== c.lit[j]) {
          c.lit[j] = on
          c.words[j].classList.toggle('lit', on)
          if (on && !reduced) {
            c.strike[j] = now
          }
          c.dirty = true
        }
        if (c.strike[j] > 0) {
          const k = Math.floor((now - c.strike[j]) / STEP)
          if (k >= STRIKE.length) {
            c.strike[j] = 0
            c.step[j] = -1
            c.words[j].style.opacity = ''
            c.dirty = true
          } else if (k !== c.step[j]) {
            c.step[j] = k
            c.words[j].style.opacity = STRIKE[k]
            c.dirty = true
          }
        }
      }
    }
    if (!reduced) {
      // the failing tube buzzes while its word is lit
      const bz = c.buzz
      if (bz) {
        const o = bz.parentElement?.classList.contains('lit') ? buzzOp((now % 3300) / 3300) : 1
        if (o !== c.buzzOp) {
          c.buzzOp = o
          bz.style.opacity = o === 1 ? '' : String(o)
          c.dirty = true
        }
      }
      // now and then a lit letter drops out for a moment
      if (now > c.nextDrop) {
        c.nextDrop = now + 2200 + Math.random() * 3200
        const lit = r.querySelectorAll<HTMLElement>('.nw.lit .nl')
        const pick = lit[Math.floor(Math.random() * lit.length)]
        if (pick && pick !== c.buzz) {
          c.drop = pick
          c.dropAt = now
          c.dropStep = -1
        }
      }
      if (c.drop) {
        const k = Math.floor((now - c.dropAt) / STEP)
        if (k >= DROP.length) {
          c.drop.style.opacity = ''
          c.drop = null
          c.dirty = true
        } else if (k !== c.dropStep) {
          c.dropStep = k
          c.drop.style.opacity = DROP[k]
          c.dirty = true
        }
      }
    }
    // reflection texture: at most ~20 redraws a second, only when something changed
    if (c.dirty && now - c.last >= 50) {
      c.dirty = false
      c.last = now
      draw()
    }
    water.fade = reduced ? 1 : Math.min(1, (now - c.changed) / 350)
    water.bass = reduced ? 0 : levels.bass
    water.beat = reduced ? 0 : levels.beat
    water.speed = reduced ? 0.12 : 1
    water.amp = reduced ? 0.3 : 1
  })

  return (
    <div ref={root} className={`neon ${reduced ? 'reduced' : ''}`} data-tube={look.tube} style={baseVars(settings, palette)}>
      {!noGl && <NeonWater water={water} onFail={() => setNoGl(true)} />}
      <div ref={cover} className="neon-cover" data-frame={look.frame} aria-hidden="true">
        <img className="nc-glow" src={src} alt="" draggable={false} />
        <img className="nc-art" src={src} alt="" draggable={false} />
        <i className="nc-tube" />
      </div>
      <div ref={stack} className="neon-stack">
        {shown.map((l) => {
          // one failing tube per line: a letter chosen from the line, stable for that line
          const words = l.words.map((w) => letterPieces(w.text))
          const total = words.reduce((a, w) => a + w.length, 0)
          const bad = total > 3 ? (l.index * 7 + 3) % total : -1
          let n = 0
          return (
            <p key={l.index} data-line={l.index} dir="auto" className={`neon-line ${l.index === active ? 'live' : 'off'}`} aria-label={l.text}>
              {l.words.map((w, j) => (
                <span key={j} className={`nw ${l.index < active ? 'lit' : ''} ${w.sp === false ? 'tight' : ''} ${look.tube === 'duo' && j % 2 ? 'alt' : ''}`} aria-hidden="true">
                  {words[j].map((ch, k) => {
                    const i = n++
                    return (
                      <i key={k} className={`nl ${i === bad ? 'buzz' : ''}`}>
                        {ch}
                      </i>
                    )
                  })}
                </span>
              ))}
            </p>
          )
        })}
      </div>
      <SoundFx />
    </div>
  )
}
