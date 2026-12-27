import { useCallback, useEffect, useRef, useState } from 'react'
import { MENU_GROUPS, groupOfPart } from '@/ui/paletteItems'
import { AREA, GRAB, makeGrip, R0, R_SMALL, type Grip } from '@/ui/qGrip'
import { fanAt, GAP, home, overFan, TAIL, toPx, toSpot, useSpot, type Box, type Fan } from '@/ui/qPlace'
import './menu-dial.css'

/** this far from where it was pressed, a press is a drag */
const SLOP = 6
/** how near the window's edge the Q's middle may come */
const edge = (small: boolean) => (small ? R_SMALL : R0) + 8
const tight = () => innerWidth <= 760
const PLAYER = '.transport, .retro-deck, .circle-player'

const lastGroup = () => {
  try {
    return groupOfPart(JSON.parse(localStorage.getItem('hibiq.menuTab') ?? '"style"') as string)
  } catch {
    return 'style'
  }
}

/** what the Q must not pull a pointer away from */
const BUSY = '.transport, .retro-deck, .circle-player, .egg-note, .egg-media, button, a, input, textarea, iframe, [role=slider], [role=dialog]'

/**
 * The menu's door: the Q, whole, wherever its owner has dragged it. A pointer that comes near is caught by
 * its strands and drawn in, and the five groups come out on those same strands, to the side that has room;
 * the Q's tail points at the one you are on and the Venom closes round it. Picking one opens the menu there.
 * A tap, Enter or Space opens it too, then the arrows walk the words and Esc puts them away. Press and pull
 * to move it (Shift and the arrows do the same); it stays there (qPlace.ts), also after a restart.
 *
 * A page cannot move the real mouse pointer. While it is held, the pointer is hidden and a drawn hand
 * stands in for it; a press then counts as a press on the Q, which is where the hand is.
 */
