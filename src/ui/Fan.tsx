import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react'
import { Plus } from '@phosphor-icons/react'
import { showToast } from '@/state/toast'
import './fan.css'

type Icon = ComponentType<{ size?: number; weight?: 'regular' | 'bold' | 'fill' }>
export interface FanItem {
  id: string
  label: string
  icon: Icon
  /** a switch that is on */
  on?: boolean
  /** why it cannot work right now; it still answers a click, with this */
  why?: string | false
  keys?: string
  run: () => void
}

const STEP = 46
/** how far apart the items sit, so the last one stays below the top bar in a short window */
export const stepFor = (n: number, room: number) => Math.max(38, Math.min(STEP, room / Math.max(1, n - 1)))

/**
 * The + at the end of the player: everything that is not needed every minute blooms out of it. Beads
 * pull away from the button one after another along a curve, and each stretches into its label where it
 * lands; closing, they draw up into beads again and the + swallows them.
 * A menu to the keyboard: arrows move, Enter picks, Esc closes and hands focus back to the +.
 */
export default function Fan({ items, reduced, onOpen }: { items: FanItem[]; reduced: boolean; onOpen?: (box: DOMRect | null) => void }) {
  const [open, setOpen] = useState(false)
  /** the first item's distance along the curve, just clear of the player, and the gap to the next */
  const [at, setAt] = useState({ first: 76, step: STEP })
  const root = useRef<HTMLDivElement>(null)
  const main = useRef<HTMLButtonElement>(null)
  const byKey = useRef(false) // opened from the keyboard: the first item takes focus
  const used = useRef(false) // it has been open: closing may show the + swallowing
  if (open) used.current = true
  const spot = useRef(at)
  spot.current = at
  const told = useRef(onOpen)
  told.current = onOpen
  const list = () => [...(root.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])]
  const close = useCallback((refocus: boolean) => {
    setOpen(false)
    if (refocus) main.current?.focus({ preventScroll: true })
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    const b = main.current!.getBoundingClientRect()
    const zoom = b.width / main.current!.offsetWidth || 1
    const y = b.top + b.height / 2
    const first = (y - (root.current!.closest('.transport') ?? main.current!).getBoundingClientRect().top) / zoom + 28
    setAt({ first, step: stepFor(items.length, (y - 94) / zoom - first) })
  }, [open, items.length])

  useEffect(() => {
    if (!open) return
    if (byKey.current) list()[0]?.focus({ preventScroll: true })
    // the video steps aside for where the items will end up: measured mid-flight they are still short of it
    const t = window.setTimeout(() => {
      const all = list()
      if (!all.length) return
      const b = main.current!.getBoundingClientRect()
      const zoom = b.width / main.current!.offsetWidth || 1
      const width = (Math.max(...all.map((e) => e.offsetWidth)) + 40) * zoom // 40: how far the curve leans left
      const height = (spot.current.first + (all.length - 1) * spot.current.step + 22) * zoom
      const y = b.top + b.height / 2
      told.current?.(new DOMRect(b.right - width, y - height, width, height - b.height / 2))
    }, 40)
    const out = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => {
      const all = list()
      const at = all.indexOf(document.activeElement as HTMLElement)
      const go = { ArrowUp: at + 1, ArrowDown: at < 0 ? 0 : at - 1, Home: all.length - 1, End: 0 }[e.key]
      if (e.key === 'Escape') close(true)
      else if (e.key === 'Tab') return close(false)
      else if (go !== undefined) all[(go + all.length) % all.length]?.focus({ preventScroll: true })
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    addEventListener('pointerdown', out, true)
    addEventListener('keydown', key, true)
    return () => {
      clearTimeout(t)
      removeEventListener('pointerdown', out, true)
      removeEventListener('keydown', key, true)
      told.current?.(null)
    }
  }, [open, reduced, close])

  return (
    <div ref={root} className={`fan ${reduced ? 'still' : ''}`} data-state={open ? 'open' : 'closed'} data-used={used.current || undefined}>
      <AnimatePresence>
        {open && <motion.span key="shade" className="fan-shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }} aria-hidden="true" />}
      </AnimatePresence>
      <div className="fan-items" role={open ? 'menu' : undefined} aria-label={open ? 'More' : undefined}>
        <AnimatePresence>
          {open && items.map((it, i) => {
            const rest = reduced ? { opacity: 0 } : { offsetDistance: '0px', opacity: 0, scale: 0.45 }
            return (
              <motion.button
                key={it.id}
                type="button"
                role={it.on === undefined ? 'menuitem' : 'menuitemcheckbox'}
                aria-checked={it.on}
                aria-disabled={it.why ? true : undefined}
                aria-keyshortcuts={it.keys}
                aria-label={it.why ? `${it.label}: ${it.why}` : it.label}
                tabIndex={-1}
                className={`fan-item ${it.on ? 'on' : ''} ${it.why ? 'off' : ''}`}
                style={{ '--i': i, ...(reduced && { offsetDistance: `${at.first + i * at.step}px` }) } as React.CSSProperties}
                initial={rest}
                animate={reduced ? { opacity: 1 } : { offsetDistance: `${at.first + i * at.step}px`, opacity: 1, scale: 1 }}
                exit={{ ...rest, transition: reduced ? { duration: 0.1 } : { type: 'spring', stiffness: 520, damping: 36, delay: 0.07 + i * 0.016 } }}
                transition={reduced ? { duration: 0.12 } : { type: 'spring', stiffness: 360, damping: 23, delay: (items.length - 1 - i) * 0.026, opacity: { duration: 0.09, delay: (items.length - 1 - i) * 0.026 } }}
                onClick={() => {
                  if (it.why) return showToast(it.why)
                  close(false)
                  it.run()
                }}
              >
                <span className="fan-label">{it.label}{it.keys && <kbd>{it.keys}</kbd>}</span>
                <span className="fan-ico"><it.icon size={18} weight={it.on ? 'fill' : 'bold'} /></span>
              </motion.button>
            )
          })}
        </AnimatePresence>
      </div>
      {open && !reduced && <i className="fan-neck" style={{ height: at.first }} aria-hidden="true" />}
      <button ref={main} type="button" className="tbtn fan-main" aria-haspopup="menu" aria-expanded={open} aria-label={open ? 'Close' : 'More controls'} title={open ? undefined : 'More controls'} onClick={(e) => { byKey.current = e.detail === 0; setOpen((o) => !o) }}>
        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 22 }}><Plus size={20} weight="bold" /></motion.span>
      </button>
    </div>
  )
}
