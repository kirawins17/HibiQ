import { create } from 'zustand'

/**
 * The achievements, stored on this computer only. The menu draws the panel from `useAchievements`
 * and calls `unlock('pest-control')` once its report table confirms the badge; the easter eggs
 * (eggs.ts) unlock the rest. `icon` is the name of a Phosphor icon.
 */
export type AchievementId = 'pest-control' | 'run-it-back' | 'ku-lo-sa' | 'still-dre' | 'beat-it' | 'tokyo-drift' | 'do-i-wanna-know' | 'dooron-dooron'
export interface Achievement { id: AchievementId; name: string; blurb: string; icon: string }

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'pest-control', name: 'Pest control', blurb: 'A bug you reported got fixed.', icon: 'Bug' },
  { id: 'run-it-back', name: 'Run it back', blurb: '69 tracks in one session.', icon: 'Confetti' },
  { id: 'ku-lo-sa', name: 'Ku Lo Sa', blurb: 'Played Ku Lo Sa with Camila and the sky came in.', icon: 'MicrophoneStage' },
  { id: 'still-dre', name: 'Still D.R.E.', blurb: 'The intro you know by heart.', icon: 'Headphones' },
  { id: 'beat-it', name: 'Beat it', blurb: 'One glove, all the sparkle.', icon: 'Hand' },
  { id: 'tokyo-drift', name: 'Tokyo Drift', blurb: 'Sideways in the right song.', icon: 'Car' },
  { id: 'do-i-wanna-know', name: 'Crawlin\' back', blurb: 'Played Do I Wanna Know? and the whole screen went red.', icon: 'PhoneCall' },
  { id: 'dooron-dooron', name: 'Dooron Dooron', blurb: 'Watching from afar, always.', icon: 'MoonStars' },
]

export const ACHIEVEMENTS_KEY = 'hibiq.achievements'

export function readUnlocked(raw: string | null): Record<string, number> {
  try {
    const o = JSON.parse(raw ?? '{}') as unknown
    if (!o || typeof o !== 'object') return {}
    const out: Record<string, number> = {}
    for (const a of ACHIEVEMENTS) {
      const v = (o as Record<string, unknown>)[a.id]
      if (typeof v === 'number' && Number.isFinite(v)) out[a.id] = v
    }
    return out
  } catch {
    return {}
  }
}

const load = () => {
  try {
    return readUnlocked(localStorage.getItem(ACHIEVEMENTS_KEY))
  } catch {
    return {}
  }
}

export const useAchievements = create<{ unlocked: Record<string, number> }>(() => ({ unlocked: load() }))

/** Unlock one achievement (once). Returns true when it was new; each new one is shown big (eggs.ts watches this store). */
export function unlock(id: AchievementId): boolean {
  const a = ACHIEVEMENTS.find((x) => x.id === id)
  if (!a || useAchievements.getState().unlocked[id]) return false
  const unlocked = { ...useAchievements.getState().unlocked, [id]: Date.now() }
  useAchievements.setState({ unlocked })
  try {
    localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify(unlocked))
  } catch { /* storage full or blocked: it still counts for this session */ }
  return true
}

export const unlockedCount = () => Object.keys(useAchievements.getState().unlocked).length

/** tests and the test hook only */
export function resetAchievements() {
  useAchievements.setState({ unlocked: {} })
  try { localStorage.removeItem(ACHIEVEMENTS_KEY) } catch { /* nothing to clear */ }
}
