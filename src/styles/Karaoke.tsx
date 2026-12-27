import { animate, motion, useMotionValue } from 'motion/react'
import { useLayoutEffect, useRef } from 'react'
import { wordProgress } from '@/core/lyrics/lrc'
import { baseVars, inGap, useActiveIndex, useFrame, type StyleProps } from './shared'

/**
 * Apple-style karaoke: big bold lines, each word fills left-to-right with a soft edge, held words
 * lift slightly, distance from the active line drives blur and fade, and the list springs to keep
 * the active line at the reading height.
 */
export default function Karaoke({ lyrics, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const listRef = useRef<HTMLDivElement>(null)
  const dotsRef = useRef<HTMLDivElement>(null)
  const y = useMotionValue(0)

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const el = list.children[Math.max(0, active)] as HTMLElement | undefined
    if (!el) return
    // keep the active line between the dock nav and the player bar
    const cs = getComputedStyle(list)
    const lo = (parseFloat(cs.getPropertyValue('--top-safe')) || 0) + el.offsetHeight / 2
    const hi = window.innerHeight - (parseFloat(cs.getPropertyValue('--bar-safe')) || 0) - el.offsetHeight / 2
    const mid = window.innerHeight * 0.4
    const at = hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, mid))
    const target = -(el.offsetTop + el.offsetHeight / 2) + at
    if (reduced) y.set(target)
    else animate(y, target, { type: 'spring', stiffness: 120 / settings.motion, damping: 22, mass: 1 })
  }, [active, reduced, settings.motion, settings.size, y])

  useFrame((t) => {
    const list = listRef.current
    if (!list) return
    const el = list.children[active] as HTMLElement | undefined
    if (el && active >= 0) {
      const spans = el.querySelectorAll<HTMLElement>('.kw')
      lines[active].words.forEach((w, j) => {
        const p = wordProgress(w, t)
        const s = spans[j]
        if (!s) return
        const v = p.toFixed(3)
        if (s.style.getPropertyValue('--p') === v) return
        s.style.setProperty('--p', v)
        s.classList.toggle('hold', !reduced && w.end - w.start > 900 && p > 0 && p < 1)
      })
    }
    dotsRef.current?.classList.toggle('show', inGap(lines, active, t))
  })

  const blurMax = settings.blur * 6
  return (
    <div className="karaoke" style={baseVars(settings, palette)}>
      <motion.div ref={listRef} className="karaoke-list" style={{ y }}>
        {lines.map((l) => {
          const dist = Math.abs(l.index - active)
          const isActive = l.index === active
          const far = dist > settings.lines + 2
          return (
            <div
              key={l.index}
              dir="auto"
              className={`karaoke-line ${isActive ? 'active' : ''} ${l.kind === 'backing' ? 'backing' : ''}`}
              style={{
                opacity: isActive ? 1 : far ? 0 : Math.max(0.16, 0.78 - dist * 0.14),
                filter: isActive || reduced || far ? 'none' : `blur(${Math.min(blurMax, dist * blurMax * 0.35).toFixed(1)}px)`,
              }}
            >
              {far ? (
                // invisible and far away: plain text keeps its height for the scroll maths without per-word nodes
                <span className="kw-plain">{l.text}</span>
              ) : (
                l.words.map((w, j) => (
                  <span key={j} className="kw" style={{ '--p': l.index < active ? 1 : 0 } as React.CSSProperties}>
                    {w.text}{w.sp === false ? '' : ' '}
                  </span>
                ))
              )}
              {l.translation && <span className="karaoke-trans">{l.translation}</span>}
            </div>
          )
        })}
      </motion.div>
      <div ref={dotsRef} className="karaoke-dots" aria-hidden="true"><i /><i /><i /></div>
    </div>
  )
}
