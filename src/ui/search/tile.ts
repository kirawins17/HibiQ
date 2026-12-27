/**
 * The YouTube mini player's window: where it is, how big, and whether it is tucked into the bar.
 * The window is plain DOM made once, because the YouTube iframes inside must never be moved in the
 * page (that reloads them). React only draws the title row into it (YtTile.tsx).
 *
 * Tucked away it keeps playing: the owner asked for that on 13 Dec 2026, knowing YouTube's rules want
 * an embedded player kept in view. Do not turn it back to always visible without asking.
 */
import { create } from 'zustand'
import { save } from '@/state/save'

const KEY = 'hibiq.yt-tile'
export const HEAD = 38
const PAD = 8
const SIZES = [240, 300, 356, 460, 600, 800]
const EDGE = 12

interface Place {
  /** width of the window */
  w: number
  /** the edges it keeps its distance from, so it stays put when the app is resized */
  ax: 'l' | 'r'
  ay: 't' | 'b'
  dx: number
  dy: number
  tucked: boolean
}
function first(): Place {
  const was = localStorage.getItem('hibiq.yt-corner') ?? 'br'
  const start: Place = { w: 356, ax: was.endsWith('l') ? 'l' : 'r', ay: was.startsWith('t') ? 't' : 'b', dx: EDGE, dy: was.startsWith('t') ? 64 : 136, tucked: false }
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Place> | null
    return s && Number.isFinite(s.w) && Number.isFinite(s.dx) && Number.isFinite(s.dy) ? { ...start, ...s } : start
  } catch {
    return start
  }
}
export const useTile = create<Place>(first)
const get = useTile.getState
function put(p: Partial<Place>) {
  useTile.setState(p)
  save(KEY, JSON.stringify(get()))
}

export const heightOf = (w: number) => Math.round(((w - PAD * 2) * 9) / 16) + HEAD + PAD
export function fitWidth(w: number, vw = innerWidth, vh = innerHeight): number {
  const byHeight = ((vh - 120 - HEAD - PAD) * 16) / 9 + PAD * 2
  return Math.round(Math.max(200, Math.min(w, vw - EDGE * 2, byHeight)))
}
/** top left corner for a place, kept inside the window */
export function cornerOf(p: Place, vw = innerWidth, vh = innerHeight) {
  const w = fitWidth(p.w, vw, vh)
  const h = heightOf(w)
  const x = p.ax === 'l' ? p.dx : vw - w - p.dx
  const y = p.ay === 't' ? p.dy : vh - h - p.dy
  return { x: Math.max(EDGE, Math.min(vw - w - EDGE, x)), y: Math.max(EDGE, Math.min(vh - h - EDGE, y)), w, h }
}
/** the place for a corner the owner dropped the window at; near an edge it settles onto it */
export function placeAt(x: number, y: number, w: number, vw = innerWidth, vh = innerHeight): Omit<Place, 'tucked'> {
  const h = heightOf(w)
  const r = vw - w - x
  const b = vh - h - y
  const snap = (d: number) => Math.max(EDGE, d < 44 ? EDGE : Math.round(d))
  return { w, ax: x <= r ? 'l' : 'r', ay: y <= b ? 't' : 'b', dx: snap(Math.min(x, r)), dy: snap(Math.min(y, b)) }
}

/* ---------------- the window's DOM ---------------- */

