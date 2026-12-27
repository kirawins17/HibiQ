/**
 * H: hide everything but the song. The lyrics (or the album), the background and the weather stay;
 * the bars, notices, pointer and video window go, and moving the mouse does not bring them back.
 * H, Esc or a double click does. Never remembered: the app always starts with its controls.
 */
import { create } from 'zustand'
import { setQueueOpen, useIntents } from './intents'
import { clearToasts, showToast, useToast } from './toast'
import { setTucked, useTile } from '@/ui/search/tile'

/** hint: the one line that says how to come back is still up */
export const useBare = create<{ on: boolean; hint: boolean }>(() => ({ on: false, hint: false }))
let hadVideo = false
// the pop-up itself keeps the hint's time
useToast.subscribe((s) => { if (!s.toast && useBare.getState().hint) useBare.setState({ hint: false }) })

export function setBare(on: boolean) {
  if (useBare.getState().on === on) return
  if (on) {
    setQueueOpen(false)
    hadVideo = !useTile.getState().tucked && !!document.querySelector('.yt-win')
    if (hadVideo) setTucked(true, false) // it keeps playing
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    showToast('Everything is hidden. Press H to bring it back', { now: true, brief: true })
    useBare.setState({ on: true, hint: true })
  } else {
    useBare.setState({ on: false, hint: false })
    clearToasts()
    if (hadVideo) setTucked(false, false)
    hadVideo = false
  }
}

/** keys that would open something; while everything is hidden they do nothing */
const OPENS = new Set(['/', '?', 'p', 'g'])
/** what a key does while everything is hidden: come back, be swallowed, or act as usual */
export function bareKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): 'back' | 'swallow' | 'pass' {
  const k = e.key.toLowerCase()
  const mod = e.ctrlKey || e.metaKey || e.altKey
  if (k === 'escape' || (k === 'h' && !mod)) return 'back'
  if (k === 'tab' || (mod && k === 'k') || (!mod && OPENS.has(k))) return 'swallow'
  return 'pass'
}

// registered when the app loads, so it goes before every other key listener
if (typeof window !== 'undefined') {
  addEventListener('keydown', (e) => {
    if (!useBare.getState().on) return
    const does = bareKey(e)
    if (does === 'pass') return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (does === 'back' && !e.repeat) setBare(false)
  }, true)
  addEventListener('dblclick', (e) => {
    // the strip along the top is the window's title bar: a double click there resizes the window
    if (useBare.getState().on && !(e.target as HTMLElement).closest?.('.drag-strip')) setBare(false)
  })
}

/** H, the menu and the palette all come here; a song has to be on, and nothing may be open */
export function hideAll() {
  if (useIntents.getState().searchOpen) return
  setBare(true)
}
