/**
 * The Venom's body: thick liquid silver, the metal of the Q's own rim, drawn from a handful of soft pieces. Every piece (a tapered capsule)
 * adds to one field, so pieces that touch flow together; the field's slope gives the round edge its
 * light. Nothing here keeps time or runs by itself: qGrip.ts (the menu's Q) and swallow.ts (the notices)
 * say where the pieces are and when to draw.
 */
/** a tapered capsule: from (ax, ay) with radius ar to (bx, by) with radius br */
export interface Piece { ax: number; ay: number; ar: number; bx: number; by: number; br: number }

const STEP = 2 // the field's grid, in px
const SOFT = 4.2 // how far pieces reach for each other
const ROUND = 15 // how deep the rounded edge goes before the top is flat
const FAR = SOFT * 5

/**
 * What the metal throws back, by how far up or down it looks (-1 the ceiling, 1 the floor): a bright window
 * above, a hard dark horizon below. A flat top looks near 0, which stays light, so dark words read on it.
 */
const ROOM: [number, number][] = [[-1, 96], [-0.82, 250], [-0.56, 255], [-0.36, 196], [-0.08, 204], [0.12, 218], [0.28, 176], [0.4, 62], [0.55, 34], [0.7, 118], [0.86, 212], [1, 104]]
const SHINE = Float32Array.from({ length: 257 }, (_, i) => {
  const r = i / 128 - 1
  const k = Math.max(1, ROOM.findIndex(([at]) => at >= r))
  const [a, x] = ROOM[k - 1], [b, y] = ROOM[k]
  const t = (r - a) / (b - a)
  return x + (y - x) * t * t * (3 - 2 * t)
})

/** how thick a limb is once it is stretched to `len`: the same stuff spread over more length */
export const stretched = (full: number, rest: number, len: number) => full * Math.sqrt(rest / Math.max(rest, len))

