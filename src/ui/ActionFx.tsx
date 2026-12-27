import { useEffect, useRef } from 'react'
import { dropFx, useActionFx, type Fx, type MarkIcon } from '@/state/actionFx'
import './action-fx.css'

/** Plays what src/state/actionFx.ts asks for. Mounted once in App; never takes a click. */
export default function ActionFx({ reduced }: { reduced: boolean }) {
  const list = useActionFx((s) => s.list)
  const said = useActionFx((s) => s.said)
  return (
    <div className="afx">
      <span className="sr-only" role="status" aria-live="polite">{said}</span>
      {list.map((f) => (f.kind === 'fly' ? <Fly key={f.id} f={f} reduced={reduced} /> : <Mark key={f.id} f={f} reduced={reduced} />))}
    </div>
  )
}

/** the queue button as it can be seen now; null while the bar is hidden */
function queueButton(): { el: HTMLElement; x: number; y: number } | null {
  for (const el of document.querySelectorAll<HTMLElement>('[data-queue]')) {
    const r = el.getBoundingClientRect()
    if (r.width && el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false) return { el, x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  return null
}

/** the cover lifts off its row, arcs over and drops into the queue button, which takes the knock and says so */
function Fly({ f, reduced }: { f: Extract<Fx, { kind: 'fly' }>; reduced: boolean }) {
  const x = useRef<HTMLSpanElement>(null), y = useRef<HTMLSpanElement>(null), tag = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const q = queueButton()
    const to = q ?? { x: innerWidth / 2, y: innerHeight - 90 }
    const dx = to.x - f.from.x, dy = to.y - f.from.y
    const ms = reduced ? 0 : Math.min(860, 480 + Math.hypot(dx, dy) * 0.35)
    const runs: Animation[] = []
    let live = true
    const land = () => {
      if (!live) return
      if (q && !reduced) runs.push(q.el.animate([{ scale: '1 1' }, { scale: '1.22 .8' }, { scale: '.92 1.14' }, { scale: '1.05 .97' }, { scale: '1 1' }], { duration: 460, easing: 'ease-out' }))
      const t = tag.current
      if (!t) return void dropFx(f.id)
      t.style.left = `${Math.min(innerWidth - 70, Math.max(70, to.x))}px`
      t.style.top = `${to.y - 30}px`
      const a = t.animate(reduced ? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }] : [
        { opacity: 0, transform: 'translate(-50%, 12px) scale(.6)' }, { opacity: 1, transform: 'translate(-50%, -100%) scale(1.06)', offset: 0.16 },
        { opacity: 1, transform: 'translate(-50%, -100%) scale(1)', offset: 0.78 }, { opacity: 0, transform: 'translate(-50%, -130%) scale(.96)' },
      ], { duration: 1300, easing: 'ease-out', fill: 'both' })
      runs.push(a)
      a.onfinish = () => dropFx(f.id)
    }
    if (!ms || !x.current || !y.current) {
      if (x.current) x.current.style.opacity = '0'
      land()
    } else {
      // two nested parts with their own easing draw the arc: across at an even pace, up first and then down
      const lift = -Math.min(150, 60 + Math.abs(dx) * 0.18)
      runs.push(x.current.animate([{ transform: 'none' }, { transform: `translateX(${dx}px)` }], { duration: ms, easing: 'cubic-bezier(.45, .05, .55, .95)', fill: 'forwards' }))
      const a = y.current.animate([
        { transform: 'translateY(0) scale(1) rotate(0deg)', easing: 'cubic-bezier(.2, .7, .4, 1)' },
        { transform: `translateY(${Math.min(lift, dy + lift)}px) scale(1.12) rotate(-7deg)`, offset: 0.42, easing: 'cubic-bezier(.6, 0, .85, .4)' },
        { transform: `translateY(${dy}px) scale(.24) rotate(10deg)`, opacity: 1, offset: 0.96 }, { transform: `translateY(${dy}px) scale(.12)`, opacity: 0 },
      ], { duration: ms, fill: 'forwards' })
      runs.push(a)
      a.onfinish = land
    }
    return () => { live = false; runs.forEach((r) => r.cancel()) }
    // it plays once, for the item it was made for
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const s = f.from.size
  return (
    <>
      <span ref={x} className="afx-x" style={{ left: f.from.x - s / 2, top: f.from.y - s / 2, width: s, height: s }} aria-hidden="true">
        <span ref={y} className="afx-cover">{f.art ? <img src={f.art} alt="" /> : <b>{f.title.slice(0, 1)}</b>}</span>
      </span>
      <span ref={tag} className="afx-tag" aria-hidden="true">{f.word}</span>
    </>
  )
}

const DRAW: Record<MarkIcon, string> = {
  check: 'M5 12.5l4.6 4.6L19 7.6',
  heart: 'M12 20s-7.4-4.6-7.4-10A4.1 4.1 0 0 1 12 7.6 4.1 4.1 0 0 1 19.4 10c0 5.4-7.4 10-7.4 10z',
  'heart-off': 'M12 20s-7.4-4.6-7.4-10A4.1 4.1 0 0 1 12 7.6 4.1 4.1 0 0 1 19.4 10c0 5.4-7.4 10-7.4 10zM12 7.6l-2 4 4 1.6-2 4',
  reset: 'M5.5 9.5A7.2 7.2 0 1 1 4.8 13M5 4.8v5h5',
  time: 'M12 4.6a7.4 7.4 0 1 0 0 14.8 7.4 7.4 0 0 0 0-14.8zM12 8.2V12l2.8 1.8',
}

/** a small mark that draws itself at the press, says one or two words and is gone */
function Mark({ f, reduced }: { f: Extract<Fx, { kind: 'mark' }>; reduced: boolean }) {
  useEffect(() => {
    const t = window.setTimeout(() => dropFx(f.id), 1250)
    return () => clearTimeout(t)
  }, [f.id])
  const x = Math.min(innerWidth - 80, Math.max(80, f.at.x)), y = Math.max(64, f.at.y - 18)
  return (
    <span className={`afx-mark is-${f.icon}${reduced ? ' still' : ''}`} style={{ left: x, top: y }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="18" height="18"><path d={DRAW[f.icon]} pathLength={1} /></svg>
      {f.word}
    </span>
  )
}
