import type { Line } from '@/core/lyrics/types'

/**
 * The song as a record's groove, an SVG path in a 0..100 by 0..10 box. It swings as wide as the words come
 * fast and runs almost straight where nobody sings. No words known: an even, quiet groove.
 */
export function groovePath(lines: Pick<Line, 'start' | 'end' | 'words'>[], duration: number, n = 62): string {
  const busy = new Float32Array(n)
  if (duration) for (const l of lines) for (const w of l.words) {
    const i = Math.floor((w.start / duration) * n)
    if (i >= 0 && i < n) busy[i]++
  }
  const most = Math.max(...busy)
  // each half swing is one smooth curve from the middle line back to it
  let d = 'M0 5'
  for (let i = 0; i < n; i++) {
    const near = Math.max(busy[i], 0.5 * (busy[i - 1] ?? 0), 0.5 * (busy[i + 1] ?? 0))
    const wide = most ? 0.4 + 9 * (near / most) ** 0.8 : 2.4
    d += `Q${(((i + 0.5) / n) * 100).toFixed(2)} ${(5 + (i % 2 ? wide : -wide)).toFixed(2)} ${(((i + 1) / n) * 100).toFixed(2)} 5`
  }
  return d
}
