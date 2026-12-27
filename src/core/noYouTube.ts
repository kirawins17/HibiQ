import { MAC_APP } from './platform'
import { showToast } from '@/state/toast'

export const NOT_ON_MAC = 'This feature is not available on Mac yet'
/**
 * Asked before anything would start HibiQ's own YouTube player. YouTube refuses a page without a web address behind it
 * (error 153), and the Mac app's page has none: there it says so and answers true.
 */
export function noYouTube(): boolean {
  if (MAC_APP) showToast(NOT_ON_MAC)
  return MAC_APP
}
