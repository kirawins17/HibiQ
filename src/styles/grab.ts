import { save } from '@/state/save'
/**
 * Pick-up-and-put-down for the props in a scene (the Vinyl room's can, candle, photos...). Press to
 * lift (it grows a little and its shadow drops away), drag, and let go: it slides on with the speed
 * you threw it at, slows with table friction, bounces off the table's edges, and never comes to
 * rest on top of the turntable (it is nudged off onto the table). Where you leave it is remembered.
 */
export interface GrabOpts {
  key: string
  /** the area it may rest in (the table), in screen pixels */
  bounds: () => DOMRect
  /** an area it must not rest on (the record deck) */
  avoid?: () => DOMRect | null
  onLift?: (up: boolean) => void
}

export function grab(el: HTMLElement, o: GrabOpts) {
  const saved = JSON.parse(localStorage.getItem(`hibiq.prop.${o.key}`) ?? 'null') as { x: number; y: number } | null
  const pos = { x: saved?.x ?? 0, y: saved?.y ?? 0 }
  let vx = 0, vy = 0, raf = 0, dragging = false, last = { x: 0, y: 0, t: 0 }
  const apply = () => (el.style.translate = `${pos.x.toFixed(1)}px ${pos.y.toFixed(1)}px`)
  apply()

  const settle = () => {
    cancelAnimationFrame(raf)
    const step = () => {
      vx *= 0.9
      vy *= 0.9
      pos.x += vx
      pos.y += vy
      const r = el.getBoundingClientRect(), b = o.bounds()
      // bounce off the edges of the table
      if (r.left < b.left) (pos.x += b.left - r.left), (vx = Math.abs(vx) * 0.4)
      if (r.right > b.right) (pos.x -= r.right - b.right), (vx = -Math.abs(vx) * 0.4)
      if (r.top < b.top) (pos.y += b.top - r.top), (vy = Math.abs(vy) * 0.4)
      if (r.bottom > b.bottom) (pos.y -= r.bottom - b.bottom), (vy = -Math.abs(vy) * 0.4)
      apply()
      if (Math.hypot(vx, vy) > 0.15) raf = requestAnimationFrame(step)
      else {
        // it can't rest on the spinning record: slide it off the deck's nearest edge
        const a = o.avoid?.()
        const cr = el.getBoundingClientRect()
        if (a && cr.right > a.left && cr.left < a.right && cr.bottom > a.top && cr.top < a.bottom) {
          const b = o.bounds()
          // the nearest way off the deck that still leaves it on the table
          const outs = [[a.left - cr.right - 8, 0], [a.right - cr.left + 8, 0], [0, a.top - cr.bottom - 8], [0, a.bottom - cr.top + 8]].filter(
            ([dx, dy]) => cr.left + dx >= b.left && cr.right + dx <= b.right && cr.top + dy >= b.top && cr.bottom + dy <= b.bottom,
          )
          const best = outs.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]))[0] ?? [a.right - cr.left + 8, 0]
          // ease it straight off, as if it slid to the edge and settled
          pos.x += best[0]
          pos.y += best[1]
          el.style.transition = 'translate 420ms cubic-bezier(.2,.8,.2,1)'
          apply()
          window.setTimeout(() => (el.style.transition = ''), 450)
        }
        save(`hibiq.prop.${o.key}`, JSON.stringify(pos))
      }
    }
    raf = requestAnimationFrame(step)
  }

  const down = (e: PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    cancelAnimationFrame(raf)
    dragging = true
    el.setPointerCapture(e.pointerId)
    last = { x: e.clientX, y: e.clientY, t: performance.now() }
    el.classList.add('lifted')
    o.onLift?.(true)
  }
  const move = (e: PointerEvent) => {
    if (!dragging) return
    const now = performance.now()
    const dx = e.clientX - last.x, dy = e.clientY - last.y
    pos.x += dx
    pos.y += dy
    const dt = Math.max(1, now - last.t)
    vx = (dx / dt) * 16
    vy = (dy / dt) * 16
    last = { x: e.clientX, y: e.clientY, t: now }
    apply()
  }
  const up = (e: PointerEvent) => {
    if (!dragging) return
    dragging = false
    el.releasePointerCapture(e.pointerId)
    el.classList.remove('lifted')
    o.onLift?.(false)
    if (performance.now() - last.t > 80) vx = vy = 0 // held still before letting go: just set it down
    settle()
  }
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  return () => {
    cancelAnimationFrame(raf)
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', up)
  }
}
