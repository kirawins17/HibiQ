import { useEffect, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode, type RefObject } from 'react'
import { AnimatePresence } from 'motion/react'
import LiquidMorphPanel from '@/components/ui/liquid-morph-panel'
import Bend from './Bend'
import './liquid.css'

/** motion turned off, by the app's own setting or the system's */
const calm = (el: Element | null) => !!el?.closest('.reduced') || matchMedia('(prefers-reduced-motion: reduce)').matches

/** a light on the glass follows the pointer, and a pressed button gives like gel: for any bar with the class `lq` */
export const gel = {
  onPointerMove(e: React.PointerEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(0)}px`)
    e.currentTarget.style.setProperty('--my', `${(e.clientY - r.top).toFixed(0)}px`)
  },
  onPointerDown(e: React.PointerEvent<HTMLElement>) {
    const b = (e.target as Element).closest<HTMLElement>('button')
    if (b && !b.closest('.lm') && !calm(b)) b.animate({ scale: ['1 1', '1.07 .9', '.97 1.05', '1.01 .99', '1 1'] }, { duration: 460, easing: 'cubic-bezier(.3, .7, .3, 1)' })
  },
}

/**
 * A choice on a bar of liquid glass: one drop lies under the pressed button (`aria-pressed`). Pick another
 * and the drop's near edge runs ahead while the far one follows, so it stretches over and settles there.
 * A button marked `data-join` right after the pressed one shares its drop. CSS moves only, and only then.
 */
export function LiquidSeg({ className = '', children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const bar = useRef<HTMLDivElement>(null)
  const drop = useRef<HTMLElement>(null)
  useDrop(bar, drop)
  return (
    <div ref={bar} className={`lq-seg ${className}`} {...(className.includes('lq') ? gel : {})} {...rest}>
      <i ref={drop} className="lq-drop" aria-hidden="true" />
      {children}
    </div>
  )
}

/** the drop's placement for any row of buttons: under the one that is pressed, checked or on */
export function useDrop(bar: RefObject<HTMLElement | null>, drop: RefObject<HTMLElement | null>) {
  const was = useRef<{ el: Element; left: number } | null>(null)
  const place = () => {
    const root = bar.current, d = drop.current
    const on = root?.querySelector<HTMLElement>(':scope > :is([aria-pressed="true"], [aria-checked="true"], [data-state="on"])')
    if (!root || !d) return
    if (!on) return void (was.current = null, delete d.dataset.on)
    const next = on.nextElementSibling as HTMLElement | null
    const end = next?.dataset.join !== undefined ? next : on
    const left = on.offsetLeft
    // it flows to another button; with its own button it just moves along
    d.dataset.dir = was.current && was.current.el !== on ? (left > was.current.left ? 'right' : 'left') : 'none'
    was.current = { el: on, left }
    Object.assign(d.style, { left: `${left}px`, right: `${root.clientWidth - end.offsetLeft - end.offsetWidth}px`, top: `${on.offsetTop}px`, height: `${on.offsetHeight}px` })
    d.dataset.on = '1'
  }
  useLayoutEffect(place) // after every render: the pressed button or the labels may have changed
  useEffect(() => {
    let first = true
    const ro = new ResizeObserver(() => { if (first) first = false; else place() })
    if (bar.current) ro.observe(bar.current)
    void document.fonts?.ready.then(place)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/**
 * The queue's pop-up (liquid-morph-panel.tsx) in glass, growing out of a small button. `root` holds the
 * button and the panel. It closes on its X, on Esc and on a press outside, and gives the focus back.
 */
export function LiquidPop({ open, setOpen, root, opener, label, className, children }: {
  open: boolean
  setOpen: (v: boolean) => void
  root: RefObject<HTMLElement | null>
  /** selector of the button inside `root` */
  opener: string
  label: string
  className: string
  children: ReactNode
}) {
  const button = () => root.current?.querySelector<HTMLElement>(opener) ?? null
  const shut = useRef(setOpen)
  shut.current = setOpen
  useEffect(() => {
    const el = root.current
    if (!open || !el) return
    el.querySelector<HTMLElement>('.lm-body :is([aria-checked="true"], [aria-pressed="true"], button, input)')?.focus({ preventScroll: true })
    const away = (e: PointerEvent) => !el.contains(e.target as Node) && shut.current(false)
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation() // Esc in the app does other things
      shut.current(false)
      el.querySelector<HTMLElement>(opener)?.focus({ preventScroll: true })
    }
    addEventListener('pointerdown', away)
    el.addEventListener('keydown', esc)
    return () => { removeEventListener('pointerdown', away); el.removeEventListener('keydown', esc) }
  }, [open, opener, root])
  return (
    <AnimatePresence>
      {open && (
        <LiquidMorphPanel key="pop" className={`glassy ${className}`} label={label} from={button} left reduced={calm(root.current)} onClose={() => { setOpen(false); button()?.focus({ preventScroll: true }) }}>
          {children}
          {/* after it has grown: until then its outline is still moving */}
          <Bend of=".lm-skin" blur={26} rim={22} pull={30} dim={0.5} wait={850} />
        </LiquidMorphPanel>
      )}
    </AnimatePresence>
  )
}
