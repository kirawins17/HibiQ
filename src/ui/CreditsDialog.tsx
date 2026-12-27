import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence } from 'motion/react'
import LiquidMorphPanel from '@/components/ui/liquid-morph-panel'
import Credits from './CreditCards'
import './liquid.css'

/**
 * The credits from the start page: they swell out of their button like the queue does, over almost the whole
 * window. Everything behind them is inert while they are up; Esc, the X and a press beside them close them.
 */
export default function CreditsDialog({ open, from, onClose }: { open: boolean; from: () => HTMLElement | null; onClose: () => void }) {
  const [app] = useState(() => document.querySelector<HTMLElement>('.app'))
  const host = useRef<HTMLDivElement>(null)
  const act = useRef({ from, onClose })
  act.current = { from, onClose }
  useEffect(() => {
    const el = host.current
    if (!open || !app || !el) return
    const behind = [...app.children].filter((c) => c !== el && !c.hasAttribute('inert') && !c.matches('.drag-strip'))
    behind.forEach((c) => c.setAttribute('inert', ''))
    el.querySelector<HTMLElement>('.lm-x')?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); act.current.onClose() }
      if (e.key !== 'Tab') e.stopPropagation() // HibiQ's own keys rest while they are up
    }
    addEventListener('keydown', key, true)
    return () => {
      removeEventListener('keydown', key, true)
      behind.forEach((c) => c.removeAttribute('inert'))
      act.current.from()?.focus({ preventScroll: true })
    }
  }, [open, app])
  if (!app) return null
  return createPortal(
    <div ref={host} className={`cr-host ${open ? 'open' : ''}`} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <AnimatePresence>
        {open && (
          <LiquidMorphPanel key="credits" className="glassy tinted cr-pop" label="Credits" from={from} barOnTop reduced={!!app.closest('.reduced') || matchMedia('(prefers-reduced-motion: reduce)').matches} onClose={onClose}>
            <Credits />
          </LiquidMorphPanel>
        )}
      </AnimatePresence>
    </div>,
    app,
  )
}
