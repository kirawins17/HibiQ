import { useSyncExternalStore } from 'react'

const subscribe = (cb: () => void) => {
  document.addEventListener('visibilitychange', cb)
  return () => document.removeEventListener('visibilitychange', cb)
}
/** false while the window is minimised, hidden or fully covered: videos and sounds stop then */
export const useVisible = () => useSyncExternalStore(subscribe, () => !document.hidden)

// the window has the user's attention: focus here or inside one of its frames (the YouTube player)
const focusSub = (cb: () => void) => {
  const later = () => window.setTimeout(cb, 0) // focus moving into a frame blurs the page first
  addEventListener('focus', later)
  addEventListener('blur', later)
  return () => {
    removeEventListener('focus', later)
    removeEventListener('blur', later)
  }
}
export const useFocused = () => useSyncExternalStore(focusSub, () => document.hasFocus() || document.activeElement?.tagName === 'IFRAME')

const netSub = (cb: () => void) => {
  addEventListener('online', cb)
  addEventListener('offline', cb)
  return () => {
    removeEventListener('online', cb)
    removeEventListener('offline', cb)
  }
}
export const useOnline = () => useSyncExternalStore(netSub, () => navigator.onLine)
