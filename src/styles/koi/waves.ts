// Shared water-surface model: the ripple kinds, and a CPU copy of the height field the shader uses,
// so things floating on the water (pads, food, leaves) can bob with the same waves.

export interface Ripple {
  x: number
  y: number
  born: number
  big: boolean
  kind: number
  /** amplitude multiplier */
  s: number
}

/** wave packet settings per kind, in units of the pond height: wavenumber, speed, width, decay, amplitude, life (s) */
export const KINDS = [
  { k: 230, sp: 0.12, w: 0.02, dec: 0.55, amp: 0.0017, life: 4.4 }, // tap: a big plop
  { k: 300, sp: 0.075, w: 0.014, dec: 0.95, amp: 0.001, life: 2.8 }, // a pellet gulped
  { k: 380, sp: 0.06, w: 0.011, dec: 1.3, amp: 0.0006, life: 1.9 }, // a racing fish's wake
  { k: 190, sp: 0.09, w: 0.032, dec: 0.5, amp: 0.0011, life: 4.6 }, // on the beat: soft and wide
  { k: 430, sp: 0.05, w: 0.009, dec: 1.7, amp: 0.0005, life: 1.5 }, // a leaf touching down
] as const

// out: [height, dh/dx, dh/dy] in pond-height units, y up
export const surf = new Float64Array(3)

/** wind waves: four directions that cross each other. Same constants as the shader. */
const WIND = [
  [0.8, 0.6, 60, 0.9, 0.0004],
  [-0.5, 0.86, 110, 1.3, 0.00025],
  [0.2, -0.98, 190, 1.7, 0.00015],
  [-0.9, -0.4, 320, 2.3, 0.00008],
]

export function heightAt(lists: Ripple[][], now: number, t: number, calm: number, H: number, x: number, y: number) {
  const px = x / H, py = 1 - y / H
  let h = 0, gx = 0, gy = 0
  for (const w of WIND) {
    const ph = (w[0] * px + w[1] * py) * w[2] + w[3] * t
    h += w[4] * calm * Math.sin(ph)
    const c = w[4] * calm * w[2] * Math.cos(ph)
    gx += w[0] * c
    gy += w[1] * c
  }
  for (const list of lists) {
    for (let i = 0; i < list.length; i++) {
      const rp = list[i], K = KINDS[rp.kind]
      const age = (now - rp.born) / 1000
      if (age < 0 || age > K.life) continue
      const dx = px - rp.x / H, dy = py - (1 - rp.y / H)
      const d = Math.hypot(dx, dy), r = K.sp * age, w = K.w * (1 + age * 0.9), xx = d - r
      if (Math.abs(xx) > 3 * w) continue
      const e = Math.exp((-xx * xx) / (w * w))
      const A = rp.s * K.amp * Math.exp(-age * K.dec) / Math.sqrt(1 + r * 14) * Math.min(1, age * 6)
      const c = Math.cos(K.k * xx), s = Math.sin(K.k * xx)
      h += A * e * c
      const dh = A * e * ((-2 * xx) / (w * w) * c - K.k * s)
      gx += (dx / Math.max(d, 1e-4)) * dh
      gy += (dy / Math.max(d, 1e-4)) * dh
    }
  }
  surf[0] = h
  surf[1] = gx
  surf[2] = gy
}

/** fill the shader's ripple uniforms: newest taps first, then the wakes. Returns how many slots are live. */
export function packRipples(a: Float32Array, b: Float32Array, ripples: Ripple[], wakes: Ripple[], now: number, H: number) {
  let n = 0
  const put = (rp: Ripple) => {
    const K = KINDS[rp.kind]
    const age = (now - rp.born) / 1000
    if (age < 0 || age > K.life || n >= 16) return
    a[n * 4] = rp.x / H
    a[n * 4 + 1] = 1 - rp.y / H
    a[n * 4 + 2] = age
    a[n * 4 + 3] = K.amp * rp.s
    b[n * 4] = K.k
    b[n * 4 + 1] = K.sp
    b[n * 4 + 2] = K.w
    b[n * 4 + 3] = K.dec
    n++
  }
  for (let i = ripples.length - 1, c = 0; i >= 0 && c < 11; i--) {
    const before = n
    put(ripples[i])
    if (n > before) c++
  }
  for (let i = wakes.length - 1; i >= 0 && n < 16; i--) put(wakes[i])
  for (let i = n; i < 16; i++) a[i * 4 + 3] = 0
  return n
}
