/**
 * YouTube Data API quota, counted on this PC. Google gives a key 10,000 units a day, reset at
 * midnight Pacific time; search.list costs 100 units and videos.list 1. Every call that spends units
 * goes through `spend()`, tagged with the feature that asked for it, so the menu can show where the
 * day's quota went and the background features (mix, transitions) can stop before search runs dry.
 */
const DAILY_UNITS = 10_000
export const COST = { search: 100, videos: 1 } as const
export type Feature = 'search' | 'resolve' | 'mix' | 'transitions' | 'intro'

const KEY = 'hibiq.yt-quota'
/** the quota day: Google resets at midnight in Los Angeles */
const quotaDay = (now = Date.now()) => new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })

interface Ledger { day: string; used: Partial<Record<Feature, number>>; calls: Partial<Record<Feature, number>> }
function read(now = Date.now()): Ledger {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Ledger | null
    if (l && l.day === quotaDay(now)) return l
  } catch {
    /* a broken entry starts a fresh day */
  }
  return { day: quotaDay(now), used: {}, calls: {} }
}

export function spend(feature: Feature, units: number, now = Date.now()) {
  const l = read(now)
  l.used[feature] = (l.used[feature] ?? 0) + units
  l.calls[feature] = (l.calls[feature] ?? 0) + 1
  try {
    localStorage.setItem(KEY, JSON.stringify(l))
  } catch {
    /* storage is full: counting must not stop the search */
  }
  if (import.meta.env.DEV) console.info(`[quota] ${feature} +${units} (today ${usedToday(now)})`)
}
const usedToday = (now = Date.now()) => Object.values(read(now).used).reduce((a, b) => a + (b ?? 0), 0)

/**
 * Background features keep a reserve for the person's own searches: the mix may use the day up to
 * 60%, transitions up to 30%. Searching and playing what you picked is never blocked here.
 */
const CAP: Partial<Record<Feature, number>> = { mix: 0.6, transitions: 0.3, intro: 0.8 }
export function canSpend(feature: Feature, units: number, now = Date.now()) {
  const cap = CAP[feature]
  if (cap === undefined) return true
  return usedToday(now) + units <= DAILY_UNITS * cap
}
