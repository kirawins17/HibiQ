import { create } from 'zustand'

/**
 * Where the Q is and which way its five words come out of it. It can be dragged anywhere in the window
 * and stays there, so the fan has no fixed side: it opens to wherever there is room for the words.
 * Angles are in degrees, 0 to the right and negative up, as on screen.
 */
export interface Box { left: number; top: number; right: number; bottom: number }
/** from the Q's middle to the first letter of a word */
export const GAP = 104
/** past the last letter: the end of the Venom that holds the word */
export const TAIL = 24
const STEP = 19
const HALF = 22
const rad = (d: number) => (d * Math.PI) / 180

const KEY = 'hibiq.q-spot'
export interface Spot { x: number; y: number }
const read = (): Spot | null => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Spot | null
    return s && s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1 ? s : null
  } catch {
    return null
  }
}
/** the chosen place as shares of the room it can move in, so it keeps its corner when the window changes size; null is its own place */
export const useSpot = create<{ spot: Spot | null; put: (s: Spot | null) => void }>((set) => ({
  spot: read(),
  put: (spot) => {
    set({ spot })
    try {
      if (spot) localStorage.setItem(KEY, JSON.stringify(spot))
      else localStorage.removeItem(KEY)
    } catch {
      /* storage blocked: it stays there until the app closes */
    }
  },
}))

/** the Q's middle in px, never past the window's edge; `m` is how near the edge it may come */
export const toPx = (s: Spot, w: number, h: number, m: number) => ({ x: m + s.x * Math.max(0, w - 2 * m), y: m + s.y * Math.max(0, h - 2 * m) })
export function toSpot(x: number, y: number, w: number, h: number, m: number): Spot {
  const share = (v: number, all: number) => Math.min(1, Math.max(0, (v - m) / Math.max(1, all - 2 * m)))
  return { x: share(x, w), y: share(y, h) }
}

/** Its own place: the corner beside the player, or above a player that reaches into that corner. */
export function home(player: { left: number; top: number } | null, vh: number, r: number) {
  return { x: r + 10, y: player && player.left < 2 * r + 18 ? player.top - r - 12 : vh - 54 }
}

export interface Fan { angles: number[]; flip: boolean[] }
/** Point the words to where there is room: inside the window first, then off the player and the top bar, then towards the middle. */
export function fanAt(at: { x: number; y: number }, view: { w: number; h: number }, lens: number[], avoid: Box[] = []): Fan {
  const n = lens.length
  const mid = (Math.atan2(view.h / 2 - at.y, view.w / 2 - at.x) * 180) / Math.PI
  const spread = STEP * (n - 1)
  let best: Fan | null = null
  let cost = Infinity
  for (let base = -180; base < 180; base += 3) {
    const [c, s] = [Math.cos(rad(base)), Math.sin(rad(base))]
    // read from the top down, or from left to right when it opens up or down
    const back = c < -0.3 || (Math.abs(c) <= 0.3 && s > 0)
    const angles = lens.map((_, i) => base - spread / 2 + STEP * (back ? n - 1 - i : i))
    let sum = Math.abs(((base - mid + 540) % 360) - 180) * 0.35
    angles.forEach((a, i) => {
      const [x, y] = [Math.cos(rad(a)), Math.sin(rad(a))]
      for (const d of [GAP, GAP + lens[i] + TAIL]) for (const side of [-HALF, HALF]) {
        const [px, py] = [at.x + x * d - y * side, at.y + y * d + x * side]
        sum += 12 * (Math.max(0, 4 - px) + Math.max(0, px - view.w + 4) + Math.max(0, 4 - py) + Math.max(0, py - view.h + 4))
      }
      for (const k of [0, 0.5, 1]) {
        const [px, py] = [at.x + x * (GAP + lens[i] * k), at.y + y * (GAP + lens[i] * k)]
        if (avoid.some((b) => px > b.left && px < b.right && py > b.top && py < b.bottom)) sum += 45
      }
    })
    if (sum < cost) {
      cost = sum
      best = { angles, flip: angles.map((a) => Math.cos(rad(a)) < -0.2) }
    }
  }
  return best!
}

/** Is the pointer still over the fan, or on the Q itself? */
export function overFan(dx: number, dy: number, angles: number[], reach: number, near = 66) {
  const d = Math.hypot(dx, dy)
  if (d < near) return true
  if (d > reach) return false
  const a = (Math.atan2(dy, dx) * 180) / Math.PI
  return angles.some((b) => Math.abs(((a - b + 540) % 360) - 180) < STEP * 0.8)
}
