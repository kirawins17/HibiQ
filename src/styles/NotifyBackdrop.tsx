import { useEffect, useRef } from 'react'

/**
 * Album art, blurred once into a small cached canvas and colour graded; the canvas itself never
 * repaints. It drifts and breathes through compositor-only transforms, so it costs no per-frame blur.
 */
export function NotifyBackdrop({ src, tint, reduced, title, artist }: { src: string; tint: string; reduced: boolean; title?: string; artist?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    let dead = false
    const img = new Image()
    img.onload = () => {
      if (dead) return
      const W = cv.width, H = cv.height
      ctx.clearRect(0, 0, W, H)
      ctx.filter = 'blur(5px) saturate(1.7) contrast(1.08) brightness(.78)'
      // cover-fit with a margin so the blur edge falls outside the frame
      const s = Math.max(W / img.width, H / img.height) * 1.25
      ctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s)
      ctx.filter = 'none'
      cv.dataset.ready = '1'
    }
    img.onerror = () => { cv.dataset.ready = '' }
    img.src = src
    return () => { dead = true; img.onload = img.onerror = null; cv.dataset.ready = '' }
  }, [src])
  return (
    <div className={`nf-back ${reduced ? 'still' : ''}`} style={{ '--nf-tint': tint } as React.CSSProperties} aria-hidden="true">
      <canvas ref={ref} width={96} height={54} className="nf-art" />
      <i className="nf-wash" />
      <i className="nf-vig" />
      <figure className="nf-cover">
        <div className="nf-sleeve">
          <img src={src} alt="" decoding="async" />
          <i className="nf-gloss" />
        </div>
        <img className="nf-mirror" src={src} alt="" decoding="async" />
        {title && (
          <figcaption>
            <b>{title}</b>
            {artist && <span>{artist}</span>}
          </figcaption>
        )}
      </figure>
    </div>
  )
}
