/** Small helpers shared by the song pickers. Only copies that behaved identically live here. */

/** the promise's value, or `fallback` if it rejects or takes longer than `ms` */
export const within = <T,>(ms: number, p: Promise<T>, fallback: T) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<T>((r) => {
    timer = setTimeout(() => r(fallback), ms)
  })
  return Promise.race([p.catch(() => fallback), late]).finally(() => clearTimeout(timer))
}

/** saved JSON, or `fallback` when there is none or it is broken */
export const readJson = <T,>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback
  } catch {
    return fallback
  }
}

/** a small seeded random (mulberry32): the same numbers for the same seed */
export const rng = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** a title or artist as plain words: lower case, accents kept as base letters, (brackets) dropped, symbols to single spaces */
export const normBracketed = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
