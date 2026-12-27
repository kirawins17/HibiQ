import { AnimatePresence, usePresence } from 'motion/react'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { quality } from '@/core/gpu'
import { lowPower } from '@/core/screen'
import { newWave, type GlassWave } from './glassWave'

/**
 * The switch between the lyrics and the album view, through frosted glass (after the owner's
 * reference reel). Both views live together for a moment:
 *  - the outgoing view ripples first (an SVG turbulence wave whose displacement grows), then blurs away;
 *  - milky, soft-edged frost bands drift across the screen (a backdrop blur with a brightness lift,
 *    shown through a moving wavy mask), over a big blurred blob of the cover;
 *  - the incoming view comes through late, out of focus, and sharpens.
 * Every switch has its own wave (glassWave.ts): it starts from another side and has another shape.
 * Every filter is taken off when the switch ends, so nothing costs anything once it has settled.
 * Reduced motion, low power and the low tier get a plain crossfade.
 *
 * The wave is on the outgoing layer itself and the bands are a plain backdrop blur with a moving mask.
 */

export const GLASS_MS = 1350
/** the bands trail off a moment after the new view is there */
export const SWEEP_MS = 1500
const FADE_MS = 320

type Mode = 'album' | 'main'

export default function GlassSwap({ mode, art, tint, reduced, children }: { mode: Mode; art?: string | null; tint: string; reduced: boolean; children: ReactNode }) {
  const plain = reduced || lowPower() || quality.tier === 2
  const [sweep, setSweep] = useState<{ n: number; wave: GlassWave } | null>(null)
  const swept = useCallback(() => setSweep(null), []) // the same one every render, or a player's update would start the sweep over
  const last = useRef(mode)
  // both layers read the wave when they start, so it is ready before their effects run
  const wave = useRef<GlassWave>(null!)
  wave.current ??= newWave()
  const waveFor = useRef(mode)
  if (waveFor.current !== mode) { waveFor.current = mode; wave.current = newWave(wave.current.dir) }
  // views added after the first render arrive through the glass; the first one just appears
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true }, [])
  useEffect(() => {
    if (last.current === mode) return
    last.current = mode
    if (!plain) setSweep({ n: performance.now(), wave: wave.current })
  }, [mode, plain])
  return (
    <>
      <AnimatePresence initial={false}>
        <Layer key={mode} plain={plain} enter={mounted.current} wave={wave}>{children}</Layer>
      </AnimatePresence>
      {sweep && <Sweep key={sweep.n} wave={sweep.wave} art={art} tint={tint} onDone={swept} />}
    </>
  )
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** One view. It runs its own entry and exit, so an interrupted switch picks up from where it is. */
function Layer({ plain, enter, wave, children }: { plain: boolean; enter: boolean; wave: RefObject<GlassWave>; children: ReactNode }) {
  const [present, safeToRemove] = usePresence()
  const remove = useRef(safeToRemove)
  remove.current = safeToRemove
  const el = useRef<HTMLDivElement>(null)
  const fid = 'glass-wave-' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const noise = useRef<SVGFETurbulenceElement>(null)
  const disp = useRef<SVGFEDisplacementMapElement>(null)
  const blur = useRef<SVGFEGaussianBlurElement>(null)
  const flow = useRef<SVGFEOffsetElement>(null)
  // where the layer is: 1 is fully in and sharp, 0 is gone. A layer added by a switch starts at 0.
  const [startIn] = useState(enter)
  const level = useRef(startIn ? 0 : 1)
  useLayoutEffect(() => { if (startIn && el.current) el.current.style.opacity = '0' }, [startIn])

  useEffect(() => {
    const node = el.current
    if (!node) return
    const from = level.current
    const to = present ? 1 : 0
    node.style.pointerEvents = present ? '' : 'none'
    if (from === to) { if (!present) remove.current?.(); return }
    const span = (plain ? FADE_MS : GLASS_MS) * Math.max(0.3, Math.abs(to - from))
    const { ux, uy, freq, seed } = wave.current
    noise.current?.setAttribute('baseFrequency', freq)
    noise.current?.setAttribute('seed', String(seed))
    const t0 = performance.now()
    let raf = 0
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / span)
      const v = from + (to - from) * k
      level.current = v
      if (plain) {
        node.style.opacity = v.toFixed(3)
      } else if (present) {
        // coming in: the wave has the screen to itself first; then out of focus, sharpening as it fades up
        node.style.opacity = smooth(0.34, 0.92, v).toFixed(3)
        node.style.filter = `blur(${(16 * (1 - smooth(0.34, 1, v))).toFixed(2)}px)`
      } else {
        // going out: the wave drifts over the words, the picture softens, and only then it fades
        const g = 1 - v
        disp.current?.setAttribute('scale', (95 * smooth(0, 0.8, g)).toFixed(1))
        blur.current?.setAttribute('stdDeviation', (7 * smooth(0.15, 1, g)).toFixed(2))
        flow.current?.setAttribute('dx', (190 * ux * g).toFixed(1))
        flow.current?.setAttribute('dy', (190 * uy * g).toFixed(1))
        if (!node.style.filter.startsWith('url')) node.style.filter = `url(#${fid})`
        node.style.opacity = (1 - smooth(0.42, 0.95, g)).toFixed(3)
      }
      if (k < 1) { raf = requestAnimationFrame(tick); return }
      // settled: no filter and no inline opacity left behind
      node.style.filter = ''
      if (present) node.style.opacity = ''
      else remove.current?.()
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [present, plain, fid, wave])

  return (
    <>
      {!plain && (
        <svg className="glass-defs" aria-hidden="true">
          <filter id={fid} x="-16%" y="-24%" width="132%" height="148%" colorInterpolationFilters="sRGB">
            {/* long swells lying across the wave's heading, drifting along it (both set when the switch starts;
                the region reaches past the view so the drift never shows the noise's edge). One octave: the swells are
                the look, and a second octave of fine detail cost CPU every frame of the switch */}
            <feTurbulence ref={noise} type="fractalNoise" baseFrequency="0.007 0.003" numOctaves="1" result="noise" />
            <feOffset ref={flow} in="noise" dx="0" dy="0" result="moving" />
            <feDisplacementMap ref={disp} in="SourceGraphic" in2="moving" scale="0" xChannelSelector="R" yChannelSelector="G" result="waved" />
            <feGaussianBlur ref={blur} in="waved" stdDeviation="0" />
          </filter>
        </svg>
      )}
      <div ref={el} className="view-layer">{children}</div>
    </>
  )
}