export function makeVenom(area: number) {
  const n = Math.ceil((area * 2) / STEP) + 1
  const sum = new Float32Array(n * n), d = new Float32Array(n * n), gx = new Float32Array(n * n), gy = new Float32Array(n * n), tmp = new Float32Array(n * n)
  const cv = document.createElement('canvas')
  const c = cv.getContext('2d')!
  let img: ImageData | null = null

  /** smooth a layer inside the bounds, so limbs get a round back and not a crease */
  const soften = (a: Float32Array, x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0 + 1, i = y * n + x; x < x1; x++, i++) tmp[i] = (a[i - 1] + 2 * a[i] + a[i + 1]) / 4
    for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1, i = y * n + x; x < x1; x++, i++) a[i] = (tmp[i - n] + 2 * tmp[i] + tmp[i + n]) / 4
  }

  /** draw `pieces` (px from the middle) on `g`, whose origin is the middle */
  function draw(g: CanvasRenderingContext2D, pieces: Piece[], time: number, dpr: number) {
    let X0 = n, Y0 = n, X1 = 0, Y1 = 0
    const box = pieces.map((p) => {
      const r = Math.max(p.ar, p.br) + FAR
      const b = [Math.min(p.ax, p.bx) - r, Math.min(p.ay, p.by) - r, Math.max(p.ax, p.bx) + r, Math.max(p.ay, p.by) + r].map((v, i) => Math.min(n - 1, Math.max(0, (i < 2 ? Math.floor : Math.ceil)((v + area) / STEP))))
      X0 = Math.min(X0, b[0]); Y0 = Math.min(Y0, b[1]); X1 = Math.max(X1, b[2]); Y1 = Math.max(Y1, b[3])
      return b
    })
    if (X1 - X0 < 3 || Y1 - Y0 < 3) return
    for (let y = Y0; y <= Y1; y++) sum.fill(0, y * n + X0, y * n + X1 + 1)
    pieces.forEach((p, k) => {
      const [x0, y0, x1, y1] = box[k]
      const dx = p.bx - p.ax, dy = p.by - p.ay, q = dx * dx + dy * dy || 1
      for (let y = y0; y <= y1; y++) {
        const py = y * STEP - area - p.ay
        for (let x = x0, i = y * n + x0; x <= x1; x++, i++) {
          const px = x * STEP - area - p.ax
          let u = (px * dx + py * dy) / q
          u = u < 0 ? 0 : u > 1 ? 1 : u
          const ex = px - dx * u, ey = py - dy * u
          const s = Math.sqrt(ex * ex + ey * ey) - (p.ar + (p.br - p.ar) * u)
          if (s < FAR) sum[i] += Math.exp(-(s < -40 ? -40 : s) / SOFT)
        }
      }
    })
    for (let y = Y0; y <= Y1; y++) for (let x = X0, i = y * n + X0; x <= X1; x++, i++) d[i] = sum[i] > 0.007 ? -SOFT * Math.log(sum[i]) : FAR
    // which way the surface leans, and how far: upright at the edge, flat on top
    for (let y = Y0; y <= Y1; y++) for (let x = X0, i = y * n + X0; x <= X1; x++, i++) {
      if (x === X0 || y === Y0 || x === X1 || y === Y1) { gx[i] = gy[i] = 0; continue }
      const a = (d[i + 1] - d[i - 1]) / (2 * STEP), b = (d[i + n] - d[i - n]) / (2 * STEP)
      const lean = Math.min(1, Math.max(0, 1 + d[i] / ROUND)) / Math.max(1, Math.hypot(a, b))
      gx[i] = a * lean
      gy[i] = b * lean
    }
    soften(gx, X0, Y0, X1, Y1)
    soften(gy, X0, Y0, X1, Y1)

    const S = Math.min(1.25, dpr)
    const w = Math.ceil((X1 - X0) * STEP * S), h = Math.ceil((Y1 - Y0) * STEP * S)
    if (cv.width < w || cv.height < h || !img) {
      cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h)
      img = c.createImageData(cv.width, cv.height)
    }
    const o = img.data, W = img.width
    for (let y = 0; y < h; y++) {
      const fy = Y0 + y / (S * STEP), iy = Math.min(Y1 - 1, fy | 0), v = fy - iy
      for (let x = 0, k = y * W * 4; x < w; x++, k += 4) {
        const fx = X0 + x / (S * STEP), ix = Math.min(X1 - 1, fx | 0), u = fx - ix, i = iy * n + ix
        const a = (1 - u) * (1 - v), b = u * (1 - v), e = (1 - u) * v, f = u * v
        const s = d[i] * a + d[i + 1] * b + d[i + n] * e + d[i + n + 1] * f
        if (s > 0.6) { o[k + 3] = 0; continue }
        const X = x / S + X0 * STEP, Y = y / S + Y0 * STEP
        // a slow swell runs under the skin, so its highlights crawl
        let nx = gx[i] * a + gx[i + 1] * b + gx[i + n] * e + gx[i + n + 1] * f + 0.13 * Math.sin(X * 0.075 + Y * 0.04 + time * 0.0016)
        let ny = gy[i] * a + gy[i + 1] * b + gy[i + n] * e + gy[i + n + 1] * f + 0.13 * Math.sin(Y * 0.09 - X * 0.03 - time * 0.0013)
        const l = nx * nx + ny * ny
        if (l > 0.98) { const t = Math.sqrt(0.98 / l); nx *= t; ny *= t }
        const nz = Math.sqrt(1 - Math.min(0.98, l))
        const lamp = Math.max(0, -0.42 * nx - 0.5 * ny + 0.757 * nz) // a small hard lamp, upper left
        const l2 = lamp * lamp, l4 = l2 * l2, l8 = l4 * l4, l16 = l8 * l8
        const hard = l16 * l16 * l16 * l4
        const look = 2 * nz * (ny + 0.3 * nx)
        const seen = SHINE[look < -1 ? 0 : look > 1 ? 256 : ((look + 1) * 128) | 0]
        const red = ny > 0.3 ? 46 * (ny - 0.3) : 0 // the Q's red, thrown back from below
        // it ends in a dark line, so silver reads on silver and on white styles
        const rim = s > -1.7 ? Math.max(0.16, (-s - 0.1) / 1.6) : 1
        const lit = (seen + 120 * hard) * rim
        o[k] = lit * 0.97 + red
        o[k + 1] = lit * 0.985
        o[k + 2] = lit * 1.02 + 3
        o[k + 3] = s < -0.6 ? 255 : (0.6 - s) * 212
      }
    }
    c.putImageData(img, 0, 0, 0, 0, w, h)
    g.save()
    g.shadowColor = 'rgba(0, 0, 0, .5)'
    g.shadowBlur = 9 * dpr
    g.shadowOffsetY = 4 * dpr
    g.drawImage(cv, 0, 0, w, h, X0 * STEP - area, Y0 * STEP - area, w / S, h / S)
    g.restore()
  }
  return { draw }
}
