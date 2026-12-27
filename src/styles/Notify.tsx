import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { analyze } from '@/core/lyrics/analysis'
import { coverFallback } from '@/core/palette'
import { trackCredits } from '@/core/meta'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import { NotifyBackdrop } from './NotifyBackdrop'
import { bannerWords, revealTimes } from './notifyReveal'
import './notify.css'

/**
 * Notifications: a pill at the top swells open like a Dynamic Island when a line arrives, then a
 * banner drops out of it with a haptic bounce, its cover glowing, the line typing itself in word
 * by word as it is sung. Earlier banners sink into a living pile behind it, peeking out in depth.
 * (A homage to phone notifications, drawn from scratch.)
 */
export default function Notify({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const cues = analyze(lyrics)
  const art = track.artUrl ?? coverFallback(palette, track.id)
  const from = trackCredits(track) || track.title
  const fresh = useRef<HTMLParagraphElement | null>(null)
  // keep the newest banner only: with popLayout the outgoing banner unmounts after the new one mounts,
  // and a plain ref would be nulled by it, freezing the reveal halfway through the line
  const takeFresh = (el: HTMLParagraphElement | null) => { if (el) fresh.current = el }
  const [open, setOpen] = useState(false)
  const pile = active >= 0 ? lines.slice(Math.max(0, active - 4), active).reverse() : []
  const older = Math.max(0, active - 4)
  const line = lines[active]
  const words = line ? bannerWords(line) : []
  const revealAt = useRef<number[]>([])
  revealAt.current = line ? revealTimes(words, line) : []

  // each new line: the island swells, then settles back
  useEffect(() => {
    if (active < 0) return
    setOpen(true)
    const t = window.setTimeout(() => setOpen(false), 1600)
    return () => clearTimeout(t)
  }, [active])
  // the fresh banner types itself in as the words are sung
  useFrame((t) => {
    const el = fresh.current
    if (!el || !line) return
    const at = revealAt.current
    let last: HTMLElement | null = null
    el.querySelectorAll<HTMLElement>('.ntw').forEach((s, j) => {
      const on = t >= (at[j] ?? 0)
      s.classList.toggle('on', on)
      if (on) last = s
    })
    // caret rides right after the last revealed word
    const caret = el.querySelector<HTMLElement>('.ni-caret')
    if (caret) {
      const w = last as HTMLElement | null
      caret.style.opacity = w ? '' : '0'
      if (w) caret.style.transform = `translate(${w.offsetLeft + w.offsetWidth}px, ${w.offsetTop}px)`
    }
  })
  const spring = reduced ? { duration: 0.15 } : { type: 'spring' as const, stiffness: 380, damping: 24 }

  return (
    <div className="notify v2" style={{ ...baseVars(settings, palette), '--glow': palette.vivid } as React.CSSProperties}>
      <NotifyBackdrop src={art} tint={palette.base} reduced={reduced} title={track.title} artist={track.artist} />
      <motion.div className={`ni-island ${open && !reduced ? 'open' : ''}`} layout transition={{ type: 'spring', stiffness: 420, damping: 30 }}>
        <img src={art} alt="" />
        <AnimatePresence initial={false}>
          {open && line && (
            <motion.span key="txt" className="ni-island-text" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              <b>{from}</b>
            </motion.span>
          )}
        </AnimatePresence>
        <span className="ni-bars" aria-hidden="true"><i /><i /><i /></span>
      </motion.div>

      <div className="ni-stack">
        <AnimatePresence initial={false} mode="popLayout">
          {line && (
            <motion.div
              key={line.index}
              className="ni-card fresh"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -64, scaleX: 0.3, scaleY: 0.3, borderRadius: 40 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scaleX: 1, scaleY: 1, borderRadius: 24 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.92 }}
              transition={reduced ? { duration: 0.15 } : { ...spring, opacity: { duration: 0.18 } }}
            >
              <span className="ni-art"><img src={art} alt="" /></span>
              <div className="ni-body">
                <p className="ni-head">
                  <span>{from}</span>
                  <span className="ni-time">now</span>
                </p>
                <p ref={takeFresh} className="ni-text">
                  {cues[line.index]?.icon && <span aria-hidden="true">{cues[line.index].icon} </span>}
                  {words.map((w, j) => (
                    <span key={j} className="ntw">{w.text}{w.sp === false ? '' : ' '}</span>
                  ))}
                  <i className="ni-caret" aria-hidden="true" />
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {/* the pile: earlier banners tucked behind, each a little further back */}
        <div className="ni-pile" aria-hidden="true">
          {pile.map((l, k) => (
            <motion.div
              key={l.index}
              className="ni-card tucked"
              layout
              initial={false}
              animate={{ y: 18 + k * 14, scale: 0.95 - k * 0.04, opacity: Math.max(0, 0.6 - k * 0.15) }}
              transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 30 }}
              style={{ zIndex: 1 - k }}
            >
              <span className="ni-art"><img src={art} alt="" /></span>
              <div className="ni-body">
                <p className="ni-head"><span>{from}</span></p>
                <p className="ni-text">{l.text}</p>
              </div>
            </motion.div>
          ))}
        </div>
        {older > 0 && <p className="notify-more">{older + pile.length} earlier</p>}
      </div>
      <p className="sr-only" aria-live="polite">{line?.text ?? ''}</p>
    </div>
  )
}
