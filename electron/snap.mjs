// Mini window placement math, kept free of Electron so it can be unit tested.

/** Mini capsule sizes (window bounds; the capsule fills it minus an 8 px margin) */
export const MINI_SIZES = { small: { width: 340, height: 76 }, medium: { width: 420, height: 96 }, large: { width: 520, height: 120 } }

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/** The work area the window mostly sits on (multi-display), else the nearest one by centre. */
export function areaFor(bounds, areas) {
  if (!areas.length) return null
  let best = areas[0]
  let bestScore = -1
  for (const a of areas) {
    const s = overlap(bounds, a)
    if (s > bestScore) { best = a; bestScore = s }
  }
  if (bestScore > 0) return best
  const cx = bounds.x + bounds.width / 2, cy = bounds.y + bounds.height / 2
  const dist = (a) => Math.hypot(cx - (a.x + a.width / 2), cy - (a.y + a.height / 2))
  return areas.reduce((m, a) => (dist(a) < dist(m) ? a : m))
}

/**
 * Bounds snapped into the nearest corner of its display's work area when the window was dropped
 * within `threshold` px of both edges of that corner; null when it is not near a corner.
 */
export function snapToCorner(bounds, areas, { threshold = 48, margin = 12 } = {}) {
  const wa = areaFor(bounds, areas)
  if (!wa) return null
  const left = Math.abs(bounds.x - wa.x), right = Math.abs(wa.x + wa.width - (bounds.x + bounds.width))
  const top = Math.abs(bounds.y - wa.y), bottom = Math.abs(wa.y + wa.height - (bounds.y + bounds.height))
  const h = Math.min(left, right), v = Math.min(top, bottom)
  if (h > threshold || v > threshold) return null
  const x = left <= right ? wa.x + margin : wa.x + wa.width - bounds.width - margin
  const y = top <= bottom ? wa.y + margin : wa.y + wa.height - bounds.height - margin
  return { x: Math.round(x), y: Math.round(y), width: bounds.width, height: bounds.height }
}

/** New size, keeping whichever edges the window hugs (a capsule in the bottom right grows up and left), kept on screen. */
export function resizeAnchored(bounds, size, areas, threshold = 48) {
  const wa = areaFor(bounds, areas)
  let x = bounds.x, y = bounds.y
  if (wa) {
    const right = Math.abs(wa.x + wa.width - (bounds.x + bounds.width)) <= threshold
    const bottom = Math.abs(wa.y + wa.height - (bounds.y + bounds.height)) <= threshold
    if (right) x = bounds.x + bounds.width - size.width
    if (bottom) y = bounds.y + bounds.height - size.height
    x = Math.min(Math.max(x, wa.x), wa.x + wa.width - size.width)
    y = Math.min(Math.max(y, wa.y), wa.y + wa.height - size.height)
  }
  return { x: Math.round(x), y: Math.round(y), width: size.width, height: size.height }
}