let win: HTMLElement | null = null
const div = (cls: string, parent?: HTMLElement) => {
  const d = document.createElement('div')
  d.className = cls
  parent?.appendChild(d)
  return d
}
export function windowEl(): HTMLElement {
  if (win) return win
  win = div('yt-win')
  win.setAttribute('role', 'region')
  win.setAttribute('aria-label', 'YouTube player')
  const frame = div('yt-frame', div('yt-float', win))
  div('yt-head', frame)
  div('yt-screen', frame)
  for (const c of ['nw', 'ne', 'sw', 'se']) div(`yt-grip ${c}`, frame).dataset.grip = c
  document.body.appendChild(win)
  win.addEventListener('pointerdown', grab)
  addEventListener('resize', () => layout(false))
  win.toggleAttribute('data-tucked', get().tucked)
  layout(false)
  return win
}
export const screenEl = () => windowEl().querySelector<HTMLElement>('.yt-screen')!
export const headEl = () => windowEl().querySelector<HTMLElement>('.yt-head')!

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !!document.querySelector('.app.reduced')
let dodge = { x: 0, y: 0 }
function layout(glide = true) {
  if (!win) return
  const { x, y, w } = cornerOf(get())
  win.style.setProperty('--w', `${w}px`)
  win.toggleAttribute('data-glide', glide && !calm())
  win.style.transform = `translate3d(${x + dodge.x}px, ${y + dodge.y}px, 0)`
}

/* ---------------- moving and resizing ---------------- */

function grab(e: PointerEvent) {
  const t = e.target as HTMLElement
  const grip = t.closest<HTMLElement>('[data-grip]')?.dataset.grip
  if (e.button || !win || (!grip && (!t.closest('.yt-head') || t.closest('button')))) return
  e.preventDefault()
  const el = win
  const from = cornerOf(get())
  from.x += dodge.x
  from.y += dodge.y
  dodge = { x: 0, y: 0 }
  const [sx, sy] = [e.clientX, e.clientY]
  let now = from
  // the iframe would swallow the pointer, so it lets go of it while the window moves
  document.body.dataset.ytDrag = grip ? 'size' : 'move'
  el.removeAttribute('data-glide')
  el.setPointerCapture(e.pointerId)
  const move = (m: PointerEvent) => {
    const [dx, dy] = [m.clientX - sx, m.clientY - sy]
    if (grip) {
      const grow = grip.includes('e') ? dx : -dx
      const w = fitWidth(from.w + (Math.abs(dy) > Math.abs(dx) ? ((grip.includes('s') ? dy : -dy) * 16) / 9 : grow))
      const h = heightOf(w)
      now = { w, h, x: grip.includes('w') ? from.x + from.w - w : from.x, y: grip.includes('n') ? from.y + from.h - h : from.y }
    } else now = { ...from, x: from.x + dx, y: from.y + dy }
    el.style.setProperty('--w', `${now.w}px`)
    el.style.transform = `translate3d(${now.x}px, ${now.y}px, 0)`
  }
  const drop = () => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', drop)
    el.removeEventListener('pointercancel', drop)
    delete document.body.dataset.ytDrag
    if (now !== from) put(placeAt(now.x, now.y, now.w))
    layout()
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', drop)
  el.addEventListener('pointercancel', drop)
}

/** one size up or down */
export function resize(dir: 1 | -1) {
  const w = fitWidth(get().w)
  const next = dir > 0 ? SIZES.find((s) => s > w + 4) : SIZES.findLast((s) => s < w - 4)
  if (next) put({ w: fitWidth(next) })
  layout()
}
export const canResize = (dir: 1 | -1, w: number) => (dir > 0 ? SIZES.some((s) => s > fitWidth(w) + 4 && fitWidth(s) > fitWidth(w) + 4) : SIZES.some((s) => s < fitWidth(w) - 4))

interface Box { left: number; top: number; right: number; bottom: number }
/**
 * How far the window has to move to clear a panel, by the shortest way that also stays off the
 * player's controls. null: there is no free spot.
 */
