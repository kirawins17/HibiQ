import { useEffect, useRef } from 'react'

const N = 96
/** a full turn, and how often it moves: the picture is so soft that more cannot be seen, only paid for */
const TURN_MS = 60_000
const STEP_MS = 50

/**
 * The cover, very soft and dark, turning slowly behind the lyrics. It is blurred once, small, and stretched. (As a CSS
 * filter on a moving layer the whole window was blurred again on every frame, the dearest thing on the Karaoke screen.)
 */
export default function ArtBackdrop({ url, still }: { url: string; still: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const img = new Image()
    img.onload = () => {
      const c = cv.current?.getContext('2d')
      if (!c) return
      const cut = Math.min(img.naturalWidth, img.naturalHeight), x = (img.naturalWidth - cut) / 2, y = (img.naturalHeight - cut) / 2
      c.clearRect(0, 0, N, N)
      if ('filter' in c) {
        // the same 90 px of blur, at this size; drawn past the edges so they do not fade
        c.filter = `blur(${((90 / (Math.max(innerWidth, innerHeight) * 1.5)) * N).toFixed(1)}px) saturate(1.35) brightness(0.32)`
        c.drawImage(img, x, y, cut, cut, -N * 0.12, -N * 0.12, N * 1.24, N * 1.24)
        c.filter = 'none'
      } else {
        // WebKit has no canvas filter: shrink it to a few points and let the stretching do the softening
        const s = document.createElement('canvas')
        s.width = s.height = 9
        s.getContext('2d')?.drawImage(img, x, y, cut, cut, 0, 0, 9, 9)
        const g = c as CanvasRenderingContext2D
        g.imageSmoothingQuality = 'high'
        g.drawImage(s, 1, 1, 7, 7, 0, 0, N, N)
        g.fillStyle = 'rgba(0, 0, 0, 0.68)'
        g.fillRect(0, 0, N, N)
      }
    }
    img.src = url
    return () => { img.onload = null }
  }, [url])
  useEffect(() => {
    if (still) return
    const iv = window.setInterval(() => {
      if (document.hidden || !cv.current) return
      const k = (performance.now() % TURN_MS) / TURN_MS
      cv.current.style.transform = `rotate(${(k * 360).toFixed(2)}deg) scale(${(1.05 - 0.05 * Math.cos(k * Math.PI * 2)).toFixed(4)})`
    }, STEP_MS)
    return () => clearInterval(iv)
  }, [still])
  return <canvas ref={cv} width={N} height={N} className="art-backdrop" aria-hidden="true" />
}
