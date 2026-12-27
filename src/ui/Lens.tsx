import { Fragment, useEffect, useState } from 'react'

const PASSES = 3

/**
 * Bulge (fisheye) displacement maps. Each pixel samples from nearer the centre by r(1 - r^2): the
 * middle is magnified, the rim stays put, and lines bow outward the way a fisheye lens bends them.
 * Red/green encode the x/y pull.
 *
 * Why it is built this way: an SVG displacement map is 8-bit and sampled without smoothing, so a
 * small map stretched over the screen moves text in visible blocks and stair-steps (grain). So the
 * maps are made at screen resolution, and the bend is split over three passes whose maps are
 * rounded with different offsets; together they move pixels in steps three times finer.
 */
function maps(w: number, h: number): string[] {
  const out: string[] = []
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  for (let k = 0; k < PASSES; k++) {
    const img = g.createImageData(w, h)
    const phase = k / PASSES - 0.5 + 1 / (2 * PASSES)
    for (let y = 0; y < h; y++) {
      const dy = (y / (h - 1)) * 2 - 1
      for (let x = 0; x < w; x++) {
        const dx = (x / (w - 1)) * 2 - 1
        const r2 = Math.min(1, dx * dx + dy * dy)
        const q = 1 - r2
        const i = (y * w + x) * 4
        img.data[i] = Math.max(0, Math.min(255, Math.round(128 + dx * q * 330 + phase)))
        img.data[i + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * q * 330 + phase)))
        img.data[i + 2] = 128
        img.data[i + 3] = 255
      }
    }
    g.putImageData(img, 0, 0)
    out.push(c.toDataURL())
  }
  return out
}

/**
 * Fisheye lens for any style: an SVG displacement filter on the stage. The stage is drawn at twice
 * its size inside the filter and scaled back (see `.stage.fisheye.ss`), so the filter works on
 * twice the pixels and the bent type stays crisp. Strength 0..1.
 */
export default function Lens({ strength }: { strength: number }) {
  const [size, setSize] = useState(() => ({ w: innerWidth, h: innerHeight }))
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    let t = 0
    const fit = () => {
      clearTimeout(t)
      t = window.setTimeout(() => setSize({ w: innerWidth, h: innerHeight }), 200)
    }
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])
  useEffect(() => {
    // a 512-wide map: bigger maps make Chrome's filter (which runs on the CPU) drop below 60 fps
    const k = Math.min(1, 512 / size.w)
    setUrls(maps(Math.round(size.w * k), Math.round(size.h * k)))
  }, [size])
  // the filter's user space is the 2x stage, so the pull doubles to stay the same on screen
  const scale = (-strength * size.w * 0.15 * 2) / PASSES
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id="gl-fisheye" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        {urls.map((u, k) => (
          <Fragment key={k}>
            <feImage href={u} result={`r${k}`} preserveAspectRatio="none" x="0" y="0" width="100%" height="100%" />
            {/* the small map is stretched over the screen; a blur smooths its blocks into a gradient */}
            <feGaussianBlur in={`r${k}`} stdDeviation="4" result={`m${k}`} />
          </Fragment>
        ))}
        {urls.map((_, k) => (
          <feDisplacementMap key={k} in={k ? `d${k - 1}` : 'SourceGraphic'} in2={`m${k}`} scale={scale} xChannelSelector="R" yChannelSelector="G" result={`d${k}`} />
        ))}
        {/* a hair of blur on the result anti-aliases the last of the edge sampling */}
        <feGaussianBlur in={`d${PASSES - 1}`} stdDeviation="0.7" />
      </filter>
    </svg>
  )
}
