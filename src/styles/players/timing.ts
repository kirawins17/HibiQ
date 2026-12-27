import { levels } from '@/core/audio'
import type { Line } from '@/core/lyrics/types'

/** Pure timing and layout helpers shared by Click Wheel, the retro deck and the player bar. */

/** m:ss, clamped at zero. */
export function fmtTime(ms: number): string {
  const s = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "-m:ss" left in the track, the way player screens show it. */
export const fmtRemain = (pos: number, dur: number) => '-' + fmtTime(Math.max(0, dur - Math.max(0, pos)) + 999)

/** Index of the last word that has started at t, or -1 before the first. */
export function wordAt(line: Line | undefined, t: number): number {
  if (!line) return -1
  let k = -1
  for (let i = 0; i < line.words.length; i++) if (line.words[i].start <= t) k = i
  return k
}

/** 0..1 sung fraction of a word (linear across its own start..end). */
export function wordFill(line: Line | undefined, i: number, t: number): number {
  const w = line?.words[i]
  if (!w) return 0
  if (t <= w.start) return 0
  if (t >= w.end) return 1
  return (t - w.start) / Math.max(1, w.end - w.start)
}

/**
 * Greedy word wrap: rows of word indices that fit maxW. A word wider than maxW gets a row to itself
 * (the caller clips or scrolls it).
 */
export function wrapRows(widths: number[], space: number, maxW: number): number[][] {
  const rows: number[][] = []
  let row: number[] = []
  let x = 0
  widths.forEach((w, i) => {
    const need = row.length ? x + space + w : w
    if (row.length && need > maxW) {
      rows.push(row)
      row = [i]
      x = w
    } else {
      row.push(i)
      x = need
    }
  })
  if (row.length) rows.push(row)
  return rows
}

/** Row that holds word k (0 before the first word). */
export const rowOf = (rows: number[][], k: number) => Math.max(0, rows.findIndex((r) => r.includes(k)))

/** Exponential approach that is frame-rate independent. */
export const approach = (cur: number, target: number, dt: number, rate: number) => cur + (target - cur) * (1 - Math.exp(-dt * rate))

/**
 * Stand-in beat when no real audio is analysed: a spike at every word onset that decays, loud while
 * the line is sung and quiet in gaps.
 */
export function wordPulse(line: Line | undefined, t: number): number {
  if (!line || t < line.start || t > line.end + 200) return 0
  const k = wordAt(line, t)
  if (k < 0) return 0
  return Math.exp(-(t - line.words[k].start) / 170)
}

/** Real beat when audio is analysed, else the word-onset stand-in. */
export function beatLevel(line: Line | undefined, t: number): number {
  if (levels.energy > 0.015) return Math.min(1, levels.beat)
  return wordPulse(line, t)
}
