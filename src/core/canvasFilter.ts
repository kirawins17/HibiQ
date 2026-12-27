/**
 * Canvas `filter` for WebKit (a Mac's web view), which has none: a soft edge painted there came out hard. Where the
 * browser knows it, this does nothing at all.
 *
 * A drawing with a filter goes onto a canvas of its own first; its pixels get the filter; then it lands where it
 * belonged, with the target's own blending. Blur is done small: the picture is shrunk until the radius is a few pixels,
 * blurred by three box passes (close to a Gaussian) and drawn back large. These are pictures painted once and kept, so
 * the cost does not matter; the two that are repainted (snow, message lights) are small.
 */
type C = CanvasRenderingContext2D
const FN = /([a-z-]+)\(([\d.]+)(px|%)?\)/g

export function parseFilter(f: string): { blur: number; colour: [string, number][] } {
  const out = { blur: 0, colour: [] as [string, number][] }
  for (const [, name, n, unit] of f.matchAll(FN)) {
    if (name === 'blur') out.blur = Number(n)
    else out.colour.push([name, unit === '%' ? Number(n) / 100 : Number(n)])
  }
  return out
}

/** the CSS colour filters on straight (not premultiplied) RGBA */
export function colourPixels(d: Uint8ClampedArray, colour: [string, number][]) {
  for (const [name, v] of colour) {
    // grayscale(1) is saturate(0), as the filter spec defines them
    const s = name === 'grayscale' ? 1 - Math.min(1, v) : v
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]]
      if (name === 'saturate' || name === 'grayscale') {
        const l = 0.213 * r + 0.715 * g + 0.072 * b
        d[i] = l + (r - l) * s
        d[i + 1] = l + (g - l) * s
        d[i + 2] = l + (b - l) * s
      } else if (name === 'brightness') for (let c = 0; c < 3; c++) d[i + c] *= v
      else if (name === 'contrast') for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] - 127.5) * v + 127.5
    }
  }
}

/** three box passes each way over premultiplied values, so a clear pixel's colour never bleeds in */
export function blurPixels(d: Uint8ClampedArray, w: number, h: number, sigma: number) {
  const box = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2))
  const a = new Float32Array(d.length), b = new Float32Array(d.length)
  for (let i = 0; i < d.length; i += 4) {
    const k = d[i + 3] / 255
    for (let c = 0; c < 3; c++) a[i + c] = d[i + c] * k
    a[i + 3] = d[i + 3]
  }
  const pass = (from: Float32Array, to: Float32Array, lines: number, len: number, line: number, step: number) => {
    const n = 2 * box + 1
    for (let y = 0; y < lines; y++) for (let c = 0; c < 4; c++) {
      const at = y * line + c
      let sum = 0
      for (let x = 0; x <= Math.min(box, len - 1); x++) sum += from[at + x * step]
      for (let x = 0; x < len; x++) {
        to[at + x * step] = sum / n
        if (x + box + 1 < len) sum += from[at + (x + box + 1) * step]
        if (x - box >= 0) sum -= from[at + (x - box) * step]
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    pass(a, b, h, w, w * 4, 4)
    pass(b, a, w, h, 4, w * 4)
  }
  for (let i = 0; i < d.length; i += 4) {
    const k = a[i + 3] / 255
    for (let c = 0; c < 3; c++) d[i + c] = k > 0 ? a[i + c] / k : 0
    d[i + 3] = a[i + 3]
  }
}

const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) })
const COPIED = ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'lineDashOffset', 'font', 'textAlign', 'textBaseline', 'imageSmoothingEnabled'] as const

export function installCanvasFilter() {
  if (typeof CanvasRenderingContext2D === 'undefined') return
  const proto = CanvasRenderingContext2D.prototype as unknown as Record<string, unknown>
  if ('filter' in proto) return
  const set = new WeakMap<C, string[]>()
  // the filter is part of what save() and restore() keep
  const stack = (c: C) => set.get(c) ?? (set.set(c, ['none']), set.get(c)!)
  Object.defineProperty(proto, 'filter', { configurable: true, get(this: C) { return stack(this).at(-1) }, set(this: C, v: string) { stack(this)[stack(this).length - 1] = v || 'none' } })
  const own = (name: string) => proto[name] as (this: C, ...a: unknown[]) => unknown
  const save = own('save'), restore = own('restore'), image = own('drawImage')
  proto.save = function (this: C) { const s = stack(this); s.push(s.at(-1)!); save.call(this) }
  proto.restore = function (this: C) { const s = stack(this); if (s.length > 1) s.pop(); restore.call(this) }
  for (const name of ['fill', 'stroke', 'drawImage', 'fillRect', 'fillText', 'strokeText']) {
    const real = own(name)
    proto[name] = function (this: C, ...a: unknown[]) {
      const f = stack(this).at(-1)!
      // a path built step by step belongs to this context and cannot be drawn elsewhere: those stay as they are
      if (f === 'none' || ((name === 'fill' || name === 'stroke') && !(a[0] instanceof Path2D))) return real.apply(this, a)
      const { blur, colour } = parseFilter(f), { width: W, height: H } = this.canvas
      const one = canvas(W, H), o = one.getContext('2d')!
      for (const k of COPIED) (o as unknown as Record<string, unknown>)[k] = this[k]
      o.setLineDash(this.getLineDash())
      o.setTransform(this.getTransform())
      real.apply(o, a)
      const small = blur > 4 ? 4 / blur : 1
      const s = canvas(W * small, H * small), g = s.getContext('2d', { willReadFrequently: true })!
      image.call(g, one, 0, 0, s.width, s.height)
      const px = g.getImageData(0, 0, s.width, s.height)
      if (blur) blurPixels(px.data, s.width, s.height, blur * small)
      if (colour.length) colourPixels(px.data, colour)
      g.putImageData(px, 0, 0)
      save.call(this)
      this.setTransform(1, 0, 0, 1, 0, 0)
      image.call(this, s, 0, 0, W, H)
      restore.call(this)
    }
  }
}
