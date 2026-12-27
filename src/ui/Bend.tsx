import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { onQuality, quality } from '@/core/gpu'
import { BENDS } from '@/core/platform'
import { useCalm } from '@/core/calm'

const clamp = (v: number) => Math.min(1, Math.max(0, v))

/**
 * Which way and how far each pixel of the glass looks aside: red and green are the pull, always towards
 * the middle, strongest at the edge and gone `rim` px in. Blue is how clear the glass is there.
 */
function lensMap(w: number, h: number, r: number, rim: number): string {
  const c = document.createElement('canvas')
  // half size: the browser hands the whole picture to the graphics process again on every frame, and it is smooth
  const W = (c.width = Math.ceil(w / 2)), H = (c.height = Math.ceil(h / 2))
  const g = c.getContext('2d')!
  const img = g.createImageData(W, H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = ((x + 0.5) / W - 0.5) * w, py = ((y + 0.5) / H - 0.5) * h
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r)
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), out = Math.hypot(ox, oy)
      const t = clamp(1 - (r - out - Math.min(Math.max(qx, qy), 0)) / rim) // 1 at the edge, 0 from `rim` px in
      const nx = out ? (ox / out) * Math.sign(px) : 0, ny = out ? (oy / out) * Math.sign(py) : 0
      const pull = t * t * 127, clear = t * t * (3 - 2 * t)
      const i = (y * W + x) * 4
      img.data[i] = Math.round(128 - nx * pull)
      img.data[i + 1] = Math.round(128 - ny * pull)
      img.data[i + 2] = Math.round(255 * clamp(clear * 1.3))
      img.data[i + 3] = 255
    }
  }
  g.putImageData(img, 0, 0)
  return c.toDataURL()
}

/**
 * Glass that bends what is behind it. Put it inside a glass surface and name that surface with `of`: it
 * hands the surface a filter as `--bend`, to be used in its `backdrop-filter` with a plain blur to fall
 * back on. Around the edge the picture behind is clear and curves in, as through a thick rim; the middle
 * is frosted as before, so the words on it stay easy to read (`dim` darkens it there for light ones).
 * The low quality tier, low power and a surface that is being resized get the plain blur.
 */
export default function Bend({ of, blur, rim, pull, dim = 1, wait = 0 }: { of: string; blur: number; rim: number; pull: number; dim?: number; wait?: number }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const svg = useRef<SVGSVGElement>(null)
  const [lens, setLens] = useState<{ w: number; h: number; url: string } | null>(null)
  const lite = useCalm((c) => c.on)
  const low = useSyncExternalStore(onQuality, () => quality.tier === 2) || lite || !BENDS
  const name = lens && `bend-${id}-${lens.w}-${lens.h}`

  useEffect(() => {
    const el = svg.current?.closest<HTMLElement>(of)
    if (!el || low) return setLens(null)
    let t = 0
    const fit = (ms: number) => {
      setLens(null)
      clearTimeout(t)
      t = window.setTimeout(() => {
        const w = el.offsetWidth, h = el.offsetHeight
        if (w && h) setLens({ w, h, url: lensMap(w, h, Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2), rim) })
      }, ms)
    }
    let first = true
    const ro = new ResizeObserver(() => { fit(first ? wait : 160); first = false })
    ro.observe(el)
    return () => { ro.disconnect(); clearTimeout(t) }
  }, [of, rim, wait, low])
  useEffect(() => {
    const el = svg.current?.closest<HTMLElement>(of)
    if (!el || !name) return
    el.style.setProperty('--bend', `url(#${name})`)
    el.dataset.bend = ''
    return () => { el.style.removeProperty('--bend'); delete el.dataset.bend }
  }, [of, name])

  return (
    <svg ref={svg} width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      {lens && (
        <filter key={name} id={name!} filterUnits="userSpaceOnUse" x="0" y="0" width={lens.w} height={lens.h} colorInterpolationFilters="sRGB">
          <feImage href={lens.url} x="0" y="0" width={lens.w} height={lens.h} preserveAspectRatio="none" result="map" />
          <feDisplacementMap in="SourceGraphic" in2="map" scale={pull * 2} xChannelSelector="R" yChannelSelector="G" result="bent" />
          <feColorMatrix in="map" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="rim" />
          <feComposite in="bent" in2="rim" operator="in" result="edge" />
          {/* a blur fades out towards its own edge: filling the alpha again keeps it whole */}
          <feGaussianBlur in="SourceGraphic" stdDeviation={blur} />
          <feColorMatrix values={`${dim} 0 0 0 0  0 ${dim} 0 0 0  0 0 ${dim} 0 0  0 0 0 0 1`} result="frost" />
          <feMerge><feMergeNode in="frost" /><feMergeNode in="edge" /></feMerge>
        </filter>
      )}
    </svg>
  )
}
