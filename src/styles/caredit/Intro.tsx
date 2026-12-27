import { useEffect, useState, type CSSProperties } from 'react'
import { justSwitchedTo } from '@/state/switch'
import { CREATORS } from './pool'
import './intro.css'

/** how long the whole sequence runs; intro.css is written against the same length */
const INTRO_MS = 4400
const HANDLES = CREATORS.slice(0, 8)
const TITLE = [...'Car edit']
// rev counter: ticks over 240 degrees, the last ones in the red
const TICKS = Array.from({ length: 25 }, (_, i) => ({ a: -120 + i * 10, big: i % 3 === 0, red: i >= 19 }))

// module level, so a remount (the style's code finishing loading) carries on with the same run
let startedAt = -Infinity
let pickedAt = -Infinity
const running = () => performance.now() - startedAt < INTRO_MS

/**
 * The opening credits: the rev counter sweeps as it does when the ignition turns, the headlights
 * flick on, the title arrives at speed and brakes, the creators are credited, and the frame splits
 * on a slant to show the first edit. Plays once, only when Car edit has just been picked, and waits
 * for the menu to close.
 */
export default function Intro({ reduced }: { reduced: boolean }) {
  const [skip, setSkip] = useState<number | null>(null) // ms already played; null = not showing
  useEffect(() => {
    if (justSwitchedTo('caredit')) pickedAt = performance.now()
    if (!running() && performance.now() - pickedAt > 60000) return
    let end = 0
    const wait = window.setInterval(() => {
      if (!running()) {
        if (document.querySelector('.menu-reveal.open, .menu-reveal.closing')) return
        startedAt = performance.now()
        pickedAt = -Infinity
      }
      clearInterval(wait)
      const played = performance.now() - startedAt
      setSkip(played)
      end = window.setTimeout(() => setSkip(null), INTRO_MS - played)
    }, 60)
    return () => {
      clearInterval(wait)
      clearTimeout(end)
    }
  }, [])
  if (skip === null) return null
  return (
    <div className={`ci ${reduced ? 'still' : ''}`} role="presentation" style={{ '--skip': `${-Math.round(skip)}ms` } as CSSProperties}>
      <i className="ci-half a" />
      <i className="ci-half b" />
      <div className="ci-stage">
        <svg className="ci-rev" viewBox="-110 -110 220 220" aria-hidden="true">
          {TICKS.map((t) => <line key={t.a} className={t.red ? 'red' : ''} x1="0" x2="0" y1={t.big ? -82 : -90} y2="-100" strokeWidth={t.big ? 3 : 1.5} transform={`rotate(${t.a})`} />)}
          <g className="ci-needle"><path d="M-2.6 14 L-1 -78 H1 L2.6 14 Z" /></g>
          <circle r="8" />
        </svg>
        <i className="ci-lamp l" />
        <i className="ci-lamp r" />
        <div className="ci-rush" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} style={{ '--i': i } as CSSProperties} />)}</div>
        <div className="ci-card">
          <p className="ci-title" aria-label="Car edit">
            {TITLE.map((ch, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{ch === ' ' ? '\u00a0' : ch}</span>)}
          </p>
          <i className="ci-tail" />
          <p className="ci-by">Edits by</p>
          <p className="ci-names">{HANDLES.map((h, i) => <span key={h} style={{ '--i': i } as CSSProperties}>@{h}</span>)}</p>
          <p className="ci-src">Played from their YouTube channels</p>
        </div>
      </div>
    </div>
  )
}
