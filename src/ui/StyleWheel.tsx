import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { STYLES } from '@/styles'
import { STYLE_IDS, useSettings, type StyleId } from '@/state/settings'
import { megabytes, usePacks } from '@/state/packs'
import { setWheelOpen, useIntents } from '@/state/intents'
import { makeRoom } from './search/tile'
import { playDetent, playTick } from '@/core/chime'
import { heard } from './press'
import WheelJelly from './WheelJelly'
import type { Palette } from '@/core/palette'
import './stylewheel.css'

const TILT = (5.2 * Math.PI) / 180
/** a clicked name locks once it is this near the notch (in names), and its style loads LOAD ms later, so the click is heard and seen before the loader covers it */
const NEAR = 0.04
const LOAD = 220
const NAMES = STYLE_IDS.map((id) => ({ id, name: STYLES.find((s) => s.id === id)!.name, blurb: STYLES.find((s) => s.id === id)!.blurb }))

const wear = (i: number) => { if (useSettings.getState().style !== NAMES[i].id) useSettings.getState().setStyle(NAMES[i].id as StyleId) }

/** shortest way round from one place on the wheel to another */
export function nearest(from: number, to: number, n: number): number {
  const d = (((to - from) % n) + n) % n
  return from + (d > n / 2 ? d - n : d)
}

/**
 * Change style: a wheel of names down the right edge (after the option-wheel component). Scroll, drag
 * or use the arrows: that only turns it, ticking past each name. A click on a name (or Enter) locks it in, and only then do the
 * lyrics change behind it. A click outside closes it on the style that is locked; Esc puts back the one you came with.
 */
export default function StyleWheel({ reduced, still, palette }: { reduced: boolean; still: boolean; palette: Palette }) {
  const open = useIntents((s) => s.wheelOpen)
  // each leaves on its own: the slower one must not keep the other in the way
  return (
    <>
      <AnimatePresence>{open && <WheelJelly key="jelly" still={still} reduced={reduced} palette={palette} />}</AnimatePresence>
      <AnimatePresence>{open && <Wheel key="wheel" reduced={reduced} />}</AnimatePresence>
    </>
  )
}

