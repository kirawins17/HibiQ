import { useEffect, useRef, useState } from 'react'
import { findArtBox } from '@/core/artBox'
import { quality } from '@/core/gpu'
import { createWater } from './koi/water'
import { STAR_WATER } from './starWaterGlsl'

/** a word dropped in the water: where (0..1 of the window), when (performance.now), how much of its clearing is left, how strong its ring is (0: none) */
export interface Drop { x: number; y: number; at: number; k: number; ring: number }
export type Drops = { current: Drop[] }

const MAX_W = 1600 // the sharp half; a cover is about this good at best
const SOFT_W = 200

/**
 * The sharp cover above the soft one, each filling the window, evened out in brightness: a white sleeve is brought down
 * and a black one is let be. Throws for a picture the page may not read.
 */
function paint(im: HTMLImageElement, art: string, w: number, h: number) {
  const box = findArtBox(im, art) ?? { t: 0, r: 0, b: 0, l: 0 }
  const iw = im.naturalWidth || 600, ih = im.naturalHeight || 600
  const sw = iw * (1 - box.l - box.r), sh = ih * (1 - box.t - box.b)
  const cover = (g: CanvasRenderingContext2D, W: number, H: number, y = 0) => {
    const k = Math.max(W / sw, H / sh)
    // a cover on a wide window loses its top and bottom; keep a little more of the top, where faces are
    g.drawImage(im, iw * box.l + (sw - W / k) / 2, ih * box.t + (sh - H / k) * 0.42, W / k, H / k, 0, y, W, H)
  }
  const small = document.createElement('canvas')
  small.width = SOFT_W
  small.height = Math.max(8, Math.round((SOFT_W * h) / w))
  const s = small.getContext('2d', { willReadFrequently: true })!
  cover(s, small.width, small.height)
  const d = s.getImageData(0, 0, small.width, small.height).data
  let sum = 0
  for (let i = 0; i < d.length; i += 16) sum += d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15
  const dim = Math.min(0.86, 0.3 / Math.max(sum / (d.length / 16) / 255, 0.05))

  const out = document.createElement('canvas')
  out.width = w
  out.height = h * 2
  const g = out.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  cover(g, w, h)
  // the soft half: shrunk, softened and stretched again. WebKit has no canvas filter, so there it is only shrunk further
  const tiny = document.createElement('canvas')
  const f = 'filter' in s
  tiny.width = f ? SOFT_W : 11
  tiny.height = Math.max(4, Math.round((tiny.width * h) / w))
  const y = tiny.getContext('2d')!
  if (f) y.filter = `blur(${SOFT_W / 23}px)`
  const o = f ? SOFT_W / 7 : 0 // drawn past the edges, or the blur would fade them out
  y.drawImage(small, -o, -o, tiny.width + o * 2, tiny.height + o * 2)
  g.drawImage(tiny, 0, h, w, h)
  g.globalCompositeOperation = 'multiply'
  const v = Math.round(dim * 255)
  g.fillStyle = `rgb(${v} ${v} ${v})`
  g.fillRect(0, 0, w, h * 2)
  return out
}

/** Constellation's ground (starWaterGlsl.ts). One context, gone with the style; `still` draws one picture and stops. */
export default function StarWater({ art, drops, still }: { art: string; drops: Drops; still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const pic = useRef<{ im: HTMLImageElement; art: string } | null>(null)
  const wake = useRef(() => {})
  const [off, setOff] = useState<string | null>(null) // no WebGL, or a cover the page may not read: that cover is shown soft in CSS

  useEffect(() => {
    const im = new Image()
    let live = true
    im.crossOrigin = 'anonymous'
    im.onerror = () => live && setOff(art)
    im.onload = () => {
      if (!live) return
      pic.current = { im, art }
      setOff(null)
      wake.current()
    }
    im.src = art
    return () => { live = false }
  }, [art])

  const css = off === art
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const water = createWater(cv, STAR_WATER)
    if (!water) return setOff(art)
    const A = new Float32Array(64), B = new Float32Array(64)
    const floor = document.createElement('canvas')
    let raf = 0, painted: unknown = null, size = '', next: HTMLCanvasElement | null = null, soak = 0, tries = 0
    const t0 = performance.now()
    const again = () => { if (!raf) raf = requestAnimationFrame(draw) }
    const draw = () => {
      raf = 0
      if (!water.ready()) return ++tries > 600 ? setOff(art) : again() // still compiling, or it never will
      const cw = cv.clientWidth, ch = cv.clientHeight, f = pic.current
      if (!cw || !ch || !f) return still ? undefined : again()
      const k = Math.min(1, MAX_W / cw) * [1, 0.75, 0.55][quality.tier], w = Math.round(cw * k), h = Math.round(ch * k)
      if (cv.width !== w || cv.height !== h) water.resize(w, h)
      const now = performance.now()
      if (painted !== f || size !== `${cw}:${ch}`) {
        const pw = Math.min(MAX_W, cw)
        try { next = paint(f.im, f.art, pw, Math.round((pw * ch) / cw)) } catch { return setOff(f.art) }
        soak = still || !painted || floor.width !== next.width || floor.height !== next.height ? 1 : 24
        if (soak === 1) { floor.width = next.width; floor.height = next.height }
        painted = f
        size = `${cw}:${ch}`
      }
      const fresh = !!next
      if (next) {
        const g = floor.getContext('2d')! // the next song's cover soaks in over the old one
        g.globalAlpha = soak > 1 ? 0.16 : 1
        g.drawImage(next, 0, 0)
        if (--soak <= 0) next = null
      }
      A.fill(0)
      if (!still) drops.current.slice(-16).forEach((d, i) => {
        A.set([(d.x * cw) / ch, 1 - d.y, (now - d.at) / 1000, d.k], i * 4)
        B[i * 4] = d.ring
      })
      water.render(fresh ? floor : null, still ? 9 : 9 + (now - t0) / 1000, 1, A, B)
      cv.dataset.ready = '1'
      if (!still && !document.hidden) again()
    }
    wake.current = again
    again()
    const back = () => { if (!document.hidden) again() }
    const seen = new ResizeObserver(again)
    seen.observe(cv)
    document.addEventListener('visibilitychange', back)
    return () => {
      wake.current = () => {}
      cancelAnimationFrame(raf)
      seen.disconnect()
      document.removeEventListener('visibilitychange', back)
      water.dispose()
    }
  }, [still, css, drops]) // eslint-disable-line react-hooks/exhaustive-deps -- `art` only names the failure

  return css
    ? <div className="const-water css" data-ready="1" style={{ backgroundImage: `url("${art}")` }} aria-hidden="true" />
    : <canvas ref={ref} className="const-water" aria-hidden="true" />
}
