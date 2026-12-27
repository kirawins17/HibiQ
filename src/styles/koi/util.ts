export function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) & 0x7fffffff) / 2147483647
}
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
export const tick = () => new Promise<void>((r) => setTimeout(r, 0))
