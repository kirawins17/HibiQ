import { playDetent } from '@/core/chime'
import { usePlayback } from '@/state/playback'

/** small sounds stay out when the listener has muted the music */
export const heard = () => { const m = usePlayback.getState().media; return !m?.muted && m?.volume !== 0 }

/** a button that starts something big says it was pressed at once: it gives, a ring runs out of it, and it clicks */
export function pressed(el: HTMLElement) {
  if (heard()) playDetent()
  if (el.closest('.reduced') || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  el.animate([{ scale: 1 }, { scale: 0.92, offset: 0.3 }, { scale: 1.03, offset: 0.7 }, { scale: 1 }], { duration: 320, easing: 'cubic-bezier(.2, .8, .3, 1)' })
  el.animate([{ outline: '2px solid rgb(255 255 255 / .9)', outlineOffset: '0px' }, { outline: '2px solid rgb(255 255 255 / 0)', outlineOffset: '16px' }], { duration: 460, easing: 'ease-out' })
}
/** long enough to be seen */
export const seenFor = (ms: number) => new Promise((r) => setTimeout(r, ms))
