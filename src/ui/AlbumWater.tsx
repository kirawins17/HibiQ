import { useEffect, useRef, useState } from 'react'
import { findArtBox } from '@/core/artBox'
import { useCalm } from '@/core/calm'
import { parseHex } from '@/core/palette'
import { createWater, type Water } from '@/styles/koi/water'
import { POND } from './albumPond'

/**
 * The album view's ground: the Koi pond's own water with the cover lying on the bottom. It only moves by itself:
 * now and then a long low wave comes across (albumPond.ts). The pointer does nothing to it. Drawn at half resolution or less in one context, which goes when the view closes. Reduced motion and low
 * power get one still picture of it. A cover the page may not read is shown blurred in CSS instead.
 */
const MAX_W = 1120
const FLOOR_W = 640

/** the cover, filling the pond's bottom: soft, and never so bright that the words over it are hard to read */
function paintFloor(im: HTMLImageElement, art: string, w: number, h: number) {
  const box = findArtBox(im, art) ?? { t: 0, r: 0, b: 0, l: 0 }
  const iw = im.naturalWidth || 600, ih = im.naturalHeight || 600
  const sw = iw * (1 - box.l - box.r), sh = ih * (1 - box.t - box.b)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  const k = Math.max(w / sw, h / sh) * 1.12
  const put = () => g.drawImage(im, iw * box.l, ih * box.t, sw, sh, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k)
  put()
  const d = g.getImageData(0, 0, w, h).data // throws for a picture without CORS
  let sum = 0
  for (let i = 0; i < d.length; i += 64) sum += d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15
  const mean = sum / (d.length / 64) / 255
  g.clearRect(0, 0, w, h)
  g.filter = `blur(${(w / 90).toFixed(1)}px) saturate(1.25) brightness(${Math.min(1.1, 0.27 / Math.max(mean, 0.05)).toFixed(2)})`
  put()
  return c
}

export default function AlbumWater({ art, tint, reduced }: { art: string; tint: string; reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const lite = useCalm((c) => c.on)
  const still = reduced || lite
  const [noGl, setNoGl] = useState(false)
  const [unread, setUnread] = useState<string | null>(null)
  const css = noGl || unread === art
  const floor = useRef<{ im: HTMLImageElement; art: string; n: number } | null>(null)
  const redraw = useRef<() => void>(() => {})
  const light = useRef<[number, number, number]>([1, 1, 1])
  light.current = parseHex(tint).map((v) => v / 255) as [number, number, number]

  // the cover is loaded apart from the context, so a better picture arriving mid-song only swaps the bottom
  useEffect(() => {
    const im = new Image()
    let live = true
    im.crossOrigin = 'anonymous'
    im.onerror = () => live && setUnread(art)
    im.onload = () => {
      if (!live) return
      floor.current = { im, art, n: (floor.current?.n ?? 0) + 1 }
      redraw.current()
    }
    im.src = art
    return () => { live = false }
  }, [art])

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const water: Water | null = createWater(cv, POND)
    if (!water) return setNoGl(true)
    const none = new Float32Array(64) // the pond's own rings: this water has none
    const bottom = document.createElement('canvas')
    let raf = 0, painted = '', next: HTMLCanvasElement | null = null, soak = 0
    let tries = 0
    const t0 = performance.now()

    const draw = () => {
      raf = 0
      const now = performance.now()
      const again = () => { if (!raf) raf = requestAnimationFrame(draw) }
      if (!water.ready()) { // still compiling, or it never will
        if (++tries > 600) return setNoGl(true)
        return again()
      }
      const w0 = cv.clientWidth, h0 = cv.clientHeight, f = floor.current
      if (!w0 || !h0 || !f) return still ? undefined : again()
      const k = Math.min(0.5, MAX_W / w0), w = Math.round(w0 * k), h = Math.round(h0 * k)
      if (cv.width !== w || cv.height !== h) water.resize(w, h)
      const want = `${f.n}:${w}:${h}`
      if (painted !== want) {
        const fw = Math.min(FLOOR_W, w)
        try { next = paintFloor(f.im, f.art, fw, Math.round((fw * h) / w)) } catch { return setUnread(f.art) }
        const cut = still || bottom.width !== next.width || bottom.height !== next.height
        soak = cut ? 1 : 50
        if (cut) { bottom.width = next.width; bottom.height = next.height }
        painted = want
      }
      const fresh = !!next
      if (next) {
        // a new song's cover soaks in over the old one
        const g = bottom.getContext('2d')!
        g.globalAlpha = soak > 1 ? 0.09 : 1
        g.drawImage(next, 0, 0)
        if (--soak <= 0) next = null
      }
      water.render(fresh ? bottom : null, still ? 12 : 12 + (now - t0) / 1000, 1, none, none, light.current)
      cv.dataset.ready = '1'
      if (!still && !document.hidden) again()
    }
    redraw.current = () => { if (!raf) raf = requestAnimationFrame(draw) }
    redraw.current()

    const back = () => { if (!document.hidden) redraw.current() }
    const size = new ResizeObserver(() => redraw.current())
    size.observe(cv)
    document.addEventListener('visibilitychange', back)
    return () => {
      redraw.current = () => {}
      cancelAnimationFrame(raf)
      size.disconnect()
      document.removeEventListener('visibilitychange', back)
      water.dispose()
    }
  }, [still, css])

  return css
    ? <div className={`av-water css ${still ? '' : 'drift'}`} style={{ backgroundImage: `url("${art}")` }} aria-hidden="true" />
    : <canvas ref={ref} className="av-water" aria-hidden="true" />
}
