/** The retro deck's level display (src/ui/RetroDeck.tsx): bars with caps that hang a moment, then fall. */
export const BARS = 16
const SEGMENTS = 9

export interface Eq { bar: Float32Array; cap: Float32Array; hang: Float32Array }
export const makeEq = (): Eq => ({ bar: new Float32Array(BARS), cap: new Float32Array(BARS), hang: new Float32Array(BARS) })

/** One step of `dt` ms towards the measured levels: up at once, down at the display's own pace. Returns whether anything is still lit. */
export function stepEq(eq: Eq, level: Float32Array, dt: number): boolean {
  let lit = false
  for (let i = 0; i < BARS; i++) {
    const to = Math.min(1, Math.max(0, level[i]))
    eq.bar[i] = Math.max(to, eq.bar[i] - dt / 420)
    if (eq.bar[i] >= eq.cap[i]) {
      eq.cap[i] = eq.bar[i]
      eq.hang[i] = 420
    } else if ((eq.hang[i] -= dt) <= 0) eq.cap[i] = Math.max(eq.bar[i], eq.cap[i] - dt / 900)
    if (eq.cap[i] > 0) lit = true
  }
  return lit
}

/** Paint the display: unlit segments stay faintly visible, like real ones, and the top two are red. */
export function drawEq(g: CanvasRenderingContext2D, eq: Eq, w: number, h: number, tint: string) {
  g.clearRect(0, 0, w, h)
  const [cw, ch] = [w / BARS, h / SEGMENTS]
  const gap = Math.max(1, ch * 0.28)
  for (let i = 0; i < BARS; i++) {
    const on = Math.round(eq.bar[i] * SEGMENTS)
    const cap = Math.round(eq.cap[i] * SEGMENTS) - 1
    for (let s = 0; s < SEGMENTS; s++) {
      const lit = s < on || s === cap
      g.globalAlpha = lit ? 1 : 0.11
      g.fillStyle = s >= SEGMENTS - 2 ? '#ff3b30' : tint
      g.fillRect(i * cw + cw * 0.12, h - (s + 1) * ch + gap / 2, cw * 0.76, ch - gap)
    }
  }
  g.globalAlpha = 1
}

/** which of the seven strokes a digit lights: top, upper right, lower right, bottom, lower left, upper left, middle */
const LIT: Record<string, string> = { 0: '012345', 1: '12', 2: '01346', 3: '01236', 4: '1256', 5: '02356', 6: '023456', 7: '012', 8: '0123456', 9: '012356', '-': '6' }
export const strokes = (c: string) => LIT[c] ?? ''
