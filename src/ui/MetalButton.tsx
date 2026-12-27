import { useEffect, useRef, type ReactNode } from 'react'
import { IDLE_FPS, frameDue } from '@/core/loops'
import './metal.css'

/** the resting drift of the metal; hover and press run faster, at the screen's own rate */
const REST = 0.6

/**
 * The start page's one big button, with a rim of liquid metal (after the liquid-metal-button
 * component; shader by Paper Design, Apache 2.0). The metal is loaded on its own after the page is up;
 * without WebGL, or with reduced motion, the rim is a still metal gradient. The face stays HibiQ red
 * and the label white, because grey on black was too faint to read.
 */
export default function MetalButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  const rim = useRef<HTMLSpanElement>(null)
  const mount = useRef<{ setSpeed: (n: number) => void; dispose: () => void } | null>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let live = true
    void import('@paper-design/shaders').then(({ ShaderMount, liquidMetalFragmentShader }) => {
      if (!live || !rim.current) return
      const el = rim.current
      const m = new ShaderMount(el, liquidMetalFragmentShader, {
        u_colorBack: [0, 0, 0, 0], u_colorTint: [1, 1, 1, 1], u_image: undefined, u_isImage: false,
        u_repetition: 4, u_softness: 0.5, u_shiftRed: 0.3, u_shiftBlue: 0.1, u_distortion: 0, u_contour: 0, u_angle: 45, u_shape: 1,
        u_scale: 8, u_rotation: 0, u_offsetX: 0.1, u_offsetY: -0.1, u_originX: 0.5, u_originY: 0.5, u_worldWidth: 0, u_worldHeight: 0, u_fit: 1,
      } as never, undefined, 0)
      // At rest the metal drifts at 30 fps, driven here with setFrame; the library's own loop (every frame)
      // only runs while hovered or pressed. Hidden window or off screen: no loop at all.
      let speed = REST, raf = 0, from = 0, ran = 0, seen = true
      const tick = (now: number) => {
        raf = 0
        if (speed !== REST || document.hidden || !seen) return
        raf = requestAnimationFrame(tick)
        if (!frameDue(now, ran, IDLE_FPS)) return
        m.setFrame(m.getCurrentFrame() + (now - from) * REST)
        from = ran = now
      }
      const wake = () => { if (!raf && speed === REST && !document.hidden && seen) { from = ran = performance.now(); raf = requestAnimationFrame(tick) } }
      const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([e]) => { seen = e?.isIntersecting ?? true; wake() }) : null
      io?.observe(el)
      document.addEventListener('visibilitychange', wake)
      mount.current = {
        setSpeed: (n) => { speed = n; if (n === REST) from = performance.now(); m.setSpeed(n === REST ? 0 : n); wake() },
        dispose: () => {
          cancelAnimationFrame(raf)
          io?.disconnect()
          document.removeEventListener('visibilitychange', wake)
          m.dispose() // also releases its WebGL context
        },
      }
      wake()
      rim.current.dataset.live = ''
    }).catch(() => {}) // the still rim is already there
    return () => {
      live = false
      mount.current?.dispose()
      mount.current = null
    }
  }, [])
  return (
    <button type="button" className="metal" onClick={onClick} onPointerEnter={() => mount.current?.setSpeed(1.1)} onPointerLeave={() => mount.current?.setSpeed(REST)} onPointerDown={() => mount.current?.setSpeed(2.4)} onPointerUp={() => mount.current?.setSpeed(1.1)}>
      <span ref={rim} className="metal-rim" aria-hidden="true" />
      <span className="metal-face">{children}</span>
    </button>
  )
}
