import { create } from 'zustand'

/**
 * Requests from one part of the UI to another (the command palette asks the menu to open on a section,
 * or the search sheet to open with a query) without reaching into the other component's DOM.
 * `n` changes on every request, so asking twice for the same thing still fires.
 */
interface Intents {
  menuSection: { id: string; n: number } | null
  search: { q: string; n: number } | null
  /** what is open right now, for the dock's active button */
  menuTab: string | null // the menu's section while the menu is open
  searchOpen: boolean
  queueOpen: boolean
  /** the style wheel (src/ui/StyleWheel.tsx) */
  wheelOpen: boolean
  /** the Cast panel (src/ui/CastPanel.tsx) */
  castOpen: boolean
}

export const useIntents = create<Intents>(() => ({ menuSection: null, search: null, menuTab: null, searchOpen: false, queueOpen: false, wheelOpen: false, castOpen: false }))
export const setCastOpen = (castOpen: boolean) => useIntents.setState({ castOpen })
export const setWheelOpen = (wheelOpen: boolean) => useIntents.setState({ wheelOpen })
export const setQueueOpen = (queueOpen: boolean) => useIntents.setState({ queueOpen })

let n = 0
export const requestMenuSection = (id: string) => useIntents.setState({ menuSection: { id, n: ++n } })
export const requestSearch = (q = '') => useIntents.setState({ search: { q, n: ++n } })
