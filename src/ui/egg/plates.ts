import type { G } from './filmKit'

const kept = new Map<string, HTMLCanvasElement>()
/** a drawing that is made once */
export function once(id: string, w: number, h: number, draw: (g: G, w: number, h: number) => void): HTMLCanvasElement {
  let c = kept.get(id)
  if (!c) {
    c = document.createElement('canvas')
    c.width = Math.ceil(w); c.height = Math.ceil(h)
    draw(c.getContext('2d')!, w, h)
    if (kept.size > 60) kept.clear()
    kept.set(id, c)
  }
  return c
}
