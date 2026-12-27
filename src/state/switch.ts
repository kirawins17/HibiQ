import { useSettings } from './settings'

/**
 * Remembers the moment the listener switched styles, so a style can tell "you just picked me"
 * (play an intro) from "the app opened on me" or "a new song started" (don't).
 */
let last = { id: '', at: -Infinity }
useSettings.subscribe((s, prev) => {
  if (s.style !== prev.style) last = { id: s.style, at: performance.now() }
})

/** true once, within a few seconds of switching to `id` */
export function justSwitchedTo(id: string) {
  if (last.id !== id || performance.now() - last.at > 6000) return false
  last = { id: '', at: -Infinity }
  return true
}
