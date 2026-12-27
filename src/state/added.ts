import { create } from 'zustand'

/**
 * Styles got from the menu's Get styles panel. A finished download waits for a restart (`pending`): the
 * picker leaves it out until then, as the listener asked. When HibiQ starts again those become `fresh`
 * and carry a Newly added badge in the picker until the style is picked once.
 */
const PENDING = 'hibiq.styles.pending'
const FRESH = 'hibiq.styles.new'
const read = (k: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}
const write = (k: string, v: string[]) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage full: the badge is a nicety */ } }

// at start: what waited for this restart is now here, and new
const startPending = typeof localStorage === 'undefined' ? [] : read(PENDING)
if (startPending.length) {
  write(FRESH, [...new Set([...read(FRESH), ...startPending])])
  write(PENDING, [])
}

export const useAdded = create<{ pending: string[]; fresh: string[] }>(() => ({ pending: [], fresh: typeof localStorage === 'undefined' ? [] : read(FRESH) }))

/** a download from the Get styles panel finished: it joins the picker after the restart */
export function addPending(id: string) {
  const pending = [...new Set([...useAdded.getState().pending, id])]
  useAdded.setState({ pending })
  write(PENDING, pending)
}

/** the style was picked: its Newly added badge goes */
export function seen(id: string) {
  const { fresh } = useAdded.getState()
  if (!fresh.includes(id)) return
  const next = fresh.filter((x) => x !== id)
  useAdded.setState({ fresh: next })
  write(FRESH, next)
}

/** start HibiQ's page again, so the new styles take their place */
export const restartApp = () => location.reload()
