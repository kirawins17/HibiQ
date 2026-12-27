export interface Box { x: number; y: number; w: number; h: number }

const hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/**
 * Where a size-`size` sticker goes: the free spot (no overlap with any word box, inside the screen)
 * nearest the sung word, shrinking in steps until one exists. Falls back to the smallest size at the
 * spot with the least overlap. Called once per sticker, never per frame.
 */
export function placeSticker(words: Box[], at: Box, W: number, H: number, size: number, gap = 14): Box {
  const edge = Math.max(12, Math.min(W, H) * 0.02)
  const cx = at.x + at.w / 2, cy = at.y + at.h / 2
  let best: Box = { x: edge, y: edge, w: size * 0.5, h: size * 0.5 }
  let bestCost = Infinity
  for (const k of [1, 0.82, 0.66, 0.5]) {
    const s = size * k
    const step = Math.max(8, s / 5)
    const free: { b: Box; d: number }[] = []
    for (let y = edge; y + s <= H - edge; y += step)
      for (let x = edge; x + s <= W - edge; x += step) {
        const b = { x, y, w: s, h: s }
        const pad = { x: x - gap, y: y - gap, w: s + gap * 2, h: s + gap * 2 }
        const over = words.reduce((n, r) => n + (hit(pad, r) ? 1 : 0), 0)
        const d = Math.hypot(x + s / 2 - cx, y + s / 2 - cy)
        if (!over) free.push({ b, d })
        else if (k === 0.5 && over * 1e6 + d < bestCost) { bestCost = over * 1e6 + d; best = b }
      }
    if (free.length) return free.reduce((m, f) => (f.d < m.d ? f : m)).b
  }
  return best
}
