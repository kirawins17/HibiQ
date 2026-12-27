import { useEffect, useRef } from 'react'
import { X } from '@phosphor-icons/react'
import './kinetic-strip-nav.css'

/** after a pick the panel tucks itself away this soon, whatever the pointer does (ms) */
const STAY = 500

export interface StripSection { id: string; label: string; parts: { id: string; label: string }[] }

/**
 * The menu's way round: a strip down the left edge that is one big button. MENU stands on it, and behind it,
 * under a tinted tape, the section names run past without end (only for show). Pressing it sends three
 * panels out from the left, one after the other, over a part of the window. A name on the last one opens its
 * page beside the panel, folds out that page's parts under it; the panel then tucks itself away. A part goes
 * straight there and tucks it all away at once.
 *
 * The layered panels and the rising words follow a "kinetic navigation" component the owner picked, written
 * again for the left edge in HibiQ's colours. Everything moves by transform and opacity, with CSS alone.
 */
export default function KineticStripNav({ sections, value, open, onOpen, onPick, onPart }: {
  sections: StripSection[]
  value: string
  open: boolean
  onOpen: (open: boolean) => void
  onPick: (id: string) => void
  onPart: (section: string, part: string) => void
}) {
  const strip = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const was = useRef(open)
  const timer = useRef(0)
  const count = () => {
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => onOpen(false), STAY)
  }
  useEffect(() => () => clearTimeout(timer.current), [open])
  // the keyboard goes with it: onto the open section's name when the panel comes out, back to the strip when it tucks away
  useEffect(() => {
    if (was.current === open) return
    was.current = open
    if (open) (list.current?.querySelector<HTMLElement>('[aria-expanded="true"]') ?? list.current?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
    else if (!document.activeElement || document.activeElement === document.body || document.activeElement.closest('.ks-over')) strip.current?.focus({ preventScroll: true })
  }, [open])
  const arrows = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    const all = [...list.current!.querySelectorAll<HTMLElement>('button')].filter((b) => !b.closest('[inert]'))
    e.preventDefault()
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus()
  }
  const now = sections.find((s) => s.id === value)
  const run = sections.map((s) => <span key={s.id} data-on={s.id === value || undefined}>{s.label}</span>)
  return (
    <div className="ks" data-open={open || undefined}>
      <div className="ks-scrim" aria-hidden="true" onClick={() => onOpen(false)} />
      <nav className="ks-over" inert={!open} aria-label="Menu sections">
        <span className="ks-panel" aria-hidden="true" />
        <span className="ks-panel" aria-hidden="true" />
        <span className="ks-panel" aria-hidden="true" />
        <button type="button" className="ks-x" onClick={() => onOpen(false)} aria-label="Tuck the menu away"><X size={22} weight="bold" /></button>
        <ul className="ks-list" ref={list} onKeyDown={arrows}>
          {sections.map((s, i) => {
            const on = s.id === value
            return (
              <li key={s.id} style={{ '--i': i } as React.CSSProperties} data-on={on || undefined}>
                <button type="button" className="ks-link" aria-expanded={on} aria-controls={`ks-${s.id}`} onClick={(e) => { e.currentTarget.focus({ preventScroll: true }); onPick(s.id); count() }}>
                  <span className="ks-word">{s.label}</span>
                </button>
                <div className="ks-fold" id={`ks-${s.id}`} inert={!on}>
                  <ul>
                    {s.parts.map((p, k) => <li key={p.id} style={{ '--k': k } as React.CSSProperties}><button type="button" className="ks-part" onClick={() => onPart(s.id, p.id)}>{p.label}</button></li>)}
                  </ul>
                </div>
              </li>
            )
          })}
        </ul>
      </nav>
      <button ref={strip} type="button" className="ks-strip" aria-expanded={open} aria-label={open ? 'Tuck the menu away' : `Menu${now ? `, ${now.label} is open` : ''}`} onClick={() => onOpen(!open)}>
        {/* two runs of the names, end to end: when the first has gone by, the second stands where it began */}
        <span className="ks-run" aria-hidden="true"><span>{run}</span><span>{run}</span><span>{run}</span></span>
        <span className="ks-tape" aria-hidden="true" />
        <span className="ks-menu" aria-hidden="true">Menu</span>
        <img className="ks-q" src="/brand/hibiq-q-pixel.png" alt="" width={40} height={32} draggable={false} />
      </button>
    </div>
  )
}
