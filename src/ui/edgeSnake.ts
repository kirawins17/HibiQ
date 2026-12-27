/** The chase edge light: one lit stretch that runs round the tube and lets its tail go out behind it. */
export const SNAKE = 10
/** how much of the way round the lit stretch covers */
export const SNAKE_LENGTH = 0.3
/** one link of the snake: how far behind the head it runs, how bright and how big it is */
export const links = Array.from({ length: SNAKE }, (_, i) => {
  const k = i / (SNAKE - 1)
  return { back: SNAKE_LENGTH * k, alpha: (1 - k) ** 1.25, size: 1 - 0.3 * k, mix: k }
})
/** the start page's snake: a red head whose tail is orange from its middle on, while it is still bright; with the rest of the edge only an ember, it is seen running */
export const homeLinks = Array.from({ length: 15 }, (_, i) => {
  const k = i / 14
  return { back: 0.44 * k, alpha: (1 - k) ** 0.8, size: 1 - 0.35 * k, mix: Math.min(1, Math.max(0, (k - 0.08) / 0.4)) }
})
/** A light's width for a w x h window: wide enough that neighbours melt together on any screen. */
export const lightSize = (w: number, h: number) => Math.round(Math.max(200, (2 * (w + h) * SNAKE_LENGTH / (SNAKE - 1)) * 3.2))
/** where the head is, 0..1 round the edge. It surges and eases a little, so it crawls instead of ticking. */
export const headAt = (seconds: number, speed: number) => (seconds * 0.11 * speed + 0.012 * Math.sin(seconds * 1.7 * speed)) % 1
