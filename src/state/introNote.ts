import { create } from 'zustand'

/** "Lyrics shifted to match this video" with Undo, shown once when an intro shift is applied */
export const useIntroNote = create<{ note: { id: string; ms: number; sure: boolean; at: number } | null }>(() => ({ note: null }))
