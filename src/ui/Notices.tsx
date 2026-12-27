import { useEffect, useRef, type ReactNode } from 'react'
import { useTile } from '@/ui/search/tile'
import './notices.css'

/**
 * The free strip beside the video, or how far to drop below it when neither side has room. A strip
 * narrower than `need` still counts when it is at least `min` wide: the question wraps into it
 * (toast.css, [data-tight]) in place of going under the video, which is drawn above it. `cap` keeps a
 * dropped column clear of the player bar.
 */
export function clearOf(tile: { left: number; right: number; top: number; bottom: number } | null, band: { top: number; bottom: number }, vw: number, need = 300, min = 200, cap = Infinity): { left: number; right: number; drop: number } {
  const none = { left: 0, right: 0, drop: 0 }
  if (!tile || tile.right - tile.left < 4 || tile.bottom < band.top || tile.top > band.bottom) return none
  const half = need / 2 + 12
  if (tile.left >= vw / 2 + half || tile.right <= vw / 2 - half) return none
  if (tile.left >= need + 24) return { left: 0, right: vw - tile.left, drop: 0 }
  if (vw - tile.right >= need + 24) return { left: tile.right, right: 0, drop: 0 }
  // no side is wide enough for the usual width: take the wider one if the question can still fit it
  const [toLeft, toRight] = [tile.left, vw - tile.right]
  if (Math.max(toLeft, toRight) >= min + 24) return toLeft >= toRight ? { left: 0, right: vw - tile.left, drop: 0 } : { left: tile.right, right: 0, drop: 0 }
  // below the video, but never down into the player bar
  return { left: 0, right: 0, drop: Math.min(Math.max(0, tile.bottom - band.top + 10), Math.max(0, cap)) }
}

/**
 * Every notice in one column under the top bar: lyric status, radio, mix, pop-ups (3.12: all of them
 * come from the top). They drop out of the nav pill and stack, so two at once never cover each other,
 * and the column keeps off the video. When one leaves, the menu bubble swallows it (src/ui/swallow.ts).
 */
export default function Notices({ children, hinting }: { children: ReactNode; hinting?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    let wait = 0
    const place = () => {
      const win = document.querySelector('.yt-win:not([data-tucked])')
      const top = el.offsetTop // where it rests, whatever it is moving through now
      const widest = Math.max(300, ...[...el.children].map((c) => (c.firstElementChild ?? c).clientWidth))
      const band = { top, bottom: top + Math.max(60, el.offsetHeight) }
      const bar = document.querySelector('.transport, .retro-deck')?.getBoundingClientRect()
      const cap = (bar?.height ? bar.top : innerHeight) - band.bottom - 12
      const { left, right, drop } = clearOf(win?.getBoundingClientRect() ?? null, band, innerWidth, widest, 200, cap)
      el.style.left = `${left}px`
      el.style.right = `${right}px`
      el.style.setProperty('--drop', `${drop}px`)
      // beside the video: the pop-ups take the strip's width and wrap inside it
      const tight = left > 0 || right > 0
      el.toggleAttribute('data-tight', tight)
      if (tight) el.style.setProperty('--notice-w', `${Math.max(120, innerWidth - left - right - 40)}px`)
      else el.style.removeProperty('--notice-w')
    }
    const later = () => { clearTimeout(wait); place(); wait = window.setTimeout(place, 620) } // again once the video has finished moving
    const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !!el.closest('.app.reduced')
    const NOTE = '.island, .toast, .mixpill'
    const mo = new MutationObserver((recs) => {
      later()
      if (still()) return
      const nav = el.closest('.app')?.querySelector<HTMLElement>('.dock-nav')
      if (!nav) return
      const born = recs.some((r) => [...r.addedNodes].some((n) => n instanceof HTMLElement && n.matches(NOTE)))
      // a notice dropping out of the pill gives it a small push down
      if (born) nav.animate([{ transform: 'none' }, { transform: 'scale(1.02, .94) translateY(2px)' }, { transform: 'scale(.995, 1.02)' }, { transform: 'none' }], { duration: 480, easing: 'ease-out' })
    })
    mo.observe(el, { childList: true, subtree: true })
    const off = useTile.subscribe(later)
    addEventListener('resize', later)
    later()
    return () => { mo.disconnect(); off(); clearTimeout(wait); removeEventListener('resize', later) }
  }, [])
  return <div ref={ref} className={`notices ${hinting ? 'hinting' : ''}`}>{children}</div>
}
