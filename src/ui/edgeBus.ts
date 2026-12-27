/**
 * A tiny channel from on-screen effects to the edge light: an effect kicks a flash of colour at a
 * point, the edge light reads and decays it per frame. Plain mutable state, never React.
 */
export const edgeFx = { level: 0, r: 255, g: 255, b: 255, x: 0.5, y: 0.5, live: 0 }

/** flash the edge (k about 0..1.5) in colour rgb, brightest near (x, y) given as 0..1 of the window */
export function edgeKick(k: number, [r, g, b]: [number, number, number], x = 0.5, y = 0.5) {
  if (k <= 0) return
  if (k >= edgeFx.level * 0.7) Object.assign(edgeFx, { r, g, b, x, y })
  edgeFx.level = Math.max(edgeFx.level, k)
}
