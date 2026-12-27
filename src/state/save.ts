import { COMPUTER } from '@/core/platform'
import { showToast } from './toast'

let told = false
/** localStorage.setItem that never throws: with HibiQ's storage full it says so once, and the app goes on */
export function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
    told = false
  } catch {
    if (!told) showToast(`HibiQ has no room left to save your changes. Remove some saved looks or free up space on this ${COMPUTER}.`)
    told = true
  }
}
