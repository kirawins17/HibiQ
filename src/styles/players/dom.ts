const last = new WeakMap<HTMLElement, Record<string, string>>()

/** Write a style only when its value changed, so idle frames cost no style recalc or compositing. */
export function put(el: HTMLElement | null | undefined, prop: 'transform' | 'opacity', value: string) {
  if (!el) return
  let m = last.get(el)
  if (!m) last.set(el, (m = {}))
  if (m[prop] === value) return
  m[prop] = value
  el.style[prop] = value
}