function Wheel({ reduced }: { reduced: boolean }) {
  const before = useRef(useSettings.getState().style)
  const start = Math.max(0, STYLE_IDS.indexOf(before.current))
  const n = NAMES.length
  const [at, setAt] = useState(start)
  const locked = useSettings((x) => x.style)
  const pack = usePacks((x) => x.all[NAMES[at].id])
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const s = useRef({ pos: start, to: start, raf: 0, last: 0, name: start, lock: -1, due: -1, rest: 0, snap: 0, drag: null as null | { y: number; from: number; moved: boolean } })
  const calm = useRef(reduced)
  calm.current = reduced

  const paint = useCallback((now: number) => {
    const w = s.current
    const dt = Math.min((now - w.last) / 1000, 0.05)
    w.last = now
    w.pos += (w.to - w.pos) * (calm.current ? 1 : 1 - Math.exp(-dt / 0.11))
    const done = Math.abs(w.to - w.pos) < 0.001
    if (done) w.pos = w.to
    const name = Math.round(w.pos)
    if (name !== w.name) {
      // the notch is flicked by each name that goes by, the way it goes
      if (heard()) playTick()
      if (!calm.current) root.current?.animate([{ rotate: `${name > w.name ? -16 : 16}deg` }, { rotate: '0deg' }], { duration: 130, easing: 'ease-out', pseudoElement: '::after' })
      w.name = name
    }
    const rows = list.current?.children ?? []
    const row = (rows[0] as HTMLElement | undefined)?.offsetHeight ?? 48
    const R = row / TILT
    for (let i = 0; i < rows.length; i++) {
      const el = rows[i] as HTMLElement
      const d = nearest(0, i - w.pos, n)
      const far = Math.abs(d)
      const ang = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, d * TILT))
      el.style.transform = `translate(${(R * (1 - Math.cos(ang)) * 0.9).toFixed(2)}px, calc(${(R * Math.sin(ang)).toFixed(2)}px - 50%)) rotate(${((-ang * 180) / Math.PI).toFixed(3)}deg)`
      el.style.opacity = String(Math.max(0, 1 - far * 0.17))
      el.style.visibility = far > 6 ? 'hidden' : ''
      el.style.setProperty('--near', Math.max(0, 1 - Math.min(far, 1)).toFixed(3))
    }
    if (w.lock >= 0 && Math.abs(w.to - w.pos) < NEAR) lockIn.current(w.lock)
    w.raf = done ? 0 : requestAnimationFrame(paint)
  }, [n])

  /** name `i` was clicked and is at the notch: it locks, and then the style changes */
  const lockIn = useRef((_: number) => {})
  lockIn.current = (i) => {
    const w = s.current
    w.lock = -1
    if (heard()) playDetent()
    if (!calm.current) {
      list.current?.children[i]?.animate([{ scale: 1 }, { scale: 1.045, textShadow: '0 0 26px rgb(255 255 255 / .45)', offset: 0.35 }, { scale: 1 }], { duration: 340, easing: 'cubic-bezier(.2, .8, .3, 1)' })
      root.current?.animate([{ width: '18px' }, { width: '27px', background: '#fff', offset: 0.3 }, { width: '18px' }], { duration: 420, easing: 'cubic-bezier(.2, .8, .3, 1)', pseudoElement: '::after' })
    }
    clearTimeout(w.rest)
    w.rest = window.setTimeout(wear, LOAD, i)
  }

  /** turn to a place on the wheel; only a click locks the name that ends up there */
  const go = useCallback((to: number, snap: boolean, click = false) => {
    const w = s.current
    clearTimeout(w.snap)
    w.to = snap ? Math.round(to) : to
    const i = ((Math.round(w.to) % n) + n) % n
    setAt(i)
    w.lock = w.due = click ? i : -1
    if (!w.raf) {
      w.last = performance.now()
      w.raf = requestAnimationFrame(paint)
    }
  }, [n, paint])

  const close = useCallback((how: 'lock' | 'leave' | 'back') => {
    const w = s.current
    if (how !== 'leave') clearTimeout(w.rest) // a name that has just locked still gets its style
    if (how === 'lock') {
      if (heard()) playDetent()
      wear(((Math.round(w.to) % n) + n) % n)
    } else if (how === 'back') wear(STYLE_IDS.indexOf(before.current))
    else if (w.due >= 0) wear(w.due) // clicked, but still rolling to its place: that click counts
    setWheelOpen(false)
  }, [n])

  useEffect(() => {
    const el = root.current!
    const w = s.current
    const was = document.activeElement as HTMLElement | null
    w.last = performance.now()
    paint(w.last)
    list.current?.focus({ preventScroll: true })
    // where it comes to rest, not where its slide in has got to
    const room = window.setTimeout(() => makeRoom(new DOMRect(innerWidth - el.offsetWidth * 0.86, el.offsetTop, el.offsetWidth * 0.86, el.offsetHeight)), 60)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      go(w.to + Math.max(-1, Math.min(1, (e.deltaMode === 1 ? e.deltaY * 24 : e.deltaY) / 70)), false)
      w.snap = window.setTimeout(() => go(w.to, true), 140)
    }
    // Esc and Enter belong to the wheel while it is up; so does a click anywhere else
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'Enter') return
      e.preventDefault()
      e.stopImmediatePropagation()
      close(e.key === 'Enter' ? 'lock' : 'back')
    }
    const out = (e: PointerEvent) => !el.contains(e.target as Node) && close('leave')
    el.addEventListener('wheel', wheel, { passive: false })
    addEventListener('keydown', key, true)
    addEventListener('pointerdown', out, true)
    return () => {
      cancelAnimationFrame(w.raf)
      w.raf = 0
      clearTimeout(w.snap)
      clearTimeout(room)
      el.removeEventListener('wheel', wheel)
      removeEventListener('keydown', key, true)
      removeEventListener('pointerdown', out, true)
      makeRoom(null)
      if (was?.isConnected) was.focus({ preventScroll: true })
    }
  }, [close, go, paint])

  const drag = {
    onPointerDown: (e: React.PointerEvent) => {
      clearTimeout(s.current.snap) // a click right after a scroll is a click, not the end of the scroll
      s.current.drag = { y: e.clientY, from: s.current.to, moved: false }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = s.current.drag
      if (!d) return
      const dy = e.clientY - d.y
      if (!d.moved && Math.abs(dy) > 4) {
        d.moved = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      if (d.moved) go(d.from - dy / 52, false)
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = s.current.drag
      s.current.drag = null
      if (d?.moved) return go(s.current.to, true)
      const i = [...(list.current?.children ?? [])].indexOf((e.target as HTMLElement).closest('.sw-name') as Element)
      go(i >= 0 ? nearest(Math.round(s.current.to), i, n) : s.current.to, true, true)
    },
    onPointerCancel: () => {
      s.current.drag = null
      go(s.current.to, true)
    },
  }

  return (
    <motion.div ref={root} className="style-wheel" data-locked={NAMES[at].id === locked || undefined} role="dialog" aria-label="Change style" initial={reduced ? { opacity: 0 } : { opacity: 0, x: 90 }} animate={{ opacity: 1, x: 0 }} exit={reduced ? { opacity: 0 } : { opacity: 0, x: 70 }} transition={reduced ? { duration: 0.12 } : { type: 'spring', stiffness: 260, damping: 30 }}>
      <div
        ref={list} className="sw-list" role="listbox" tabIndex={0} aria-label="Styles" aria-activedescendant={`sw-${NAMES[at].id}`} {...drag}
        onKeyDown={(e) => {
          const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 5, PageUp: -5 }[e.key]
          if (by === undefined) return
          e.preventDefault()
          e.stopPropagation()
          go(Math.round(s.current.to) + by, true)
        }}
      >
        {NAMES.map((x) => (
          <div key={x.id} id={`sw-${x.id}`} className="sw-name" role="option" aria-selected={x.id === locked}>{x.name}</div>
        ))}
      </div>
      <p className="sw-blurb">{NAMES[at].blurb}</p>
      <p className="sw-keys"><kbd>Click</kbd> {pack && !pack.have ? `download ${megabytes(pack.left)}` : 'lock in'} <kbd>Esc</kbd> put back</p>
    </motion.div>
  )
}
