import { create } from 'zustand'
import { MAC_APP } from './platform'
import { showToast } from '@/state/toast'

export const NOT_ON_MAC = 'This feature is not available on Mac yet'
/**
 * Only the Mac app can lose HibiQ's own YouTube player: there it lives in a small page of the shell's (youtubeFrame.ts).
 * When that page cannot start, or YouTube refuses it (error 153), it stays off until HibiQ is started again.
 */
export const useYouTube = create<{ off: boolean }>(() => ({ off: MAC_APP && !window.hibiq?.player }))
export const youTubeOff = () => useYouTube.getState().off
export function youTubeFailed(why: string) {
  if (!MAC_APP || youTubeOff()) return
  window.hibiq?.log?.(`youtube player: ${why}`)
  useYouTube.setState({ off: true })
}
/** Asked before anything would start that player: says so and answers true when it is known not to work here. */
export function noYouTube(): boolean {
  if (youTubeOff()) showToast(NOT_ON_MAC)
  return youTubeOff()
}