export default function MenuDial({ hidden, reduced, onPick }: { hidden: boolean; reduced: boolean; onPick: (id: string, at: { clientX: number; clientY: number }) => void }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(lastGroup)
  // opened by a press or a key: the pointer wandering off does not close it
  const pinned = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const tab = useRef<HTMLButtonElement>(null)
  const fan = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const grip = useRef<Grip | null>(null)
  const act = useRef({ caught: () => {} })
  const spot = useSpot((s) => s.spot)
  const at = useRef({ x: 0, y: 0 })
  const fanned = useRef<Fan>({ angles: MENU_GROUPS.map(() => 0), flip: [] })
  const reach = useRef(300)
  const drag = useRef<{ id: number; x0: number; y0: number; dx: number; dy: number; held: boolean; on: boolean; t: number } | null>(null)

  const show = useCallback(() => { setActive(lastGroup()); setOpen(true) }, [])
  const close = useCallback(() => { pinned.current = false; setOpen(false) }, [])
  act.current.caught = show

  useEffect(() => {
    const lines = [...fan.current!.querySelectorAll<HTMLElement>('.qfan-line')]
    const q = makeGrip({
      cv: cv.current!,
      count: MENU_GROUPS.length,
      grow: (i, g) => lines[i].style.setProperty('--g', g.toFixed(3)),
      caught: () => act.current.caught(),
      hold: (on) => document.documentElement.classList.toggle('q-held', on),
    })
    grip.current = q
    addEventListener('resize', q.resize)
    return () => { removeEventListener('resize', q.resize); q.stop(); grip.current = null }
  }, [])
  useEffect(() => grip.current?.still(reduced), [reduced])
  useEffect(() => grip.current?.aim(MENU_GROUPS.findIndex((g) => g.id === active)), [active])
  useEffect(() => grip.current?.open(open), [open])
  useEffect(() => { if (hidden) close() }, [hidden, close])

  /** put the Q at its place and lay the words out to the side that has room */
  const lay = useCallback(() => {
    const el = root.current
    const app = el?.closest('.app')
    if (!el || !app) return
    const small = tight(), r = small ? R_SMALL : R0, [w, h] = [innerWidth, innerHeight]
    const chosen = useSpot.getState().spot
    const p = app.querySelector<HTMLElement>(PLAYER)
    const pr = p?.offsetWidth ? p.getBoundingClientRect() : null
    // the player's place in the layout, not on screen: a bar that is tucked away right now still comes back there
    const player = pr && p ? { left: pr.left, top: p.offsetTop, right: pr.right, bottom: p.offsetTop + p.offsetHeight } : null
    const to = chosen ? toPx(chosen, w, h, edge(small)) : home(player, h, r)
    at.current = to
    el.style.setProperty('--x', `${to.x.toFixed(1)}px`)
    el.style.setProperty('--y', `${to.y.toFixed(1)}px`)
    el.toggleAttribute('data-small', small)
    const words = [...el.querySelectorAll<HTMLElement>('.qfan-line')]
    const lens = words.map((l) => l.querySelector<HTMLElement>('.w')!.offsetWidth)
    const nav = app.querySelector('.dock-nav')?.getBoundingClientRect()
    const f = fanAt(to, { w, h }, lens, [player, nav].filter((b): b is Box & DOMRect => !!b && b.right > b.left))
    fanned.current = f
    reach.current = GAP + Math.max(...lens) + TAIL + 30
    words.forEach((l, i) => { l.style.setProperty('--a', `${f.angles[i]}deg`); l.toggleAttribute('data-flip', f.flip[i]) })
    grip.current?.lay(f.angles, lens, parseFloat(getComputedStyle(words[0]).fontSize), small)
  }, [])
  useEffect(lay, [lay, spot])
  useEffect(() => { if (open) lay() }, [open, lay])
  useEffect(() => {
    const app = root.current?.closest('.app')
    if (!app) return
    let live = true
    const again = () => { if (live && !drag.current?.on) lay() }
    const ro = new ResizeObserver(again)
    const watch = () => {
      ro.disconnect()
      ro.observe(app)
      const p = app.querySelector(PLAYER)
      if (p) ro.observe(p)
      again()
    }
    const mo = new MutationObserver(watch)
    mo.observe(app, { childList: true })
    watch()
    void document.fonts?.ready.then(again)
    return () => { live = false; ro.disconnect(); mo.disconnect() }
  }, [lay])

  // one throttled distance check instead of an invisible hover area over the lyrics
  useEffect(() => {
    if (hidden) return
    let raf = 0
    let leave = 0
    let ptr = { x: 0, y: 0, busy: false }
    // opened by a catch, the pointer may stand outside the fan: it counts as over it until it moves on
    let from: { x: number; y: number } | null = null
    const check = () => {
      raf = 0
      const dx = ptr.x - at.current.x, dy = ptr.y - at.current.y
      if (!open) {
        grip.current?.pointer(ptr.busy ? null : [dx, dy])
        if (reduced && !drag.current && Math.hypot(dx, dy) < R0 + 4) show()
        return
      }
      from ??= { x: ptr.x, y: ptr.y }
      const waiting = Math.hypot(dx, dy) < GRAB && Math.hypot(ptr.x - from.x, ptr.y - from.y) < 24
      grip.current?.pointer([dx, dy])
      if (pinned.current || waiting || overFan(dx, dy, fanned.current.angles, reach.current)) {
        clearTimeout(leave)
        leave = 0
      } else if (!leave) leave = window.setTimeout(close, 240)
    }
    const el = root.current!
    /** the Q goes where the hand goes; a hand that was holding it from afar closes in on the way */
    const haul = (e: PointerEvent) => {
      const d = drag.current!
      if (!d.on) {
        if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < SLOP) return
        d.on = true
        grip.current?.pointer(null)
        close()
        el.setAttribute('data-drag', '')
        document.documentElement.classList.add('q-haul')
      }
      if (d.held) { d.dx *= 0.86; d.dy *= 0.86 }
      const m = edge(tight()), now = performance.now(), dt = Math.max(8, now - d.t) / 1000
      const x = Math.min(innerWidth - m, Math.max(m, e.clientX + d.dx)), y = Math.min(innerHeight - m, Math.max(m, e.clientY + d.dy))
      grip.current?.carry([(x - at.current.x) / dt, (y - at.current.y) / dt])
      at.current = { x, y }
      d.t = now
      el.style.setProperty('--x', `${x.toFixed(1)}px`)
      el.style.setProperty('--y', `${y.toFixed(1)}px`)
      clearTimeout(stopped)
      stopped = window.setTimeout(() => drag.current?.on && grip.current?.carry([0, 0]), 60)
    }
    let stopped = 0
    const drop = (e: PointerEvent) => {
      const d = drag.current
      if (!d || d.id !== e.pointerId) return
      drag.current = null
      clearTimeout(stopped)
      if (d.on) {
        grip.current?.carry(null)
        el.removeAttribute('data-drag')
        document.documentElement.classList.remove('q-haul')
        quiet()
        useSpot.getState().put(toSpot(at.current.x, at.current.y, innerWidth, innerHeight, edge(tight())))
      } else if (d.held && e.type === 'pointerup') {
        // the hand is on the Q, so that is what was clicked
        quiet()
        pinned.current = true
        grip.current?.pointer(null)
        show()
        grip.current?.open(true, true)
      }
    }
    /** the click that follows this press belongs to the Q and is used up */
    const quiet = () => {
      const eat = (c: Event) => { c.preventDefault(); c.stopImmediatePropagation() }
      addEventListener('click', eat, { capture: true, once: true })
      setTimeout(() => removeEventListener('click', eat, true), 60)
    }
    const move = (e: PointerEvent) => {
      if (drag.current?.id === e.pointerId) return haul(e)
      if (e.pointerType === 'touch' || e.buttons) return
      const on = e.target instanceof Element ? e.target : null
      ptr = { x: e.clientX, y: e.clientY, busy: !!on?.closest(BUSY) && !root.current?.contains(on) }
      if (!raf) raf = requestAnimationFrame(check)
    }
    const gone = () => grip.current?.pointer(null)
    const down = (e: PointerEvent) => {
      const held = !!grip.current?.grabbed()
      if (e.button === 0 && (held || e.target === tab.current)) {
        drag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: at.current.x - e.clientX, dy: at.current.y - e.clientY, held, on: false, t: performance.now() }
        try { tab.current?.setPointerCapture(e.pointerId) } catch { /* the pointer is already gone */ }
        if (held) { e.preventDefault(); e.stopImmediatePropagation() }
      } else if (open && !root.current?.contains(e.target as Node)) close()
    }
    addEventListener('pointermove', move, { passive: true })
    addEventListener('pointerdown', down, true)
    addEventListener('pointerup', drop, true)
    addEventListener('pointercancel', drop, true)
    document.documentElement.addEventListener('pointerleave', gone)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerdown', down, true)
      removeEventListener('pointerup', drop, true)
      removeEventListener('pointercancel', drop, true)
      document.documentElement.removeEventListener('pointerleave', gone)
      cancelAnimationFrame(raf)
      clearTimeout(leave)
    }
  }, [open, hidden, reduced, show, close])
  useEffect(() => { if (hidden) grip.current?.pointer(null) }, [hidden])

  const lines = () => [...(fan.current?.querySelectorAll<HTMLElement>('.qfan-line') ?? [])]
  const press = (e: React.MouseEvent) => {
    if (open && pinned.current) return close()
    pinned.current = true
    show()
    grip.current?.open(true, true)
    // a click with no pointer behind it is Enter or Space: the lines take focus
    if (e.detail === 0) requestAnimationFrame(() => (lines().find((l) => l.dataset.on !== undefined) ?? lines()[0])?.focus())
  }
  const keys = (e: React.KeyboardEvent) => {
    const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
    if (way && e.shiftKey && e.target === tab.current) {
      // the same move without a mouse
      e.preventDefault()
      e.stopPropagation()
      close()
      const m = edge(tight()), { x, y } = at.current
      return useSpot.getState().put(toSpot(x + way[0] * 24, y + way[1] * 24, innerWidth, innerHeight, m))
    }
    if (!open) return
    const all = lines()
    const i = all.indexOf(document.activeElement as HTMLElement)
    const k = e.key
    if (k === 'Escape') {
      close()
      tab.current?.focus()
    } else if (k === 'Tab') return close()
    else if (k === 'ArrowDown' || k === 'ArrowRight') all[(i + 1) % all.length].focus()
    else if (k === 'ArrowUp' || k === 'ArrowLeft') all[i <= 0 ? all.length - 1 : i - 1].focus()
    else if (k === 'Home') all[0].focus()
    else if (k === 'End') all[all.length - 1].focus()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  const last = lastGroup()
  const pick = (id: string) => {
    const { x, y } = at.current
    close()
    onPick(id, { clientX: x, clientY: y })
  }

  return (
    <div ref={root} className="qdial" data-open={open || undefined} inert={hidden} onKeyDown={keys}>
      <canvas ref={cv} className="q-metal" style={{ width: AREA * 2, height: AREA * 2, left: -AREA, top: -AREA }} aria-hidden="true" />
      {/* role only while open: the app leaves Esc to any menu it finds in the page */}
      <div ref={fan} id="menu-fan" className="qfan" data-open={open || undefined} role={open ? 'menu' : undefined} aria-label="Menu sections" inert={!open}>
        {MENU_GROUPS.map((g) => (
          <button
            key={g.id}
            role="menuitem"
            tabIndex={-1}
            className="qfan-line"
            data-on={g.id === active ? '' : undefined}
            data-last={g.id === last ? '' : undefined}
            onPointerEnter={(e) => e.pointerType !== 'touch' && setActive(g.id)}
            onFocus={() => setActive(g.id)}
            aria-label={`${g.label}, ${g.note}`}
            onClick={() => pick(g.id)}
          >
            <span className="qfan-word"><span className="w">{g.label}</span></span>
          </button>
        ))}
      </div>
      <button ref={tab} id="qtab" className="qtab-btn" aria-label="Menu" title="Menu. Drag to move it" aria-keyshortcuts="Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight" aria-haspopup="menu" aria-expanded={open} aria-controls="menu-fan" onClick={press} />
    </div>
  )
}