/**
 * The frost bands and the blurred cover behind them. Mounted for one switch and then removed.
 * The bands' layer is a square as wide as the window's diagonal, turned to the wave's heading.
 */
function Sweep({ wave, art, tint, onDone }: { wave: GlassWave; art?: string | null; tint: string; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const bands = useRef<HTMLDivElement>(null)
  const blob = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const t0 = performance.now()
    let raf = 0
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / SWEEP_MS)
      // the bands travel the whole way across; they are thickest in the middle of the switch
      const pos = 100 - 100 * smooth(-0.15, 1.1, k)
      if (bands.current) {
        bands.current.style.maskPosition = `${pos.toFixed(2)}% 0`
        bands.current.style.opacity = (Math.sin(Math.PI * k) ** 0.8).toFixed(3)
      }
      if (blob.current) blob.current.style.opacity = (0.6 * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.8).toFixed(3)
      if (k < 1) raf = requestAnimationFrame(tick)
      else onDone()
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [onDone])
  return (
    <div ref={root} className="glass-sweep" aria-hidden="true">
      <div ref={blob} className="glass-blob" style={art ? { backgroundImage: `url("${art}")` } : { background: tint }} />
      <div ref={bands} className="glass-bands" style={{ rotate: `${wave.angle.toFixed(1)}deg`, maskImage: wave.mask, WebkitMaskImage: wave.mask }} />
    </div>
  )
}
