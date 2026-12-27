import { useCalm } from '@/core/calm'
import { memo, useEffect, useRef, useState, type ComponentType } from 'react'
import { MagnifyingGlass, UsersThree } from '@phosphor-icons/react'
import { requestMenuSection, requestSearch, setQueueOpen, useIntents } from '@/state/intents'
import { useRoom } from '@/core/room'
import { MenuButton } from '@/ui/Menu'
import { useWater } from '@/ui/water'
import './dock.css'

/**
 * The top bar keeps three things (3.12): Search, Listen together, and More (the whole menu).
 * Lyrics, Queue and Style left the top: the player bar holds the queue (Up next), the album button
 * (back to lyrics) and the + fan (Change style); the menu and the keys (/, Q, P, V, S) reach the rest.
 */
export interface DockProps {
  albumOpen: boolean
  openMenu: (e?: { clientX: number; clientY: number }) => void
  closeMenu: () => void
  closeAlbum: () => void
}
type Icon = ComponentType<{ size?: number; weight?: 'regular' | 'bold' | 'fill' }>

function NavBtn({ icon: Ic, label, keys, on, badge, onClick }: { icon: Icon; label: string; keys?: string; on: boolean; badge?: number; onClick: (e: React.MouseEvent) => void }) {
  return (
    <button className={`dock-btn press ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} aria-label={label} aria-keyshortcuts={keys} onClick={onClick}>
      <Ic size={24} weight={on ? 'fill' : 'bold'} />
      <span className="dock-lbl" aria-hidden="true">{label}</span>
      {badge ? <span className="dock-badge" aria-hidden="true">{badge}</span> : null}
    </button>
  )
}

/** the three, in two halves so a wider dock could seat a play button between them */
function useNav({ openMenu, closeMenu }: DockProps) {
  const menuTab = useIntents((s) => s.menuTab)
  const searchOpen = useIntents((s) => s.searchOpen)
  const menuOpen = menuTab !== null
  const inRoom = useRoom((r) => r.status === 'live' || r.status === 'reconnecting')
  const people = useRoom((r) => r.members.length)
  const section = (id: string) => (e: React.MouseEvent) => {
    setQueueOpen(false)
    if (menuOpen && menuTab === id) return closeMenu()
    requestMenuSection(id)
    if (!menuOpen) openMenu(e)
  }
  const left = (
    <NavBtn icon={MagnifyingGlass} label="Search" keys="/" on={searchOpen} onClick={() => { closeMenu(); setQueueOpen(false); requestSearch() }} />
  )
  const right = (
    <>
      <NavBtn icon={UsersThree} label="Listen" on={menuOpen && menuTab === 'together'} badge={inRoom ? people : undefined} onClick={section('together')} />
      <MenuButton open={menuOpen && menuTab !== 'together'} onOpen={(e) => { setQueueOpen(false); openMenu(e) }} onClose={closeMenu} />
    </>
  )
  return { left, right }
}

/**
 * Publishes the nav's real bottom edge as `--nav-bottom` on the root, and `--top-safe` (that plus a
 * 12 px gap) with it, so every style clears the nav by one shared number instead of its own guess.
 * Layout offsets, not the bounding box: the idle hide slides the nav up, and that must not move the
 * styles. A ResizeObserver catches the nav changing size; the window's resize catches it moving.
 */
function useNavBottom(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const root = document.documentElement.style
    let last = -1
    const put = () => {
      let y = el.offsetHeight, n: HTMLElement | null = el
      while (n) { y += n.offsetTop; n = n.offsetParent as HTMLElement | null }
      if (y === last || y <= 0) return
      last = y
      root.setProperty('--nav-bottom', `${y}px`)
      root.setProperty('--top-safe', `${y + 12}px`)
    }
    put()
    const ro = new ResizeObserver(put)
    ro.observe(el)
    addEventListener('resize', put)
    return () => { ro.disconnect(); removeEventListener('resize', put); root.removeProperty('--nav-bottom'); root.removeProperty('--top-safe') }
  }, [ref])
}

/**
 * The top bar in every look: a pill of water (src/ui/water.ts) with three icons, no labels. One tooltip slides between them, shown on hover
 * (after a short wait) and at once on keyboard focus, so the names are a glance away without the
 * bar carrying text. Each button keeps its own aria-label for screen readers.
 */
export const DockNav = memo(function DockNav(p: DockProps) {
  const { left, right } = useNav(p)
  const ref = useRef<HTMLElement>(null)
  const water = useRef<HTMLCanvasElement>(null)
  const lowPower = useCalm((c) => c.on)
  const wet = useWater(ref, water, lowPower)
  useNavBottom(ref)
  const [tip, setTip] = useState<{ x: number; text: string } | null>(null)
  const wait = useRef(0)
  const show = (el: Element | null, now: boolean) => {
    clearTimeout(wait.current)
    const b = el?.closest<HTMLElement>('.dock-btn')
    if (!b || !ref.current) return
    const go = () => {
      const r = b.getBoundingClientRect()
      const n = ref.current!.getBoundingClientRect()
      const keys = b.getAttribute('aria-keyshortcuts')
      const label = (b.getAttribute('aria-label') ?? '').replace(/\s*\(.*\)$/, '')
      setTip({ x: r.left - n.left + r.width / 2, text: keys ? `${label}  ${keys}` : label })
    }
    if (now || tip) go()
    else wait.current = window.setTimeout(go, 350)
  }
  const hide = () => {
    clearTimeout(wait.current)
    setTip(null)
  }
  return (
    <nav
      ref={ref}
      className={`dock-nav ${wet ? 'wet' : ''}`}
      aria-label="Main"
      onPointerOver={(e) => show(e.target as Element, false)}
      onPointerLeave={hide}
      onFocus={(e) => (e.target as HTMLElement).matches(':focus-visible') && show(e.target, true)}
      onBlur={hide}
      onPointerDown={hide}
    >
      {wet && <canvas ref={water} className="dock-water" aria-hidden="true" />}
      {left}
      {right}
      <span className={`dock-tip ${tip ? 'on' : ''}`} role="tooltip" aria-hidden="true" style={{ translate: `${tip?.x ?? 0}px 0` }}>
        {tip?.text}
      </span>
    </nav>
  )
})

/**
 * Press feel for every `.press` button: a ripple from where it was pressed (the scale-down and
 * spring back are CSS). One listener for the whole app.
 */
export function usePressRipple() {
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.press')
      if (!b || (b as HTMLButtonElement).disabled) return
      const r = b.getBoundingClientRect()
      b.style.setProperty('--rx', `${e.clientX - r.left}px`)
      b.style.setProperty('--ry', `${e.clientY - r.top}px`)
      b.classList.remove('rippling')
      void b.offsetWidth
      b.classList.add('rippling')
    }
    window.addEventListener('pointerdown', down, { passive: true })
    return () => window.removeEventListener('pointerdown', down)
  }, [])
}