export function wayAround(at: { x: number; y: number; w: number; h: number }, panel: Box, keepOff: Box[], vw = innerWidth, vh = innerHeight): { x: number; y: number } | null {
  const gap = 12
  const { w, h } = at
  const hits = (x: number, y: number, r: Box, g: number) => x < r.right + g && x + w > r.left - g && y < r.bottom + g && y + h > r.top - g
  if (!hits(at.x, at.y, panel, gap - 1)) return { x: 0, y: 0 }
  const xs = [at.x, panel.left - gap - w, panel.right + gap, EDGE, vw - w - EDGE]
  const ys = [at.y, panel.top - gap - h, panel.bottom + gap, ...keepOff.map((r) => r.top - gap - h), 76]
  const free = xs
    .flatMap((x) => ys.map((y) => ({ x, y })))
    .filter(({ x, y }) => x >= 4 && y >= 4 && x + w <= vw - 4 && y + h <= vh - 4 && !hits(x, y, panel, gap - 1) && !keepOff.some((r) => hits(x, y, r, 4)))
    .map(({ x, y }) => ({ x: x - at.x, y: y - at.y }))
  free.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))
  return free[0] ?? null
}
/** tucked only because a panel left no room for it: it comes back out when the panel closes */
let aside = false
/** A panel opened (the queue, More): step aside for it. null: it closed, move back. */
export function makeRoom(r: DOMRect | null) {
  dodge = { x: 0, y: 0 }
  if (r && r.width && !get().tucked) {
    const controls = [...document.querySelectorAll('.transport, .retro-deck, .cp-buttons, .cp-disc')].map((e) => e.getBoundingClientRect()).filter((c) => c.width > 4)
    const way = wayAround(cornerOf(get()), r, controls)
    if (way) dodge = way
    else {
      setTucked(true, false)
      aside = true
      return
    }
  } else if (!r && aside) {
    setTucked(false, false)
    return
  }
  layout()
}

/* ---------------- into the bar and out again ---------------- */

/** the button the window tucks into, when one is on screen */
export function homeEl(): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>('[data-yt-home]')) if (el.getBoundingClientRect().width > 4) return el
  return null
}
let moving: Animation | null = null
function flight(): Keyframe[] {
  const { x, y, w, h } = cornerOf(get())
  const t = homeEl()?.getBoundingClientRect() ?? new DOMRect(innerWidth - 60, innerHeight - 60, 40, 24)
  const [cx, cy] = [x + dodge.x, y + dodge.y]
  // the transform scales around the window's centre
  const [tx, ty] = [t.left + t.width / 2 - w / 2, t.top + t.height / 2 - h / 2]
  const s = Math.max(0.04, t.width / w)
  const at = (px: number, py: number, sx: number, sy: number) => `translate3d(${px}px, ${py}px, 0) scale(${sx}, ${sy})`
  return [
    { transform: at(cx, cy, 1, 1), opacity: 1, offset: 0 },
    // it narrows first, like something being drawn into a slot, and only then drops
    { transform: at(cx + (tx - cx) * 0.3, cy + (ty - cy) * 0.16, 0.66, 0.84), opacity: 1, offset: 0.42 },
    { transform: at(cx + (tx - cx) * 0.86, cy + (ty - cy) * 0.74, s * 1.5, s * 2.6), opacity: 0.9, offset: 0.82 },
    { transform: at(tx, ty, s, s), opacity: 0, offset: 1 },
  ]
}
export function setTucked(tucked: boolean, remember = true) {
  const el = windowEl()
  aside = false
  if (get().tucked === tucked) return
  const path = flight()
  if (remember) put({ tucked })
  else useTile.setState({ tucked })
  moving?.cancel()
  const home = homeEl()
  if (calm()) {
    el.toggleAttribute('data-tucked', tucked)
    return layout(false)
  }
  if (!tucked) el.removeAttribute('data-tucked')
  el.removeAttribute('data-glide')
  moving = el.animate(path, { duration: tucked ? 560 : 520, easing: tucked ? 'cubic-bezier(.5, 0, .3, 1)' : 'cubic-bezier(.3, 0, .2, 1)', direction: tucked ? 'normal' : 'reverse' })
  moving.onfinish = () => {
    moving = null
    if (tucked) {
      el.setAttribute('data-tucked', '')
      // the bar takes it in with a small bounce
      homeEl()?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22, .84)' }, { transform: 'scale(.94, 1.08)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' })
    }
  }
  if (!tucked) home?.animate([{ transform: 'scale(1)' }, { transform: 'scale(.86)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' })
}
export const toggleTucked = () => setTucked(!get().tucked)
