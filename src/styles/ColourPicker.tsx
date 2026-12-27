import { useRef, useState, type ReactNode } from 'react'
import { gel, LiquidPop } from '@/ui/Liquid'
import './colour-picker.css'

export interface ColourSet { id: string; name: string; /** CSS background of its round swatch */ swatch: string }
type Point = { x: number; y: number }

const middle = (el: Element): Point => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

/** a style's own colour sets: a glass button at the top left that pours out into a two-column list (Type Garden, Whiplash) */
export default function ColourPicker({ label, sets, id, pick, children }: { label: string; sets: ColourSet[]; id: string; pick: (id: string, from: Point) => void; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const now = sets.find((g) => g.id === id) ?? sets[0]
  const onKey = (e: React.KeyboardEvent) => {
    // Space and arrows stay here: the app uses them for play/pause and switching styles
    if (e.key === ' ' || e.key === 'Enter') e.stopPropagation()
    const step = { ArrowRight: 1, ArrowDown: 2, ArrowLeft: -1, ArrowUp: -2 }[e.key]
    if (!step || !(e.target as HTMLElement).matches('[role="radio"]')) return
    e.preventDefault()
    e.stopPropagation()
    const i = (sets.findIndex((g) => g.id === id) + step + sets.length) % sets.length
    const to = root.current?.querySelectorAll<HTMLElement>('[role="radio"]')[i]
    if (to) pick(sets[i].id, middle(to))
    to?.focus({ preventScroll: true })
  }
  return (
    <div ref={root} className={`sets ${open ? 'open' : ''}`} onKeyDown={onKey}>
      <button type="button" className="sets-open lq" {...gel} aria-expanded={open} aria-label={`${label}: ${now.name}`} onClick={() => setOpen(!open)}>
        <Swatch set={now} />
        {now.name}
      </button>
      <LiquidPop open={open} setOpen={setOpen} root={root} opener=".sets-open" label={label} className="sets-list">
        <div role="radiogroup" aria-label={label}>
          {sets.map((g) => (
            <button key={g.id} type="button" role="radio" aria-checked={g.id === id} tabIndex={g.id === id ? 0 : -1} onClick={(e) => pick(g.id, e.detail ? { x: e.clientX, y: e.clientY } : middle(e.currentTarget))}>
              <Swatch set={g} />
              {g.name}
            </button>
          ))}
        </div>
        {children}
      </LiquidPop>
    </div>
  )
}

const Swatch = ({ set }: { set: ColourSet }) => <span className="sets-sw" aria-hidden="true" style={{ background: set.swatch }} />
