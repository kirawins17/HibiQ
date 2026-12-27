import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { animate, motion, useMotionTemplate, useMotionValue, usePresence, useTransform } from 'motion/react'
import './liquid-morph-panel.css'

const ease = [0.22, 1, 0.36, 1] as const
const slow = { duration: 0.8, ease } as const
const PILL = { w: 150, h: 48, r: 72 }
const OPEN_R = 32

/** letters that roll up one after another while the pointer is on them; a roll always finishes */
function Roll({ text, on }: { text: string; on: boolean }) {
  const [up, setUp] = useState(false)
  const locked = useRef(0)
  useEffect(() => {
    if (on) {
      locked.current = performance.now() + 30 * text.length + 300
      setUp(true)
      return
    }
    const t = window.setTimeout(() => setUp(false), Math.max(0, locked.current - performance.now()))
    return () => clearTimeout(t)
  }, [on, text.length])
  return (
    <span className={`lm-roll ${up ? 'up' : ''}`}>
      <span className="lm-read">{text}</span>
      {[...text].map((c, i) => (
        <span key={i} aria-hidden="true"><i style={{ transitionDelay: up ? `${30 * i}ms` : '0ms' }}><b>{c}</b><b>{c}</b></i></span>
      ))}
    </span>
  )
}

/**
 * A pill that swells into a panel (after the owner's floating menu: the same curve, times and order).
 * It starts on the button that opens it. A coloured pill widens and grows, a dark circle rises through
 * it, and its two lines turn into an X. On the way back the height snaps shut first.
 * The panel keeps its full size from the first frame and only its outline moves, so nothing inside is
 * laid out twice and anything that measures it gets the final box. Use it inside <AnimatePresence>.
 */
export default function LiquidMorphPanel({ className, label, from, left: lefty = false, barOnTop = false, reduced, actions, onClose, children }: {
  className: string
  label: string
  /** the button it grows out of */
  from: () => Element | null
  /** its button is at its left edge, not its right */
  left?: boolean
  /** a tall panel: its name and X stay at the top whichever way it grows */
  barOnTop?: boolean
  reduced: boolean
  /** sits in the bar, before the X */
  actions?: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  const [here, gone] = usePresence()
  const box = useRef<HTMLElement>(null)
  const [down, setDown] = useState(false) // its button is above it: the bar sits on top and it grows down
  const [hover, setHover] = useState(false)
  const [fresh, setFresh] = useState(true)
  const side = useMotionValue(0), far = useMotionValue(0), radius = useMotionValue(OPEN_R)
  const x = useMotionValue(0), y = useMotionValue(0), opacity = useMotionValue(0)
  const onLeft = useTransform(side, (v) => (lefty ? 0 : v)), onRight = useTransform(side, (v) => (lefty ? v : 0))
  const top = useMotionTemplate`inset(${far}px ${onRight}px 0px ${onLeft}px round ${radius}px)`
  const bottom = useMotionTemplate`inset(0px ${onRight}px ${far}px ${onLeft}px round ${radius}px)`

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight
    const r = from()?.getBoundingClientRect()
    const at = r && r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null
    const own = el.offsetParent?.getBoundingClientRect()
    const left = (own?.x ?? 0) + el.offsetLeft, t = (own?.y ?? 0) + el.offsetTop
    const below = !!at && at.y < t + h / 2
    const home = at ? { x: at.x - (lefty ? left + PILL.w / 2 : left + w - PILL.w / 2), y: at.y - (below ? t + PILL.h / 2 : t + h - PILL.h / 2) } : { x: 0, y: 20 }
    const runs: { stop: () => void }[] = []
    const go = (...a: Parameters<typeof animate>) => { runs.push(animate(...a)) }
    if (reduced) {
      const a = animate(opacity, here ? 1 : 0, { duration: 0.12 })
      if (!here) void a.then(() => gone?.())
      return () => a.stop()
    }
    if (here) {
      setDown(below)
      if (opacity.get() === 0) { side.set(w - PILL.w); far.set(h - PILL.h); radius.set(PILL.r); x.set(home.x); y.set(home.y) }
      go(opacity as never, 1 as never, { duration: 0.4, ease } as never)
      for (const [v, to] of [[side, 0], [far, 0], [radius, OPEN_R], [x, 0], [y, 0]] as const) go(v as never, to as never, slow as never)
      const f = window.setTimeout(() => setFresh(false), 1600)
      return () => { clearTimeout(f); runs.forEach((a) => a.stop()) }
    }
    go(far as never, (h - PILL.h) as never, { duration: 0.15, ease } as never)
    for (const [v, to] of [[side, w - PILL.w], [radius, PILL.r], [x, home.x], [y, home.y]] as const) go(v as never, to as never, slow as never)
    const out = animate(opacity, 0, { duration: 0.25, delay: 0.3 })
    runs.push(out)
    void out.then(() => gone?.())
    return () => runs.forEach((a) => a.stop())
    // `from` and the motion values never change identity in a way that matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here, reduced])

  const bar = (
    <div className="lm-bar" onClick={onClose} onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
      <motion.h3 style={{ x: onLeft }}><Roll text={label} on={hover && !reduced} /></motion.h3>
      <span className="lm-acts" onClick={(e) => e.stopPropagation()}>{actions}</span>
      <button type="button" className="lm-x" aria-label={`Close ${label.toLowerCase()}`} onClick={(e) => { e.stopPropagation(); onClose() }}><i /><i /></button>
    </div>
  )
  return (
    <motion.section ref={box} role="dialog" aria-label={label} className={`lm ${className} ${here ? 'open' : 'closing'} ${down ? 'down' : ''} ${fresh && !reduced ? 'fresh' : ''} ${reduced ? 'still' : ''}`} style={{ x, y, opacity }}>
      <motion.div className="lm-skin" style={reduced ? undefined : { clipPath: down ? bottom : top }}>
        <i className="lm-dark" aria-hidden="true" />
        {(down || barOnTop) && bar}
        <div className="lm-body">{children}</div>
        {!down && !barOnTop && bar}
      </motion.div>
    </motion.section>
  )
}
