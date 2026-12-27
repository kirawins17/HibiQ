/** Pure helpers for the ASCII style: brightness to character, and cover pixels to a character grid. */

/** Light to dense. Index 0 is blank, the last is the heaviest mark. */
export const RAMP = ' .\'`:;-~+=*xoOX#%@'

/** Brightness 0..1 to a character. Out of range and NaN are clamped; gamma < 1 lifts the shadows. */
export function charForBrightness(b: number, ramp = RAMP, gamma = 1): string {
  const v = Number.isFinite(b) ? Math.min(1, Math.max(0, b)) : 0
  return ramp[Math.min(ramp.length - 1, Math.floor(v ** gamma * ramp.length))]
}

/** Perceived brightness 0..1 of an sRGB pixel (Rec. 709 weights on the gamma-encoded values). */
export const brightness = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255

/**
 * Levels stretch: the cover's own range, with the darkest and lightest `clip` of cells ignored so a few
 * outliers cannot hold the picture flat, then a gentle S-curve for contrast. A dark or washed-out cover
 * still uses the whole ramp; a flat one is left alone.
 */
export function stretch(values: ArrayLike<number>, clip = 0.02): Float32Array {
  const n = values.length
  const out = new Float32Array(n)
  if (!n) return out
  const sorted = Float32Array.from(values as ArrayLike<number>).sort()
  const lo = sorted[Math.floor((n - 1) * clip)], hi = sorted[Math.ceil((n - 1) * (1 - clip))]
  const span = hi - lo
  for (let i = 0; i < n; i++) {
    if (span < 0.04) { out[i] = values[i]; continue }
    const v = Math.min(1, Math.max(0, (values[i] - lo) / span))
    out[i] = v + 0.4 * v * (1 - v) * (2 * v - 1) // S-curve: shadows deeper, lights lifted, ends fixed
  }
  return out
}

/** Deterministic 0..1 noise from a cell position and a step, for the settle flicker. */
export function hash01(a: number, b: number, c = 0) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
