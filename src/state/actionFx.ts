import { create } from 'zustand'

/**
 * What an action looks like the moment it is done, shown where it happened instead of as another pop-up at
 * the top: a song's cover flies into the queue button, and small jobs (copied, saved, liked) pop a drawn
 * mark at the press. Pop-ups stay for things that have to be read: errors and reasons.
 */
export type MarkIcon = 'check' | 'heart' | 'heart-off' | 'reset' | 'time'
export type Fx =
  | { id: number; kind: 'fly'; art?: string; title: string; word: string; from: { x: number; y: number; size: number } }
  | { id: number; kind: 'mark'; icon: MarkIcon; word: string; at: { x: number; y: number } }

export const useActionFx = create<{ list: Fx[]; said: string }>(() => ({ list: [], said: '' }))
let n = 0
/** at most this many covers in the air; the rest land in the count */
const MAX = 5

const press = { x: 0, y: 0, at: -1e9 }
if (typeof window !== 'undefined') addEventListener('pointerdown', (e) => { press.x = e.clientX; press.y = e.clientY; press.at = performance.now() }, { capture: true, passive: true })

/** where the user just acted: the press, else the focused control, else over the player */
function here(): { x: number; y: number } {
  if (performance.now() - press.at < 1500) return { x: press.x, y: press.y }
  const el = document.activeElement
  const r = el && el !== document.body ? el.getBoundingClientRect() : null
  if (r && r.width > 0 && r.width < innerWidth * 0.6) return { x: r.left + r.width / 2, y: r.top }
  return { x: innerWidth / 2, y: innerHeight - 150 }
}

export function dropFx(id: number) {
  useActionFx.setState((s) => ({ list: s.list.filter((f) => f.id !== id) }))
}

/** a song went into the queue: its cover flies there from `from` (the row it was added from) */
export function flyToQueue(song: { title: string; art?: string }, how: 'queue' | 'next', from?: Element | null) {
  const r = from?.getBoundingClientRect()
  const p = here()
  const at = r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.min(64, Math.max(36, r.width)) } : { ...p, size: 44 }
  const fx: Fx = { id: ++n, kind: 'fly', title: song.title, art: song.art, word: how === 'next' ? 'Up next' : 'In the queue', from: at }
  useActionFx.setState((s) => ({ list: [...s.list, fx].slice(-MAX), said: how === 'next' ? `${song.title} plays next` : `${song.title} added to the queue` }))
}

/** a small job done: a mark where it was pressed. A new one takes the place of the last, so they never pile up */
export function mark(word: string, icon: MarkIcon = 'check') {
  const fx: Fx = { id: ++n, kind: 'mark', icon, word, at: here() }
  useActionFx.setState((s) => ({ list: [...s.list.filter((f) => f.kind !== 'mark'), fx], said: word }))
}
