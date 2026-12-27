import { create } from 'zustand'
import { GAP, HOLD, LATE } from './noticeTime'

export interface Toast { id: number; text: string; icon?: 'heart' | 'heart-off'; art?: string }
interface More extends Omit<Toast, 'id' | 'text'> {
  /** pop-ups about the same thing change the words of the one that is up, or waits, in place of queuing */
  about?: string
  /** takes the place of whatever is up, and of all that waits */
  now?: boolean
  /** leaves after HOLD whatever its length, also under the pointer */
  brief?: boolean
}
type Item = Omit<Toast, 'id'> & { about: string; brief?: boolean }

/** the one pop-up at a time, from anywhere in the app */
export const useToast = create<{ toast: Toast | null }>(() => ({ toast: null }))
let n = 0
let timer = 0
/** what the pop-up on screen is about, whether it is a brief one, and whether it stands still yet */
let up = ''
let short = false
let still = false
/** the last one is on its way out: the next waits until it is gone */
let leaving = false
let waiting: Item[] = []
/** more than this many waiting is old news: the oldest go */
const QUEUE = 2

/** how long a pop-up stays: long enough to read it at an easy pace, and never under 3 seconds */
export const readTime = (text: string) => Math.min(9000, Math.max(HOLD, 1500 + text.length * 60))
/** says whether someone is still on the pop-up (the pointer rests on it); set by src/ui/Toast.tsx */
export const reading = { now: () => false }

function put({ about, brief = false, ...t }: Item, id?: number) {
  leaving = false
  up = about
  short = brief
  if (id === undefined) still = false
  useToast.setState({ toast: { id: id ?? ++n, ...t } })
  read()
}
/** the pop-up on screen stands still: its time counts from now (src/ui/Toast.tsx) */
export function settled() {
  still = true
  if (!leaving) read()
}
function read() {
  clearTimeout(timer)
  const t = useToast.getState().toast
  if (!t) return
  const leave = () => {
    if (!short && reading.now()) timer = window.setTimeout(leave, 700)
    else dismiss()
  }
  timer = window.setTimeout(leave, (short ? HOLD : readTime(t.text)) + (still ? 0 : LATE))
}
function dismiss() {
  clearTimeout(timer)
  useToast.setState({ toast: null })
  leaving = true
  timer = window.setTimeout(() => {
    leaving = false
    const next = waiting.shift()
    if (next) put(next)
  }, GAP)
}

export function showToast(text: string, { about = text.replace(/ (on|off)$/, ''), now, ...more }: More = {}) {
  const item: Item = { text, about, ...more }
  const { toast } = useToast.getState()
  waiting = now ? [] : waiting.filter((w) => w.about !== about)
  if (toast && (now || up === about)) put(item, toast.id)
  else if (!now && (toast || leaving)) waiting = [...waiting, item].slice(-QUEUE)
  else put(item)
}
/** the listener is done with them: the one on screen leaves at once, and none comes after it */
export function clearToasts() {
  waiting = []
  if (useToast.getState().toast) dismiss()
}
