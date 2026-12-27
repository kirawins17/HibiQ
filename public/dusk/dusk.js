(() => {
'use strict'
const { sin, cos, tan, atan2, asin, sqrt, abs, min, max, floor, ceil, round, exp, PI, hypot } = Math
const TAU = PI * 2
const clamp = (v, a, b) => v < a ? a : v > b ? b : v
const mix = (a, b, t) => a + (b - a) * t
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const wrapPi = (a) => { a = (a + PI) % TAU; return (a < 0 ? a + TAU : a) - PI }
const mod = (a, n) => ((a % n) + n) % n
/** share of the way to go this step, the same at any frame rate */
const ease = (rate, dt) => 1 - exp(-rate * dt)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a) => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const along = (p, d, t) => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t]

// World axes: x east, y up, z south. A frame is [right, up, forward].
function frameOf(yaw, pitch, roll) {
  const sy = sin(yaw), cy = cos(yaw), sp = sin(pitch), cp = cos(pitch)
  const f = [sy * cp, sp, -cy * cp], r0 = [cy, 0, sy], u0 = cross(r0, f)
  const c = cos(roll), s = sin(roll)
  // a positive roll puts the right wing down
  const r = [r0[0] * c - u0[0] * s, r0[1] * c - u0[1] * s, r0[2] * c - u0[2] * s]
  return [r, cross(r, f), f]
}
const place = (fr, v) => [0, 1, 2].map((i) => fr[0][i] * v[0] + fr[1][i] * v[1] + fr[2][i] * v[2])

function quatOf([r, u, f]) {
  const m00 = r[0], m10 = r[1], m20 = r[2], m01 = u[0], m11 = u[1], m21 = u[2], m02 = -f[0], m12 = -f[1], m22 = -f[2]
  const t = m00 + m11 + m22
  let q
  if (t > 0) { const s = sqrt(t + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4] }
  else if (m00 > m11 && m00 > m22) { const s = sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s] }
  else if (m11 > m22) { const s = sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s] }
  else { const s = sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s] }
  return q
}
function frameOfQuat([x, y, z, w]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [-2 * (x * z + y * w), -2 * (y * z - x * w), -(1 - 2 * (x * x + y * y))],
  ]
}
function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const s = d < 0 ? -1 : 1
  d = min(1, abs(d))
  const o = Math.acos(d), so = sin(o)
  const ka = so < 1e-4 ? 1 - t : sin((1 - t) * o) / so, kb = (so < 1e-4 ? t : sin(t * o) / so) * s
  const q = a.map((v, i) => v * ka + b[i] * kb), l = hypot(...q)
  return q.map((v) => v / l)
}
let seed = 20261222
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const spread = (a) => (rnd() - 0.5) * 2 * a

const TILE = 8192 // the world repeats after this many metres
const SUN = norm([-0.83, 0.235, 0.5]) // low in the west-south-west
const CLOUD_Y = 640, CLOUD_H = 150, CLOUD_TILE = 4096
const PEAK = 600

/** Runs inside the workers, so it can use nothing from outside. */
function worldWorker() {
  const G = [1, 0, -1, 0, 0, 1, 0, -1, 0.7071, 0.7071, -0.7071, 0.7071, 0.7071, -0.7071, -0.7071, -0.7071]
  const hash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0 }
  const rand = (x, y, s) => hash(x, y, s) / 4294967296
  const ss = (a, b, v) => { const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return t * t * (3 - 2 * t) }
  /** gradient noise on a lattice of `n` cells per tile, so it wraps without a seam */
  function noise(u, v, n, s) {
    const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
    const x0 = ((xi % n) + n) % n, y0 = ((yi % n) + n) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n
    const g = (a, b, dx, dy) => { const i = (hash(a, b, s) & 7) * 2; return G[i] * dx + G[i + 1] * dy }
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    const a = g(x0, y0, fx, fy), b = g(x1, y0, fx - 1, fy), c = g(x0, y1, fx, fy - 1), d = g(x1, y1, fx - 1, fy - 1)
    return a + (b - a) * sx + (c + (d - c) * sx - a - (b - a) * sx) * sy
  }
  function fbm(u, v, n, oct, s) { let a = 1, t = 0; for (let i = 0; i < oct; i++) { t += noise(u, v, n, s + i) * a; n *= 2; a *= 0.5 } return t }
  function ridged(u, v, n, oct, s) { let a = 0.55, t = 0, w = 1; for (let i = 0; i < oct; i++) { let r = 1 - Math.abs(noise(u, v, n, s + i)) * 1.9; r = r < 0 ? 0 : r * r; t += r * a * w; w = r; n *= 2; a *= 0.5 } return t }
  function land(u, v) {
    const wu = u + noise(u, v, 6, 91) * 0.035 + noise(u, v, 17, 93) * 0.008, wv = v + noise(u, v, 6, 92) * 0.035 + noise(u, v, 17, 94) * 0.008
    let h = fbm(wu, wv, 8, 7, 11) * 235 + 16
    const m = ss(0.02, 0.42, fbm(wu, wv, 4, 3, 41) + 0.06)
    if (h > 0) h = h * (0.38 + 0.4 * ss(20, 120, h))
    else h *= 0.8
    if (m > 0) h += m * (ridged(wu, wv, 7, 6, 61) * 640 - 60) * ss(-40, 30, h)
    return h
  }
  /** round heaps on a jittered grid, each one there or not as a whole, so a cloud's edge is made of bulges */
  function heap(u, v, n, s, least) {
    const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y)
    let best = 0
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const a = (xi + i + n) % n, b = (yi + j + n) % n, px = xi + i + 0.15 + 0.7 * rand(a, b, s), py = yi + j + 0.15 + 0.7 * rand(a, b, s + 1)
      const r = 0.5 + 0.4 * rand(a, b, s + 2), q = ((px - x) ** 2 + (py - y) ** 2) / (r * r)
      if (q >= 1) continue
      const thick = fbm((((px / n) % 1) + 1) % 1, (((py / n) % 1) + 1) % 1, 6, 3, 501) - least
      if (thick > 0) best = Math.max(best, Math.sqrt(1 - q) * Math.min(1, 0.45 + thick * 2.4) * (0.65 + r * 0.4))
    }
    return best
  }
  const COL = { sand: [226, 196, 146], sand2: [205, 172, 126], mead: [188, 184, 106], mead2: [206, 193, 122], mead3: [160, 168, 98], orange: [222, 120, 44], amber: [205, 96, 40], crimson: [178, 52, 48], wine: [146, 42, 54], gold: [234, 178, 58], conifer: [44, 80, 70], rock: [138, 127, 150], rock2: [112, 102, 130], rock3: [160, 148, 164], snow: [244, 238, 244], bed: [90, 120, 120] }

  self.onmessage = ({ data: d }) => {
    const { N, from, to } = d
    const rows = to - from
    if (d.job === 'land') {
      const out = new Float32Array(rows * N)
      for (let y = 0, k = 0; y < rows; y++) { for (let x = 0; x < N; x++) out[k++] = land((x + 0.5) / N, (y + from + 0.5) / N); if (y % 32 === 31) self.postMessage({ step: 32 }) }
      self.postMessage({ done: true, from, out }, [out.buffer])
    } else if (d.job === 'cover') {
      // d.h holds these rows of land with one extra row at each side
      const H = d.h, cell = d.tile / N, out = new Float32Array(rows * N), rgb = new Uint8Array(rows * N * 4)
      const T = 512, per = N / T // trees stand on a jittered grid
      for (let y = 0, k = 0; y < rows; y++) {
        const wy = y + from, v = (wy + 0.5) / N, o = (y + 1) * N
        for (let x = 0; x < N; x++, k++) {
          const u = (x + 0.5) / N, h = H[o + x], xl = o + ((x + N - 1) % N), xr = o + ((x + 1) % N)
          const sl = Math.hypot(H[xr] - H[xl], H[o + N + x] - H[o - N + x]) / (2 * cell)
          const n1 = noise(u, v, 96, 201), n2 = noise(u, v, 24, 202), grain = rand(x, wy, 5)
          let c = COL.bed, add = 0
          if (h > 0) {
            const snowAt = 372 + n2 * 90 + n1 * 34, rockAt = 268 + n2 * 80
            if (h < 5.5 + n1 * 5) c = h < 2.2 ? COL.sand2 : COL.sand
            else if (h > snowAt && sl < 1.25) c = COL.snow
            else if (sl > 0.72 + n1 * 0.2 || h > rockAt) c = sl > 1.05 ? COL.rock2 : n1 > 0.16 ? COL.rock3 : COL.rock
            else {
              const m = n2 + n1 * 0.5
              c = m > 0.16 ? COL.mead2 : m < -0.18 ? COL.mead3 : COL.mead
              const dens = fbm(u, v, 13, 3, 301) + 0.1 - ss(170, 290, h) * 0.5
              const tx = (x + 0.5) / per, ty = (wy + 0.5) / per, cx = Math.floor(tx), cy = Math.floor(ty)
              let best = 0
              for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
                const a = (cx + i + T) % T, b = (cy + j + T) % T, r0 = rand(a, b, 7)
                if (!(dens > 0.04 + r0 * 0.16 || r0 > 0.965)) continue
                const fir = rand(a, b, 8) < 0.13 || (h > 175 && r0 > 0.3)
                const r = fir ? 0.46 : 0.6 + 0.24 * rand(a, b, 9), dx = cx + i + 0.2 + 0.6 * rand(a, b, 10) - tx, dy = cy + j + 0.2 + 0.6 * rand(a, b, 11) - ty
                const q = (dx * dx + dy * dy) / (r * r)
                if (q >= 1) continue
                const t = fir ? 19 * (1 - Math.sqrt(q)) + 3 : 9 + (6 + 5 * r0) * Math.sqrt(1 - q)
                if (t <= best) continue
                best = t
                const patch = noise((a + 0.5) / T, (b + 0.5) / T, 22, 401) + (r0 - 0.5) * 0.24
                c = fir ? COL.conifer : patch > 0.13 ? (r0 > 0.5 ? COL.gold : COL.orange) : patch > -0.1 ? (r0 > 0.45 ? COL.orange : COL.amber) : r0 > 0.5 ? COL.crimson : COL.wine
              }
              add = best
            }
          }
          out[k] = h + add
          const g = 1 + (grain - 0.5) * 0.1
          rgb[k * 4] = Math.min(255, c[0] * g); rgb[k * 4 + 1] = Math.min(255, c[1] * g); rgb[k * 4 + 2] = Math.min(255, c[2] * g)
        }
        if (y % 32 === 31) self.postMessage({ step: 32 })
      }
      self.postMessage({ done: true, from, out, rgb }, [out.buffer, rgb.buffer])
    } else if (d.job === 'shade') {
      const H = d.h, S = d.sun, cell = d.tile / N, out = new Uint8Array(rows * N), M = N - 1
      const flat = Math.hypot(S[0], S[2]), dx = S[0] / flat, dy = S[2] / flat, rise = (S[1] / flat) * cell
      for (let y = 0, k = 0; y < rows; y++) {
        for (let x = 0; x < N; x++, k++) {
          const wy = y + from, h0 = Math.max(H[wy * N + x], 0) + 1.2
          let lit = 1
          for (let t = 1.6, st = 1; t < 700; t += st, st *= 1.045) {
            const ray = h0 + rise * t
            if (ray > d.peak) break
            const g = H[((wy + Math.round(dy * t)) & M) * N + ((x + Math.round(dx * t)) & M)]
            const e = (ray - g) / (t * cell * 0.03) + 0.5 // the sun is a disc, so an edge far away is soft
            if (e < lit) { lit = e; if (lit <= 0) { lit = 0; break } }
          }
          out[k] = lit * 255
        }
        if (y % 32 === 31) self.postMessage({ step: 32 })
      }
      self.postMessage({ done: true, from, out }, [out.buffer])
    } else {
      const out = new Uint8Array(rows * N)
      for (let y = 0, k = 0; y < rows; y++) for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N, v = (y + from + 0.5) / N
        const a = heap(u, v, 20, 511, 0.16), b = heap(u, v, 43, 521, 0.12), c = heap(u, v, 97, 531, 0.1)
        out[k++] = 255 * Math.min(1, Math.max(a * 0.8, b * 0.5 + a * 0.36, c * 0.34 + b * 0.32 + a * 0.36))
      }
      self.postMessage({ done: true, from, out }, [out.buffer])
    }
  }
}

/** Makes the world: { N, height, colour (rgb + baked sunlight), cloud }. `tell` hears the progress, 0 to 1. */
async function makeWorld(tell) {
  const small = matchMedia('(pointer: coarse)').matches && (navigator.deviceMemory ?? 4) <= 4
  const N = small ? 1024 : 2048, CN = 1024
  const url = URL.createObjectURL(new Blob([`(${worldWorker})()`], { type: 'text/javascript' }))
  const count = clamp((navigator.hardwareConcurrency || 4) - 1, 2, 6)
  const crew = Array.from({ length: count }, () => new Worker(url))
  let steps = 0
  const total = N * 3
  /** share the rows out among the workers and wait for them all */
  const share = (n, make, got) => Promise.all(crew.map((w, i) => new Promise((res, rej) => {
    const from = floor((n * i) / count), to = floor((n * (i + 1)) / count)
    w.onerror = (e) => rej(new Error(e.message || 'the world could not be made'))
    w.onmessage = ({ data }) => {
      if (data.step) { steps += data.step; tell(min(1, steps / total)) }
      if (data.done) { got(data); res() }
    }
    const [msg, move] = make(from, to)
    w.postMessage({ N: n, tile: TILE, from, to, ...msg }, move ?? [])
  })))
  try {
    const land = new Float32Array(N * N), height = new Float32Array(N * N), colour = new Uint8Array(N * N * 4), cloud = new Uint8Array(CN * CN)
    await share(N, () => [{ job: 'land' }], (d) => land.set(d.out, d.from * N))
    await share(N, (from, to) => {
      const h = new Float32Array((to - from + 2) * N)
      for (let y = from - 1; y <= to; y++) h.set(land.subarray(mod(y, N) * N, mod(y, N) * N + N), (y - from + 1) * N)
      return [{ job: 'cover', h }, [h.buffer]]
    }, (d) => { height.set(d.out, d.from * N); colour.set(d.rgb, d.from * N * 4) })
    await share(N, () => [{ job: 'shade', h: height, sun: SUN, peak: PEAK + 40 }], (d) => { for (let i = 0, o = d.from * N * 4 + 3; i < d.out.length; i++, o += 4) colour[o] = d.out[i] })
    await share(CN, () => [{ job: 'cloud' }], (d) => cloud.set(d.out, d.from * CN))
    tell(1)
    return { N, CN, height, colour, cloud }
  } finally {
    crew.forEach((w) => w.terminate())
    URL.revokeObjectURL(url)
  }
}

let world = null
/** height of the ground (trees included, lake beds below zero) at a place, any distance out */
function ground(x, z) {
  const { N, height } = world, k = N / TILE, M = N - 1
  const u = mod(x, TILE) * k - 0.5, v = mod(z, TILE) * k - 0.5, i = floor(u), j = floor(v), fx = u - i, fz = v - j
  const a = (j & M) * N, b = ((j + 1) & M) * N, l = i & M, r = (i + 1) & M
  return mix(mix(height[a + l], height[a + r], fx), mix(height[b + l], height[b + r], fx), fz)
}
/** the surface you would touch: ground or water */
const surface = (x, z) => max(0, ground(x, z))

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
const vec3 SUN = vec3(${SUN.map((v) => v.toFixed(6))});
const float TILE = ${TILE}., CLOUD_Y = ${CLOUD_Y}., CLOUD_H = ${CLOUD_H}., CLOUD_TILE = ${CLOUD_TILE}., PEAK = ${PEAK}.;
const int B4[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
float bayer(vec2 f) { ivec2 p = ivec2(f) & 3; return (float(B4[p.y * 4 + p.x]) + .5) / 16.; }
uint uh(uvec2 q) { q = q * uvec2(1597334677u, 3812015801u); uint n = (q.x ^ q.y) * 1597334677u; return n ^ (n >> 15); }
float hash(vec2 p) { return float(uh(uvec2(ivec2(floor(p))))) / 4294967295.; }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`
const QUAD = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); }`

const WORLD = HEAD + `
uniform vec3 uCam, uJet; // uCam wraps every eighth tile, since the small patterns (waves, grain) do not repeat with the land; uJet and uHits are measured from the camera
uniform mat3 uRot;
uniform vec4 uView; // width and height of the window in its own pixels, size of one of ours, height of the drawing
uniform vec2 uLens; // tan of half the view, and how far the line of sight sits above the middle
uniform float uTime, uTexel, uJetScale, uJetSee;
uniform vec4 uHits[8]; // place and age
uniform float uWet[8]; // size of the blast, below zero on water
uniform sampler2D uH, uA, uC, uShade;
out vec4 o;

const vec3 GOLD = vec3(.99, .74, .47), ROSE = vec3(.93, .62, .60), LILAC = vec3(.72, .61, .79);
vec3 haze(vec3 rd) {
  float a = dot(normalize(rd.xz + 1e-5), normalize(SUN.xz)) * .5 + .5;
  return a < .72 ? mix(LILAC, ROSE, smoothstep(.25, .72, a)) : mix(ROSE, GOLD, smoothstep(.72, 1., a));
}
// the farthest land keeps a tone of its own, so the horizon is a line, and lies where it really is
vec3 farLand(vec3 rd) { return haze(rd) * vec3(.84, .76, .88); }
vec3 sky(vec3 rd) {
  float a = dot(normalize(rd.xz + 1e-5), normalize(SUN.xz)) * .5 + .5, e = max(rd.y, 0.);
  vec3 c = haze(rd);
  c = mix(c, mix(vec3(.55, .49, .74), vec3(.93, .56, .49), a * a), smoothstep(.02, .24, e));
  c = mix(c, mix(vec3(.24, .27, .53), vec3(.45, .36, .62), a * a), smoothstep(.14, .62, e));
  // thin high streaks, combed one way
  vec2 q = rd.xz / (e + .16);
  q = vec2(q.x * .8 + q.y * .6, q.y * .8 - q.x * .6);
  float s = vnoise(q * vec2(.9, 7.) + vnoise(q * 1.7) * 2.) * .6 + vnoise(q * vec2(2.1, 17.)) * .4;
  c = mix(c, mix(vec3(.80, .62, .78), vec3(1., .74, .62), a * a), smoothstep(.56, .74, s) * smoothstep(.05, .2, e) * .62);
  float d = acos(clamp(dot(rd, SUN), -1., 1.));
  c = mix(c, vec3(1., .81, .52), .85 * pow(1. - smoothstep(.07, .42, d), 1.6));
  c = mix(c, vec3(1., .93, .74), step(d, .084));
  return mix(c, vec3(1., .985, .90), step(d, .070));
}
float H(vec2 p, float l) { return textureLod(uH, p / TILE, l).r; }
float puff(vec2 p, float l) { return textureLod(uC, (p + uTime * vec2(5., 2.)) / CLOUD_TILE, l).r; }
/** the jet's own shadow: its outline, thrown along a steeper line than the sun's so that it stays in sight */
float jetShade(vec3 p) {
  float up = uJet.y - p.y;
  if (up < 0.) return 0.;
  vec2 q = (p.xz + vec2(-.52, .31) * up - uJet.xz) / (uJetScale * 11.);
  return all(lessThan(abs(q), vec2(1))) ? texture(uShade, q * .5 + .5).r : 0.;
}
float cloudShade(vec3 p) { return smoothstep(.06, .22, puff(p.xz + SUN.xz * ((CLOUD_Y - p.y) / SUN.y), 1.)); }
vec3 light(vec3 c, float t, float b) {
  t = clamp(floor(t * 5. + b) / 5., 0., 1.);
  vec3 dark = vec3(.36, .31, .60), mid = vec3(.80, .67, .74), warm = vec3(1.22, 1.0, .76);
  return c * (t < .5 ? mix(dark, mid, t * 2.) : mix(mid, warm, t * 2. - 1.));
}

vec3 land(vec3 p, vec3 rel, float t, float l, float b) {
  float e = max(TILE / float(textureSize(uH, 0).x), t * uTexel);
  float h = H(p.xz, l), hx = H(p.xz + vec2(e, 0), l) - H(p.xz - vec2(e, 0), l), hz = H(p.xz + vec2(0, e), l) - H(p.xz - vec2(0, e), l);
  vec3 n = normalize(vec3(-hx, 2. * e, -hz));
  // up close the map's own squares are bigger than a pixel, so their edges are frayed
  float near = 1. - smoothstep(250., 900., t);
  vec2 q = p.xz;
  if (near > 0.) q += (vec2(vnoise(p.xz * .55), vnoise(p.xz * .55 + 37.)) - .5) * 6. * near;
  vec4 a = textureLod(uA, q / TILE, l);
  float grain = near > 0. ? (vnoise(p.xz * 1.3 + p.y) - .5) * .5 * near : 0.;
  float shade = textureLod(uA, p.xz / TILE, l).a * (1. - .85 * cloudShade(p)) * (1. - .8 * jetShade(rel));
  float lit = clamp(dot(n, SUN) * 2.5, 0., 1.) * shade;
  float tone = .13 + .10 * n.y + .82 * lit + grain * .5;
  // faint terraces: a darker lip at every step in height
  tone -= .09 * step(fract(p.y / 21.), .16) * (1. - smoothstep(900., 2600., t)) * step(7., p.y);
  return light(a.rgb, tone, b);
}

vec3 water(vec3 p, vec3 rel, vec3 rd, float t, float l, float b) {
  float wave = vnoise(p.xz * .045 + uTime * vec2(.22, .1)) + .5 * vnoise(p.xz * .13 - uTime * vec2(.3, .2)) - .75;
  float d = max(0., -H(p.xz, l)) + wave * 2.2;
  float band = d < 5. ? d / 5. : d < 15. ? 1. + (d - 5.) / 10. : d < 32. ? 2. + (d - 15.) / 17. : 3. + min((d - 32.) / 28., 1.);
  int k = int(clamp(floor(band + (b - .5) * .7), 0., 4.));
  vec3 c = k == 0 ? vec3(.62, .86, .78) : k == 1 ? vec3(.36, .69, .70) : k == 2 ? vec3(.23, .50, .63) : k == 3 ? vec3(.19, .34, .56) : vec3(.15, .22, .44);
  float sh = textureLod(uA, p.xz / TILE, l).a * (1. - .75 * cloudShade(p)), js = jetShade(rel);
  sh *= 1. - .8 * js;
  c *= mix(vec3(.58, .52, .78), vec3(1.04, .98, .92), floor(sh * 3. + b) / 3.);
  vec3 n = normalize(vec3(vnoise(p.xz * .09 + uTime * .5) - .5, 6., vnoise(p.xz * .09 + 71. - uTime * .4) - .5));
  vec3 r = reflect(rd, n); r.y = abs(r.y);
  float f = pow(1. - clamp(-rd.y, 0., 1.), 4.) * .85 + .03;
  vec3 s = sky(r);
  // a shore that stands in the way darkens the mirror
  float blocked = 0.;
  if (f > .12) for (float i = 1.; i < 7.; i++) { float q = i * i * 14.; if (H(p.xz + r.xz * q, l + 1.) > r.y * q + 1.) { blocked = 1.; break; } }
  s = mix(s, vec3(.33, .27, .45), blocked * .8);
  s = mix(s, vec3(.74, .50, .64), (1. - f) * .55); // by way of rose: straight from blue to gold is khaki
  c = mix(c, s, floor(f * 5. + b) / 5.);
  // short white glints, a little longer than wide
  float g = exp2(ceil(max(-3.4, log2(t * uTexel / 1.4)))), far = 1. - smoothstep(1500., 4200., t);
  vec2 cell = floor(p.xz / (vec2(7., 2.) * g));
  float tw = hash(mod(cell, 4096.)), on = step(.986, hash(cell + floor(uTime * 1.6 + tw * 9.)));
  if (on * far * sh > b * .6) c = vec3(1., .96, .90);
  // the sun's road
  float spec = pow(max(dot(normalize(vec3(r.x, r.y * .62 + .09, r.z)), SUN), 0.), 90.) * (1. - blocked) * max(sh, .25);
  float spark = hash(floor(p.xz / (vec2(5., 2.2) * g)) + floor(uTime * 5. + tw * 5.));
  if (spec * 1.15 > spark) c = spec > .55 && spark < .4 ? vec3(1., .97, .82) : vec3(1., .80, .50);
  // foam comes in toward the shore in broken lines
  if (l < 2.6) {
    float raw = -H(p.xz, l), edge = raw + (vnoise(p.xz * .16) - .5) * 2.6;
    float line = sin(edge * 1.9 + uTime * 1.15 + vnoise(p.xz * .05) * 5.);
    if ((edge < 1.1 || (edge < 5.4 && line > .72)) && vnoise(p.xz * .4 + uTime * .3) > .33) c = mix(vec3(.72, .66, .82), vec3(1., .95, .87), step(.5, sh));
  }
  return c;
}

void main() {
  float py = uView.w - gl_FragCoord.y; // rows from the top, as the panel counts them
  vec2 q = vec2(gl_FragCoord.x * uView.z - uView.x * .5, uView.y * .5 - py * uView.z) / (uView.y * .5);
  q.y -= uLens.y;
  vec3 v = uRot * vec3(q * uLens.x, 1.), rd = normalize(v);
  float b = bayer(gl_FragCoord.xy), px = uTexel, t = 0., end, hit = -1.;
  bool wet = false;

  if (uCam.y > PEAK) t = rd.y < 0. ? (PEAK - uCam.y) / rd.y : 1e9;
  end = rd.y < -1e-5 ? -uCam.y / rd.y : rd.y > 1e-5 ? max(0., (PEAK - uCam.y) / rd.y) : 1e9;
  bool sea = end < 17000. && rd.y < 0.;
  end = min(end, 17000.);
  float cell = TILE / float(textureSize(uH, 0).x), last = t;
  if (t < end) {
    for (int i = 0; i < 120; i++) {
      vec3 p = uCam + rd * t;
      float d = p.y - H(p.xz, max(0., log2(t * px / cell)));
      if (d < 0.) { hit = t; break; }
      last = t;
      t += max(d * .52, .5 + t * .0045);
      if (t > end) break;
    }
    if (hit > 0.) {
      float a = last, z = hit;
      for (int i = 0; i < 6; i++) { float m = (a + z) * .5; vec3 p = uCam + rd * m; if (p.y < H(p.xz, max(0., log2(m * px / cell)))) z = m; else a = m; }
      hit = z;
      if (sea && hit > end) hit = -1.;
    }
    if (hit < 0. && sea) { hit = end; wet = true; }
  }

  // the clouds, as solid heaps in one layer
  float c0 = (CLOUD_Y - 26. - uCam.y) / rd.y, c1 = (CLOUD_Y + CLOUD_H - uCam.y) / rd.y, ch = -1.;
  if (c0 > c1) { float s = c0; c0 = c1; c1 = s; }
  if (abs(rd.y) < 1e-4) { bool in_ = uCam.y > CLOUD_Y - 26. && uCam.y < CLOUD_Y + CLOUD_H; c0 = in_ ? 0. : 1e9; c1 = 1e9; }
  c0 = max(c0, 0.); c1 = min(c1, min(hit > 0. ? hit : 1e9, 12000.));
  if (c0 < c1) {
    float ct = c0 + b * 3., was = ct, jd = length(uJet), jc = jd > 1. ? dot(rd, uJet / jd) : 0.;
    // whatever hides the jet is thinned out around it
    float thin = uJetSee * (1. - smoothstep(.0, 1., acos(clamp(jc, -1., 1.)) * jd / (uJetScale * 17.)));
    for (int i = 0; i < 56; i++) {
      vec3 p = uCam + rd * ct;
      float cl = max(0., log2(ct * px / 4.)), c = puff(p.xz, cl), y = p.y - CLOUD_Y;
      float top = c * CLOUD_H, d = c < .055 ? 1. : max(y - top, -26. * min(1., c * 3.) - y);
      if (d < 0. && b < ct / 46. && !(ct < jd && b < thin * 1.02)) { ch = ct; break; }
      was = ct;
      ct += max(5. + ct * .011, (y - CLOUD_H * min(1., c + .28)) * .7);
      if (ct > c1) break;
    }
    if (ch > 0.) for (int i = 0; i < 4; i++) {
      float m = (was + ch) * .5; vec3 p = uCam + rd * m; float c = puff(p.xz, max(0., log2(m * px / 4.))), y = p.y - CLOUD_Y;
      if (c >= .055 && y < c * CLOUD_H && y > -26. * min(1., c * 3.)) ch = m; else was = m;
    }
  }

  vec3 col;
  float dist = -1.;
  if (ch > 0.) {
    dist = ch;
    vec3 rel = rd * ch, p = uCam + rel;
    float cl = max(1., log2(ch * px / 4.)), e = 9. + ch * px;
    float c = puff(p.xz, cl), y = (p.y - CLOUD_Y) / CLOUD_H;
    vec3 n = normalize(vec3(puff(p.xz - vec2(e, 0), cl) - puff(p.xz + vec2(e, 0), cl), 2. * e / CLOUD_H * .62, puff(p.xz - vec2(0, e), cl) - puff(p.xz + vec2(0, e), cl)));
    float ahead = max(puff(p.xz + SUN.xz * 34., cl) - y - .05, puff(p.xz + SUN.xz * 85., cl) - y - .15);
    float tone = .27 + .66 * dot(n, normalize(SUN + vec3(0, .12, 0))) + .20 * y - 1.1 * max(ahead, 0.);
    if (p.y < CLOUD_Y + 2.) tone = .14 + .1 * c;
    tone -= .5 * jetShade(rel);
    int k = int(clamp(floor(tone * 5.6 + b - .5), 0., 4.));
    col = k == 4 ? vec3(1., .92, .76) : k == 3 ? vec3(.99, .77, .60) : k == 2 ? vec3(.89, .60, .58) : k == 1 ? vec3(.70, .52, .67) : vec3(.48, .40, .62);
  } else if (hit > 0.) {
    dist = hit;
    vec3 rel = rd * hit, p = uCam + rel;
    float l = max(0., log2(hit * px / cell));
    if (wet) p.y = 0.;
    col = wet ? water(p, rel, rd, hit, l, b) : land(p, rel, hit, l, b);
    // where missiles came down
    for (int i = 0; i < 8; i++) {
      float age = uHits[i].w; if (age < 0. || age > 24.) continue;
      float big = abs(uWet[i]), r = length(rel.xz - uHits[i].xz) / big, rag = vnoise(p.xz * .22) * 14.;
      if (r > 520.) continue;
      float ring = age * 230. + 8.;
      if (age < 1.6 && abs(r - ring) < 3. + age * 5. + dist * px / big && b > age * .55) col = wet ? vec3(1., .97, .92) : vec3(1., .86, .66);
      if (uWet[i] < 0.) {
        if (wet && age < 9.) {
          float w = sin(r * .32 - age * 5.) + vnoise(p.xz * .3 + age) * 1.4 - .7;
          if (r < 34. + age * 9. && w > .15 + age * .13 && b > age * .1) col = vec3(.98, .95, .92);
        }
      } else if (!wet) {
        float s = r + rag;
        if (s < 46. && b < (24. - age) * .2) {
          col = mix(col * .32, vec3(.13, .10, .16), step(s, 32.));
          float em = hash(floor(p.xz / 3.) + floor(uTime * 3.) * .0), pulse = .5 + .5 * sin(uTime * 4. + em * 40.);
          if (em > .80 + age * .012 && s < 38.) col = pulse > .55 ? vec3(1., .62, .22) : vec3(.82, .25, .16);
        }
      }
    }
  } else col = rd.y < 0. ? farLand(rd) : sky(rd);

  if (dist > 0.) {
    float f = 1. - exp(-pow(dist / 6200., 1.7));
    f = max(f, smoothstep(9000., 16500., dist));
    f = clamp(floor(f * 9. + b) / 9., 0., 1.);
    col = mix(col, farLand(rd), f);
    float z = dist * dot(rd, uRot[2]);
    gl_FragDepth = clamp((30000. / 29999.2) * (1. - .8 / z), 0., 1.);
  } else gl_FragDepth = 1.;
  o = vec4(col, 1);
}`

const MESH_V = `#version 300 es
layout(location = 0) in vec3 aP; layout(location = 1) in vec3 aN; layout(location = 2) in vec2 aM; // paint, and which missile
uniform mat4 uVP; uniform mat3 uFrame; uniform vec3 uAt; uniform float uScale; uniform int uGone;
out vec3 vP; flat out vec3 vN; flat out float vM;
void main() {
  vP = aP; vN = uFrame * aN; vM = aM.x;
  bool gone = aM.y > .5 && ((uGone >> int(aM.y - .5)) & 1) == 1;
  gl_Position = gone ? vec4(2, 2, 2, 1) : uVP * vec4(uAt + uFrame * aP * uScale, 1);
}`
const MESH_F = HEAD + `
in vec3 vP; flat in vec3 vN; flat in float vM; uniform float uHeat; out vec4 o;
void main() {
  int m = int(vM + .5);
  vec3 c = vec3(.63, .65, .72);
  if (m == 0) { // splinter camouflage: straight-edged patches
    vec2 p = vP.xz;
    float a = p.x * .9 + p.y * .55, d = abs(p.x) * .7 - p.y * .8;
    if (fract(a * .19 + .1) < .42 && fract(d * .16 + .3) < .62) c = vec3(.35, .39, .50);
    else if (fract(d * .21 + .55) < .3) c = vec3(.49, .51, .61);
  } else if (m == 1) c = vec3(.22, .21, .28);
  else if (m == 2) c = vec3(.90, .66, .28);
  else if (m == 3) c = vec3(.83, .22, .20);
  else if (m == 4) c = vec3(.30, .28, .33);
  else if (m == 6) c = vec3(.88, .87, .86);
  else if (m == 7) c = vec3(.16, .14, .21);
  if (m == 5) { o = vec4(mix(vec3(.62, .22, .20), vec3(1., .90, .66), uHeat), 1); return; }
  vec3 n = normalize(vN);
  float l = dot(n, SUN) * .72 + n.y * .42;
  c *= l > .34 ? vec3(1.20, 1.14, 1.08) : l > -.08 ? vec3(.88, .82, .88) : vec3(.52, .45, .68);
  if (m == 2 && l > .5) c = vec3(1., .92, .66);
  o = vec4(c, 1);
}`
const SHADE_V = `#version 300 es
layout(location = 0) in vec3 aP; uniform mat3 uFrame;
void main() { vec3 p = uFrame * aP; gl_Position = vec4((p.xz - vec2(-.52, .31) * p.y) / 11., 0, 1); }`
const SHADE_F = `#version 300 es
precision mediump float; out vec4 o; void main() { o = vec4(1); }`

const EDGE = `#version 300 es
precision highp float; uniform sampler2D uJ; out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), z = textureSize(uJ, 0) - 1;
  vec4 c = texelFetch(uJ, p, 0);
  if (c.a > .5) { o = c; return; }
  float n = texelFetch(uJ, clamp(p + ivec2(1, 0), ivec2(0), z), 0).a + texelFetch(uJ, clamp(p - ivec2(1, 0), ivec2(0), z), 0).a + texelFetch(uJ, clamp(p + ivec2(0, 1), ivec2(0), z), 0).a + texelFetch(uJ, clamp(p - ivec2(0, 1), ivec2(0), z), 0).a;
  if (n < .5) discard;
  o = vec4(.13, .10, .20, 1);
}`

const LINE_V = `#version 300 es
layout(location = 0) in vec4 aP; uniform mat4 uVP; out float vA;
void main() { vA = aP.w; gl_Position = uVP * vec4(aP.xyz, 1); }`
const LINE_F = HEAD + `in float vA; uniform vec3 uCol; out vec4 o; void main() { if (bayer(gl_FragCoord.xy) > vA) discard; o = vec4(uCol, 1); }`

const PLUME_V = `#version 300 es
uniform mat4 uVP; uniform mat3 uFrame; uniform vec3 uAt, uFrom; uniform vec4 uSize; out float vL;
void main() { // a cone of eight sides
  int s = gl_VertexID / 6, k = gl_VertexID % 6; float i = float(s + (k == 1 || k == 2 || k == 4 ? 1 : 0)), e = k == 2 || k == 4 || k == 5 ? 1. : 0.;
  float a = i * .785398, r = mix(uSize.x, uSize.y, e); vL = e;
  gl_Position = uVP * vec4(uAt + uFrame * (uFrom + vec3(cos(a) * r, sin(a) * r, e * uSize.z)) * uSize.w, 1);
}`
const PLUME_F = HEAD + `in float vL; uniform vec3 uCol; uniform vec2 uFade; out vec4 o;
void main() { float a = uFade.x * (1. - vL * vL) * (.82 + .18 * step(.5, fract(vL * 5. - uFade.y * 3.))); if (bayer(gl_FragCoord.xy) > a) discard; o = vec4(uCol, 1); }`

const PUFF_V = `#version 300 es
layout(location = 0) in vec4 aP; layout(location = 1) in vec3 aI; uniform mat4 uVP; uniform float uPt; out vec3 vI; flat out float vS;
void main() { gl_Position = uVP * vec4(aP.xyz, 1); vI = aI; vS = clamp(aP.w * uPt / max(gl_Position.w, .5), 1., 250.); gl_PointSize = vS; }`
const PUFF_F = HEAD + `
in vec3 vI; flat in float vS; uniform vec2 uSunAt; out vec4 o; // vI: age 0 to 1, kind, its own number
void main() {
  vec2 q = gl_PointCoord * 2. - 1.; q.y = -q.y;
  int k = int(vI.y + .5); float b = bayer(gl_FragCoord.xy), r = length(q), a = vI.x;
  if (vS > 3.) { float n = vnoise(q * 2.2 + vI.z * 61.); if (r + n * .5 > 1.1) discard; }
  float l = dot(q, uSunAt) * .45 + .5 + (vnoise(q * 2.6 + vI.z * 17.) - .5) * .5;
  vec3 c; float keep = 1.;
  if (k == 0) { c = l > .62 ? vec3(1., .93, .84) : l > .36 ? vec3(.86, .74, .80) : vec3(.62, .54, .70); keep = (1. - a) * 1.1; }
  else if (k == 1) { float h = a * 1.25 + r * .45 - .12; c = h < .28 ? vec3(1., .98, .84) : h < .52 ? vec3(1., .80, .34) : h < .78 ? vec3(.95, .47, .18) : h < 1.02 ? vec3(.66, .20, .19) : vec3(.27, .20, .30); keep = 1.7 - a * 1.6; }
  else if (k == 2) { c = l > .66 ? vec3(.80, .62, .69) : l > .44 ? vec3(.49, .43, .61) : l > .24 ? vec3(.30, .25, .47) : vec3(.18, .15, .31); keep = (1. - a) * 1.7; }
  else if (k == 3) { c = l > .42 ? vec3(1., .97, .93) : vec3(.74, .78, .88); keep = (1. - a) * 1.5; }
  else if (k == 4) { c = a < .4 ? vec3(1., .85, .45) : a < .75 ? vec3(.96, .47, .18) : vec3(.62, .18, .18); }
  else if (k == 5) { c = vec3(.97, .94, .92); keep = (1. - a) * 1.3; }
  else { c = vec3(1., .98, .90); }
  if (b > keep) discard;
  o = vec4(c, 1);
}`

const FINAL = HEAD + `uniform sampler2D uS; uniform sampler3D uLut; uniform float uFlash; out vec4 o;
void main() {
  vec3 c = texelFetch(uS, ivec2(gl_FragCoord.xy), 0).rgb;
  c = mix(c, vec3(1., .95, .82), uFlash);
  c += (bayer(gl_FragCoord.xy) - .5) * .045;
  o = vec4(texture(uLut, clamp(c, 0., 1.)).rgb, 1);
}`

// The fighter, in metres: nose toward -z, right wing toward +x. Every face carries its own flat normal.
const CAMO = 0, DARK = 1, GLASS = 2, RED = 3, STEEL = 4, HOT = 5, WHITE = 6, HOLE = 7
const NOZZLE = [1.0, 0.05, 8.75], TIP = [6.9, 0.1, 3.9], RAILS = [[-3.5, -0.62, 1.7], [3.5, -0.62, 1.7], [-5.1, -0.55, 2.7], [5.1, -0.55, 2.7]]

function meshMaker() {
  const out = []
  /** one flat face, turned so that it looks away from `inside` */
  const face = (pts, paint, inside, rail = 0) => {
    let n = norm(cross([0, 1, 2].map((i) => pts[1][i] - pts[0][i]), [0, 1, 2].map((i) => pts[pts.length - 1][i] - pts[0][i])))
    const mid = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length)
    if (dot(n, [mid[0] - inside[0], mid[1] - inside[1], mid[2] - inside[2]]) < 0) n = n.map((v) => -v)
    for (let i = 1; i < pts.length - 1; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) out.push(...p, ...n, paint, rail)
  }
  /** a tube through rings of [z, half width, top, bottom, x, paint of the stretch that follows] */
  const tube = (rings, rail = 0, cap = null) => {
    const ring = ([z, w, t, b, x = 0]) => { const m = (t + b) / 2, h = (t - b) / 2; return [[x - w * 0.5, t, z], [x + w * 0.5, t, z], [x + w, m + h * 0.35, z], [x + w, m - h * 0.45, z], [x + w * 0.5, b, z], [x - w * 0.5, b, z], [x - w, m - h * 0.45, z], [x - w, m + h * 0.35, z]] }
    for (let i = 0; i < rings.length - 1; i++) {
      const a = ring(rings[i]), b = ring(rings[i + 1]), c = [rings[i][4] ?? 0, (rings[i][2] + rings[i][3]) / 2, (rings[i][0] + rings[i + 1][0]) / 2]
      for (let k = 0; k < 8; k++) face([a[k], a[(k + 1) % 8], b[(k + 1) % 8], b[k]], rings[i][5] ?? CAMO, c, rail)
    }
    if (cap !== null) { const r = rings[rings.length - 1]; face(ring(r), cap, [r[4] ?? 0, (r[2] + r[3]) / 2, r[0] - 1], rail) }
  }
  /** a thin plate: outline in order, thickness across `n` */
  const plate = (pts, n, th, paint) => {
    const a = pts.map((p) => along(p, n, th)), b = pts.map((p) => along(p, n, -th))
    const mid = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length)
    face(a, paint, mid); face(b, paint, mid)
    for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; face([a[i], a[j], b[j], b[i]], paint, mid) }
  }
  return { out, face, tube, plate }
}

function jetMesh() {
  const { out, tube, plate } = meshMaker()
  tube([[-10.4, 0.03, 0.02, -0.04, 0, DARK], [-9.0, 0.34, 0.27, -0.33, 0, DARK], [-7.3, 0.62, 0.5, -0.55, 0, CAMO], [-5.2, 0.86, 0.72, -0.72, 0, CAMO], [-2.2, 1.0, 0.95, -0.8, 0, CAMO], [2.2, 1.05, 0.98, -0.72, 0, CAMO], [7.2, 0.5, 0.5, -0.4, 0, CAMO]])
  tube([[-6.7, 0.1, 0.62, 0.45, 0, GLASS], [-5.8, 0.42, 1.12, 0.5, 0, GLASS], [-4.6, 0.52, 1.42, 0.5, 0, GLASS], [-3.2, 0.48, 1.34, 0.5, 0, GLASS], [-1.6, 0.26, 1.02, 0.5, 0, CAMO], [1.4, 0.2, 1.0, 0.5, 0, CAMO]])
  for (const s of [-1, 1]) {
    // intake, engine and nozzle in one line
    tube([[-3.5, 0.62, 0.45, -0.85, s * 1.45, HOLE], [-3.2, 0.66, 0.5, -0.88, s * 1.45, CAMO], [1.5, 0.8, 0.66, -0.86, s * 1.3, CAMO], [6.4, 0.88, 0.76, -0.72, s * 1.05, CAMO], [7.3, 0.84, 0.72, -0.64, s, STEEL], [8.7, 0.62, 0.54, -0.44, s, STEEL]], 0, HOT)
    plate([[s * 1.6, 0.12, -3.2], [s * 2.6, 0.12, -1.3], [s * 2.6, 0.12, 0.6], [s * 1.6, 0.12, 0.6]], [0, 1, 0], 0.07, CAMO)
    plate([[s * 1.7, 0.1, -1.7], [s * 6.7, 0.02, 2.9], [s * 6.9, 0.02, 3.1], [s * 6.9, 0.02, 4.5], [s * 1.7, 0.1, 5.3]], [0, 1, 0], 0.11, CAMO)
    plate([[s * 1.7, 0.0, 5.5], [s * 4.5, -0.05, 7.9], [s * 4.5, -0.05, 9.0], [s * 1.7, 0.0, 8.4]], [0, 1, 0], 0.08, CAMO)
    const lean = norm([cos(0.42), s * -sin(0.42), 0]), root = [s * 1.45, 0.6], tip = [s * 2.85, 3.75], cap = 0.8
    const at = (k, z) => [mix(root[0], tip[0], k), mix(root[1], tip[1], k), z], le = (k) => mix(2.5, 6.0, k), te = (k) => mix(7.2, 7.9, k)
    plate([at(0, le(0)), at(cap, le(cap)), at(cap, te(cap)), at(0, te(0))], lean, 0.09, CAMO)
    plate([at(cap, le(cap)), at(1, le(1)), at(1, te(1)), at(cap, te(cap))], lean, 0.1, RED)
  }
  RAILS.forEach(([x, y, z], i) => {
    plate([[x, y + 0.2, z - 0.8], [x, y + 0.62, z - 0.6], [x, y + 0.62, z + 1], [x, y + 0.2, z + 0.9]], [1, 0, 0], 0.07, STEEL)
    missileParts(tube, plate, [x, y, z], i + 1)
  })
  return new Float32Array(out)
}
function missileParts(tube, plate, [x, y, z], rail) {
  tube([[z - 1.9, 0.02, y + 0.02, y - 0.02, x, RED], [z - 1.4, 0.17, y + 0.17, y - 0.17, x, WHITE], [z + 1.5, 0.17, y + 0.17, y - 0.17, x, DARK]], rail, DARK)
  if (!rail) for (const n of [[0, 1, 0], [1, 0, 0]]) { const w = [n[1], n[0], 0]; plate([along([x, y, z + 0.7], w, -0.6), along([x, y, z + 0.2], w, 0), along([x, y, z + 0.7], w, 0.6), along([x, y, z + 1.4], w, 0.6), along([x, y, z + 1.4], w, -0.6)], n, 0.04, WHITE) }
}
function missileMesh() { const m = meshMaker(); missileParts(m.tube, m.plate, [0, 0, 0], 0); return new Float32Array(m.out) }

const view = { W: 0, H: 0, ui: 2, px: 2, uw: 0, uh: 0, gw: 0, gh: 0 } // window in device pixels; how many of them one pixel of the panel and of the world takes
const cam = { at: [0, 0, 0], fr: null, tan: 0.5, lift: 0, see: 1 }
let gl, prog, tex = {}, fbo = {}, mesh = {}, buf = {}

function program(v, f) {
  const p = gl.createProgram()
  for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); p[t] = o }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(p[gl.VERTEX_SHADER]) || gl.getShaderInfoLog(p[gl.FRAGMENT_SHADER]) || gl.getProgramInfoLog(p))
  const u = {}
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n) }
  return { p, u }
}
function texture(target, filter, wrap) {
  const t = gl.createTexture()
  gl.bindTexture(target, t)
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter[0]); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter[1])
  for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) if (a !== gl.TEXTURE_WRAP_R || target === gl.TEXTURE_3D) gl.texParameteri(target, a, wrap)
  return t
}

const toLab = (r, g, b) => {
  const f = (v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  r = f(r); g = f(g); b = f(b)
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b)
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.026 * l + 0.7828 * m - 0.8087 * s]
}
/** The picture's whole palette. Every pixel of the world ends up as one of these. */
const PALETTE = `fffbe6 ffedbd ffd98c ffc476 f9ac6b ee9468 dd7f6d c9707b a9648a 84589a 684c8c 4d3f78 3a3465 2a2850 1d1b3c 120f26
f4eef4 d9cde0 b9a6cc 9a86b4 7d6d9b 635a80 4a4763 332f48
f0b13e d98c2e e2702b c65127 9c3a2c b03334 8a2838 5f2238 451c36
d2c67c b3ad63 8f9156 6d7650 4d5b4a 334a48 25343f 7a6a54 9c8262 c7a67a e6c898
b5e6cf 86cfc1 5fb0b4 45899f 376788 2f4a75 26355f 1c2549
c9c9d4 a9abbc 878aa0 666a84 4b4f6b 33364f e7a08c d88f98 f3b79a c79bb0 5c3550 44304a
8a7f95 a89cb0 6b6284 ff7a2a ffe04a 5a3a55 7d4a5c a35a5e`.split(/\s+/).map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255))
function paletteCube() {
  const n = 40, out = new Uint8Array(n * n * n * 4), labs = PALETTE.map((c) => toLab(...c))
  for (let b = 0, k = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++, k += 4) {
    const q = toLab((r + 0.5) / n, (g + 0.5) / n, (b + 0.5) / n)
    let best = 9, at = 0
    for (let i = 0; i < labs.length; i++) { const l = labs[i], d = (q[0] - l[0]) ** 2 * 1.4 + (q[1] - l[1]) ** 2 * 2.2 + (q[2] - l[2]) ** 2 * 2.2; if (d < best) { best = d; at = i } }
    for (let i = 0; i < 3; i++) out[k + i] = PALETTE[at][i] * 255 + 0.5
    out[k + 3] = 255
  }
  return [n, out]
}

const vao = (data, sizes) => {
  const v = gl.createVertexArray(), b = gl.createBuffer(), step = sizes.reduce((a, c) => a + c, 0)
  gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b)
  gl.bufferData(gl.ARRAY_BUFFER, data, typeof data === 'number' ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW)
  let o = 0
  sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, step * 4, o * 4); o += s })
  return { v, b, n: typeof data === 'number' ? 0 : data.length / step }
}

const TRAIL = 120, PUFFS = 1500
function startGL(canvas) {
  gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' })
  if (!gl) throw new Error('This browser has no WebGL2')
  prog = { world: program(QUAD, WORLD), mesh: program(MESH_V, MESH_F), shade: program(SHADE_V, SHADE_F), edge: program(QUAD, EDGE), line: program(LINE_V, LINE_F), plume: program(PLUME_V, PLUME_F), puff: program(PUFF_V, PUFF_F), final: program(QUAD, FINAL) }
  mesh = { jet: vao(jetMesh(), [3, 3, 2]), missile: vao(missileMesh(), [3, 3, 2]), none: { v: gl.createVertexArray() } }
  buf = { line: vao(TRAIL * 16, [4]), puff: vao((PUFFS + 16) * 28, [4, 3]) }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)

  const { N, CN, height, colour, cloud } = world, L = gl.LINEAR, LM = gl.LINEAR_MIPMAP_LINEAR
  tex.h = texture(gl.TEXTURE_2D, [LM, L], gl.REPEAT)
  for (let n = N, a = height, l = 0; ; l++) {
    gl.texImage2D(gl.TEXTURE_2D, l, gl.R16F, n, n, 0, gl.RED, gl.FLOAT, a)
    if (n === 1) break
    const m = n >> 1, b = new Float32Array(m * m)
    for (let y = 0, k = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = y * 2 * n + x * 2; b[k++] = (a[i] + a[i + 1] + a[i + n] + a[i + n + 1]) / 4 }
    n = m; a = b
  }
  tex.a = texture(gl.TEXTURE_2D, [LM, gl.NEAREST], gl.REPEAT)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, colour); gl.generateMipmap(gl.TEXTURE_2D)
  tex.c = texture(gl.TEXTURE_2D, [LM, L], gl.REPEAT)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, CN, CN, 0, gl.RED, gl.UNSIGNED_BYTE, cloud); gl.generateMipmap(gl.TEXTURE_2D)
  const [n, cube] = paletteCube()
  tex.lut = texture(gl.TEXTURE_3D, [gl.NEAREST, gl.NEAREST], gl.CLAMP_TO_EDGE)
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, n, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, cube)
  tex.shade = texture(gl.TEXTURE_2D, [L, L], gl.CLAMP_TO_EDGE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 96, 96, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  fbo.shade = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.shade)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex.shade, 0)
}
function sizeGL() {
  const { gw, gh } = view
  gl.canvas.width = gw; gl.canvas.height = gh
  for (const k of ['s', 'j', 'z']) if (tex[k]) gl.deleteTexture(tex[k])
  const near = [gl.NEAREST, gl.NEAREST]
  for (const k of ['s', 'j']) { tex[k] = texture(gl.TEXTURE_2D, near, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gw, gh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null) }
  tex.z = texture(gl.TEXTURE_2D, near, gl.CLAMP_TO_EDGE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, gw, gh, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null)
  for (const k of ['s', 'j']) {
    fbo[k] ??= gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[k])
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex[k], 0)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex.z, 0)
  }
}

const rel = (p) => [p[0] - cam.at[0], p[1] - cam.at[1], p[2] - cam.at[2]]
/** where a direction, or a place measured from the camera, falls on the window, in device pixels (null when behind) */
function toScreen(d) {
  const z = dot(d, cam.fr[2])
  if (z < 1e-4) return null
  const k = view.H / 2 / cam.tan / z
  return [view.W / 2 + dot(d, cam.fr[0]) * k, (view.H / 2) * (1 - cam.lift) - dot(d, cam.fr[1]) * k]
}
function viewMatrix() {
  const [r, u, f] = cam.fr, CW = view.gw * view.px, CH = view.gh * view.px, n = 0.8, F = 30000
  const kx = view.H / (CW * cam.tan), ox = view.W / CW - 1, ky = view.H / (CH * cam.tan), oy = 1 - (view.H * (1 - cam.lift)) / CH, A = (F + n) / (F - n), B = (-2 * F * n) / (F - n)
  const m = new Float32Array(16)
  for (let i = 0; i < 3; i++) { m[i * 4] = kx * r[i] + ox * f[i]; m[i * 4 + 1] = ky * u[i] + oy * f[i]; m[i * 4 + 2] = A * f[i]; m[i * 4 + 3] = f[i] }
  m[14] = B
  return m
}
const bind = (unit, target, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); gl.uniform1i(loc, unit) }
const back = ([r, u, f]) => new Float32Array([...r, ...u, -f[0], -f[1], -f[2]])

function draw(time) {
  const { gw, gh } = view, VP = viewMatrix(), jp = rel(jet.at), jf = back(jet.fr), T2 = gl.TEXTURE_2D
  const scale = jet.scale, showJet = hypot(...jp) > 8.5 * scale
  gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE)

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.shade); gl.viewport(0, 0, 96, 96); gl.disable(gl.DEPTH_TEST)
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
  gl.useProgram(prog.shade.p); gl.uniformMatrix3fv(prog.shade.u.uFrame, false, jf); gl.bindVertexArray(mesh.jet.v); gl.drawArrays(gl.TRIANGLES, 0, mesh.jet.n)

  gl.viewport(0, 0, gw, gh); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.s)
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.ALWAYS)
  let u = prog.world.u
  gl.useProgram(prog.world.p); gl.bindVertexArray(mesh.none.v)
  gl.uniform3f(u.uCam, mod(cam.at[0], TILE * 8), cam.at[1], mod(cam.at[2], TILE * 8)); gl.uniform3f(u.uJet, ...jp)
  gl.uniformMatrix3fv(u.uRot, false, new Float32Array(cam.fr.flat()))
  gl.uniform4f(u.uView, view.W, view.H, view.px, gh); gl.uniform2f(u.uLens, cam.tan, cam.lift)
  gl.uniform1f(u.uTime, time % 4096); gl.uniform1f(u.uTexel, (2 * cam.tan * view.px) / view.H); gl.uniform1f(u.uJetScale, scale); gl.uniform1f(u.uJetSee, showJet ? cam.see : 0)
  gl.uniform4fv(u.uHits, new Float32Array(hits.flatMap((h) => [...rel(h.at), h.age]))); gl.uniform1fv(u.uWet, new Float32Array(hits.map((h) => (h.wet ? -h.big : h.big))))
  bind(0, T2, tex.h, u.uH); bind(1, T2, tex.a, u.uA); bind(2, T2, tex.c, u.uC); bind(3, T2, tex.shade, u.uShade)
  gl.drawArrays(gl.TRIANGLES, 0, 3)

  // solid things go to a sheet of their own, so that they can be outlined
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.j); gl.clear(gl.COLOR_BUFFER_BIT); gl.depthFunc(gl.LEQUAL)
  u = prog.mesh.u; gl.useProgram(prog.mesh.p); gl.uniformMatrix4fv(u.uVP, false, VP)
  if (showJet) {
    gl.uniformMatrix3fv(u.uFrame, false, jf); gl.uniform3f(u.uAt, ...jp); gl.uniform1f(u.uScale, scale); gl.uniform1f(u.uHeat, clamp(jet.power * 0.45 + jet.boost * 0.6, 0, 1))
    gl.uniform1i(u.uGone, rails.reduce((m, r, i) => m | (r > 0 ? 1 << i : 0), 0))
    gl.bindVertexArray(mesh.jet.v); gl.drawArrays(gl.TRIANGLES, 0, mesh.jet.n)
  }
  gl.bindVertexArray(mesh.missile.v); gl.uniform1i(u.uGone, 0)
  for (const m of missiles) { gl.uniformMatrix3fv(u.uFrame, false, back(m.fr)); gl.uniform3f(u.uAt, ...rel(m.at)); gl.uniform1f(u.uScale, m.scale); gl.drawArrays(gl.TRIANGLES, 0, mesh.missile.n) }

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.s); gl.disable(gl.DEPTH_TEST)
  gl.useProgram(prog.edge.p); gl.bindVertexArray(mesh.none.v); bind(0, T2, tex.j, prog.edge.u.uJ); gl.drawArrays(gl.TRIANGLES, 0, 3)

  gl.enable(gl.DEPTH_TEST); gl.depthMask(false)
  u = prog.line.u; gl.useProgram(prog.line.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3f(u.uCol, 1, 0.95, 0.92)
  gl.bindVertexArray(buf.line.v); gl.bindBuffer(gl.ARRAY_BUFFER, buf.line.b)
  for (const t of trails) { const d = trailLine(t); if (d.length > 4) { gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); gl.drawArrays(gl.LINE_STRIP, 0, d.length / 4) } }
  for (const h of hits) if (h.age < 0.9) { // the blast's ring in the air
    const d = new Float32Array(49 * 4), r = (12 + h.age * 260) * h.big, c = rel(h.at)
    for (let i = 0; i < 49; i++) d.set([c[0] + cos((i / 48) * TAU) * r, c[1] + 6 + h.age * 40, c[2] + sin((i / 48) * TAU) * r, 1 - h.age], i * 4)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); gl.drawArrays(gl.LINE_STRIP, 0, 49)
  }

  if (showJet) {
    u = prog.plume.u; gl.useProgram(prog.plume.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniformMatrix3fv(u.uFrame, false, jf); gl.uniform3f(u.uAt, ...jp); gl.bindVertexArray(mesh.none.v)
    const b = jet.boost, len = 1.2 + jet.power * 1.6 + b * 9.5
    for (const s of [-1, 1]) for (const [r, l, c, a] of [[0.6, 1, [0.78, 0.36, 0.52], 0.5 + b * 0.3], [0.46, 0.78, [1, 0.62, 0.24], 0.65 + b * 0.35], [0.3, 0.52, [1, 0.98, 0.9], 0.35 + b * 0.75]]) {
      const j = 0.9 + 0.1 * sin(time * 47 + s * 2 + l * 9)
      gl.uniform3f(u.uFrom, NOZZLE[0] * s, NOZZLE[1], NOZZLE[2]); gl.uniform4f(u.uSize, r, r * 0.12, len * l * j, scale); gl.uniform3f(u.uCol, ...c); gl.uniform2f(u.uFade, a, time)
      gl.drawArrays(gl.TRIANGLES, 0, 48)
    }
  }

  gl.depthMask(true)
  const pd = puffData()
  if (pd.length) {
    u = prog.puff.u; gl.useProgram(prog.puff.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uPt, view.H / view.px / cam.tan)
    const sx = dot(SUN, cam.fr[0]), sy = dot(SUN, cam.fr[1]) + 0.35, l = hypot(sx, sy) || 1
    gl.uniform2f(u.uSunAt, sx / l, sy / l)
    gl.bindVertexArray(buf.puff.v); gl.bindBuffer(gl.ARRAY_BUFFER, buf.puff.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pd); gl.drawArrays(gl.POINTS, 0, pd.length / 7)
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST)
  u = prog.final.u; gl.useProgram(prog.final.p); gl.bindVertexArray(mesh.none.v)
  bind(0, T2, tex.s, u.uS); bind(1, gl.TEXTURE_3D, tex.lut, u.uLut); gl.uniform1f(u.uFlash, flash)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

const TOP = 0, CHASE = 1, COCKPIT = 2, VIEW_NAMES = ['TOP', 'CHASE', 'COCKPIT']
const CRUISE = 950, CEILING = 1650, CRUISE_SPEED = 155, BURNER_SPEED = 300
const EYE = [0, 1.15, -4.4]
const jet = { at: [600, CRUISE, 1500], fr: null, yaw: 4.6, pitch: 0, roll: 0, spin: 0, spinWay: 1, yawRate: 0, pitchRate: 0, speed: CRUISE_SPEED, power: 0.5, boost: 0, g: 1, climb: 0, slip: 0, pull: false, over: 0, wet: false, scale: 1, clock: 0 }
let mode = CHASE, blend = 1, from = null, shake = 0, camYaw = jet.yaw, camPitch = 0, camRoll = 0, wide = 0, low = 0
/** what the player asks for: the pointer from -1 to 1 (y up), where it is on the window, and the held burner */
const ask = { live: false, x: 0, y: 0, sx: 0, sy: 0, burn: false }
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

const dead = (v) => { const a = max(0, abs(v) - 0.06) / 0.94; return Math.sign(v) * a * (0.55 + 0.45 * a) }

function fly(dt) {
  const j = jet
  j.clock += dt
  let turn, climb // the turn rate and the climb angle asked for
  const level = clamp((CRUISE - j.at[1]) * 0.0024, -0.42, 0.42)
  if (!ask.live) {
    turn = sin(j.clock * 0.33) * 0.34
    climb = level + sin(j.clock * 0.21) * 0.05
  } else if (mode === TOP) {
    const p = toScreen(rel(j.at)) ?? [view.W / 2, view.H / 2], dx = ask.sx - p[0], dy = ask.sy - p[1]
    turn = hypot(dx, dy) > view.H * 0.035 ? clamp(wrapPi(atan2(dx, -dy) - j.yaw) * 1.9, -1.15, 1.15) : 0
    climb = level
  } else {
    turn = dead(ask.x) * 0.95
    climb = dead(ask.y) * 0.9
  }
  if (climb > 0) climb *= clamp((CEILING - j.at[1]) / 250, 0, 1)
  else if (j.at[1] > CEILING) climb = min(climb, -0.05)

  // it looks ahead and pulls up by itself
  const f = [sin(j.yaw), -cos(j.yaw)]
  let need = -9
  for (const s of [0.3, 0.6, 1, 1.5, 2.1, 2.8, 3.6]) {
    const d = j.speed * s, g = ground(j.at[0] + f[0] * d, j.at[2] + f[1] * d)
    need = max(need, atan2(max(g, 0) + (g > 0 ? 20 : 4.5) - j.at[1], d) + (g > 0 ? 0.03 : 0))
  }
  j.pull = need > climb && need > -0.35
  if (need > climb) climb = min(need, 1.25)

  const was = [j.yawRate, j.pitch]
  j.yawRate += (turn - j.yawRate) * ease(3.4, dt)
  j.yaw = wrapPi(j.yaw + j.yawRate * dt)
  j.pitch += (climb - j.pitch) * ease(j.pull ? 6.5 : 2.6, dt)
  j.pitchRate += ((j.pitch - was[1]) / dt - j.pitchRate) * ease(8, dt)
  const bank = clamp(j.yawRate * 1.25, -1.2, 1.2)
  j.roll += (bank - j.roll) * ease(4.5, dt)
  j.slip += ((bank - j.roll) * 1.6 - j.slip) * ease(5, dt)
  j.spin = max(0, j.spin - dt / 0.95)

  j.boost += ((ask.burn ? 1 : 0) - j.boost) * ease(ask.burn ? 5 : 2.6, dt)
  const lever = ask.burn ? 1 : clamp(0.55 + j.pitch * 0.35, 0.35, 0.8)
  j.power += (lever - j.power) * ease(2.2, dt)
  j.speed += (mix(CRUISE_SPEED, BURNER_SPEED, j.boost) - sin(j.pitch) * 42 - j.speed) * ease(0.9, dt)

  const y0 = j.at[1], cp = cos(j.pitch)
  j.at[0] += f[0] * cp * j.speed * dt; j.at[2] += f[1] * cp * j.speed * dt; j.at[1] += sin(j.pitch) * j.speed * dt
  const g = ground(j.at[0], j.at[2]), floor_ = max(g, 0) + (g > 0 ? 8 : 4)
  if (j.at[1] < floor_) j.at[1] = max(j.at[1] + (floor_ - j.at[1]) * ease(14, dt), max(g, 0) + 3)
  j.climb += ((j.at[1] - y0) / dt - j.climb) * ease(6, dt)
  j.over = j.at[1] - max(g, 0); j.wet = g <= 0
  const lift = 1 + (j.speed * j.pitchRate) / 9.8 / 2, side = (j.speed * j.yawRate) / 9.8 / 2
  j.g += (clamp(Math.sign(lift) * hypot(lift, side), -3, 9.5) - j.g) * ease(6, dt)
  const s = j.spin, turned = s > 0 ? (1 - smooth(0, 1, s)) * TAU * j.spinWay : 0
  j.fr = frameOf(j.yaw, j.pitch, j.roll + turned)
}
function rollOver() {
  if (jet.spin > 0) return
  jet.spin = 1
  jet.spinWay = abs(jet.yawRate) > 0.05 ? Math.sign(jet.yawRate) : ask.x < 0 ? -1 : 1
  sound.whoosh()
}

/** the camera of one view: its place measured from the jet, its frame, its lens */
function pose(m) {
  if (m === TOP) return { off: [0, 560, 0], fr: [[1, 0, 0], [0, 0, -1], [0, -1, 0]], tan: 0.5, lift: 0, scale: 3.3 }
  if (m === COCKPIT) return { off: place([jet.fr[0], jet.fr[1], jet.fr[2].map((v) => -v)], EYE), fr: jet.fr, tan: 0.56, lift: eyeLift(), scale: 1 }
  // low over the water it looks down more, to keep the wake in the picture
  const fr = frameOf(camYaw, camPitch * 0.8 - 0.09 - low * 0.13, camRoll), b = wide
  return { off: along(along([0, 0, 0], frameOf(camYaw, camPitch * 0.85, 0)[2], -33 - b * 7), [0, 1, 0], 8.4 + low * 4), fr, tan: 0.53 + b * 0.09, lift: 0, scale: 1 }
}
function look(dt) {
  camYaw = wrapPi(camYaw + wrapPi(jet.yaw - camYaw) * ease(3.6, dt))
  camPitch += (jet.pitch - camPitch) * ease(4.2, dt)
  camRoll += (jet.roll * 0.42 - camRoll) * ease(3.5, dt)
  wide += (jet.boost - wide) * ease(2.4, dt)
  low += ((jet.wet ? clamp(1.6 - jet.over / 22, 0, 1) : 0) - low) * ease(1.8, dt)
  shake = max(0, shake - dt * 1.4)
  blend = min(1, blend + dt / 1.05)
  const p = pose(mode), t = from ? smooth(0, 1, blend) : 1
  let off = p.off, fr = p.fr
  cam.tan = p.tan; cam.lift = p.lift; jet.scale = p.scale; cam.see = mode === COCKPIT ? 0 : 1
  if (t < 1) {
    off = off.map((v, i) => mix(from.off[i], v, t)); fr = frameOfQuat(slerp(from.q, quatOf(fr), t))
    cam.tan = mix(from.tan, p.tan, t); cam.lift = mix(from.lift, p.lift, t); jet.scale = mix(from.scale, p.scale, t)
  }
  const s = calm ? 0 : shake * shake * 0.03 + jet.boost * 0.0016
  if (s > 0) { const a = jet.clock * 37, b = sin(a) * s, c = sin(a * 1.31 + 1) * s; fr = [fr[0], norm(along(fr[1], fr[2], -c)), norm(along(along(fr[2], fr[0], b), fr[1], c))]; fr[0] = norm(cross(fr[2], fr[1])); fr[1] = cross(fr[0], fr[2]) }
  cam.fr = fr; cam.at = along(jet.at, off, 1)
  if (mode !== COCKPIT || t < 1) cam.at[1] = max(cam.at[1], surface(cam.at[0], cam.at[2]) + 3)
}
function nextView(m = (mode + 1) % 3) {
  from = { off: [0, 1, 2].map((i) => cam.at[i] - jet.at[i]), q: quatOf(cam.fr), tan: cam.tan, lift: cam.lift, scale: jet.scale }
  mode = m; blend = 0
  sound.click()
}
/** how much of the cockpit is in place, 0 to 1 */
const inCockpit = () => mode === COCKPIT ? smooth(0.45, 1, blend) : from?.lift > 0.02 ? 1 - smooth(0, 0.45, blend) : 0

const VAPOUR = 0, FIRE = 1, SMOKE = 2, SPRAY = 3, EMBER = 4, FOAM = 5, LIGHT = 6
const puffs = [], missiles = [], rails = [0, 0, 0, 0] // seconds until each rail is loaded again
const hits = Array.from({ length: 8 }, () => ({ at: [0, -9999, 0], age: 99, wet: false, big: 1 }))
const trails = [{ s: -1, p: [] }, { s: 1, p: [] }]
const REARM = 5
let flash = 0, hitAt = 0, trailT = 0, wakeT = 0, fired = 0, struck = 0

function puff(kind, at, v, life, a, b, fall = 0, drag = 0) {
  if (puffs.length >= PUFFS) puffs.shift()
  puffs.push({ kind, x: at[0], y: at[1], z: at[2], vx: v[0], vy: v[1], vz: v[2], t: 0, life, a, b, fall, drag, n: rnd() })
}
const local = (v) => along(jet.at, place([jet.fr[0], jet.fr[1], jet.fr[2].map((x) => -x)], v), jet.scale)

/** where the nose points, or the ground ahead when that is nowhere near */
function aim(side) {
  // from higher up the ground ahead is farther out, so that the strike stays in the picture
  const f = jet.fr[2], reach = mode === TOP ? 330 + jet.speed * 2.2 : 750 + jet.over * 2.5
  if (mode !== TOP && f[1] < -0.07) for (let t = 40; t < 4200; t += 12) { const p = along(jet.at, f, t); if (p[1] < surface(p[0], p[2])) return p }
  // a little to its own side, so that the jet does not hide it
  const way = jet.yaw + side * (mode === CHASE ? 0.2 : 0.05), x = jet.at[0] + sin(way) * reach, z = jet.at[2] - cos(way) * reach
  return [x, surface(x, z), z]
}
function fire() {
  const i = [0, 1, 2, 3].find((k) => rails[k] <= 0)
  if (i === undefined) return void sound.click()
  rails[i] = REARM
  const v = along(jet.fr[2].map((x) => x * jet.speed), jet.fr[1], -14)
  missiles.push({ at: local(RAILS[i]), v, fr: jet.fr.map((x) => [...x]), to: aim(Math.sign(RAILS[i][0])), t: 0, smoke: 0, scale: jet.scale })
  fired++
  sound.missile()
}
const armed = () => rails.filter((r) => r <= 0).length

function strike(at, wet) {
  const h = hits[hitAt++ % hits.length], far = hypot(...rel(at)), B = clamp(far / 850, 0.8, 2.5) // a far blast is a bigger one, or it would be a speck
  h.at = [at[0], wet ? 0 : at[1], at[2]]; h.age = 0; h.wet = wet; h.big = B
  struck++
  const p = h.at, v = (x, y, z) => [x * B, y * B, z * B], near = (r, y) => along(p, v(spread(r), y, spread(r)), 1)
  if (!calm) { shake = min(1, shake + clamp(700 / (far + 200), 0, 1)); flash = max(flash, clamp(260 / (far + 100), 0, 0.55)) }
  sound.boom(far, wet)
  puff(LIGHT, near(0, 16), [0, 0, 0], 0.11, 130 * B, 170 * B)
  if (wet) {
    for (let i = 0; i < 46; i++) { const k = i / 46; puff(SPRAY, near(9, 0), v(spread(13), 40 + k * 95, spread(13)), 1.7 + k * 1.6, 13 * B, (24 + k * 14) * B, 48 * B) }
    for (let i = 0; i < 30; i++) { const a = rnd() * TAU, s = 45 + rnd() * 40; puff(SPRAY, p, v(cos(a) * s, 20 + rnd() * 34, sin(a) * s), 1.5 + rnd(), 7 * B, 15 * B, 46 * B) }
    for (let i = 0; i < 10; i++) puff(VAPOUR, near(22, 6), v(spread(4), 5 + rnd() * 6, spread(4)), 4 + rnd() * 2, 22 * B, 58 * B)
  } else {
    for (let i = 0; i < 34; i++) { const a = rnd() * TAU, s = rnd() * 62; puff(FIRE, near(0, 5 + rnd() * 9), v(cos(a) * s, 16 + rnd() * 52, sin(a) * s), 0.7 + rnd() * 0.95, 26 * B, 52 * B, -8, 2.4) }
    for (let i = 0; i < 42; i++) { const k = i / 42; puff(SMOKE, near(17, 6 + k * 24), v(spread(8) + 6 * k, 10 + k * 34, spread(8)), 4.5 + rnd() * 4.5, 15 * B, (32 + k * 22) * B, 0, 0.35) }
    for (let i = 0; i < 34; i++) { const a = rnd() * TAU, s = 34 + rnd() * 85; puff(EMBER, near(0, 7), v(cos(a) * s, 45 + rnd() * 80, sin(a) * s), 1.2 + rnd() * 1.3, 4.5 * B, 2 * B, 72 * B) }
  }
}

function effects(dt) {
  flash = max(0, flash - dt * 3.2)
  for (const h of hits) h.age += dt
  for (let i = 0; i < 4; i++) rails[i] = max(0, rails[i] - dt)

  for (let i = missiles.length - 1; i >= 0; i--) {
    const m = missiles[i]
    m.t += dt
    let sp = hypot(...m.v)
    if (m.t < 0.28) m.v[1] -= 26 * dt // clear of the rail before it lights
    else {
      sp = min(sp + 620 * dt, 780)
      const d = norm([m.to[0] - m.at[0], m.to[1] - m.at[1], m.to[2] - m.at[2]]), n = norm(m.v), k = min(1, (1.3 + m.t * 2.6) * dt)
      m.v = norm(n.map((x, q) => x + (d[q] - x) * k)).map((x) => x * sp)
      for (m.smoke += dt; m.smoke > 0.022; m.smoke -= 0.022) puff(VAPOUR, along(m.at, m.v, -rnd() * 0.02), [spread(1.5), spread(1.5), spread(1.5)], 2.6 + rnd(), 1.5 * m.scale ** 0.5, 6.5 * m.scale ** 0.6)
    }
    const f = norm(m.v), r = norm(cross(f, [0, 1, 0]))
    m.fr = [r, cross(r, f), f]
    m.at = along(m.at, m.v, dt)
    const g = ground(m.at[0], m.at[2])
    if (m.at[1] <= max(g, 0) || m.t > 12) { missiles.splice(i, 1); strike([m.at[0], max(g, 0), m.at[2]], g <= 0) }
  }

  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i]
    p.t += dt
    if (p.t >= p.life) { puffs.splice(i, 1); continue }
    if (p.drag) { const k = exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k }
    p.vy -= p.fall * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
    if (p.fall > 0 && p.y < 0) p.y = 0
  }

  for (trailT += dt; trailT > 0.028; trailT -= 0.028) for (const t of trails) {
    t.p.unshift([...local([TIP[0] * t.s, TIP[1], TIP[2]]), clamp(0.85 + abs(jet.g - 1) * 0.16 + jet.boost * 0.3, 0, 1)])
    if (t.p.length > TRAIL - 2) t.p.pop()
  }
  // skimming the water
  if (jet.wet && jet.over < 30) for (wakeT += dt; wakeT > 0.02; wakeT -= 0.02) {
    const k = 1 - jet.over / 30, f = [sin(jet.yaw), 0, -cos(jet.yaw)], r = [-f[2], 0, f[0]], s = jet.scale
    for (const w of [-1, 1]) {
      const at = along(along([jet.at[0], 0.4, jet.at[2]], f, (rnd() * 12 - 9) * s), r, w * (2.6 + spread(1)) * s)
      for (let q = 0; q < 3; q++) puff(FOAM, along(at, f, spread(3)), r.map((v) => v * w * (4 + 9 * rnd())), 1.7 + rnd() * 1.4, 0.7 * s, 1.8 * s)
      for (let q = 0; q < 4; q++) if (rnd() < k * 1.4) { const u = 30 + rnd() * 75; puff(SPRAY, at, [r[0] * w * 10 + f[0] * u + spread(4), (9 + rnd() * 17) * k, r[2] * w * 10 + f[2] * u + spread(4)], 0.5 + rnd() * 0.7, 0.35 * s, 1.5 * s, 24) }
    }
  }
}

function trailLine(t) {
  const d = new Float32Array((t.p.length + 1) * 4), put = (i, p, a) => d.set([p[0] - cam.at[0], p[1] - cam.at[1], p[2] - cam.at[2], a], i * 4)
  if (!t.p.length) return d.subarray(0, 0)
  put(0, local([TIP[0] * t.s, TIP[1], TIP[2]]), t.p[0][3])
  t.p.forEach((p, i) => put(i + 1, p, min(1, p[3] * 1.5 * (1 - i / TRAIL))))
  return d
}
const puffBuf = new Float32Array((PUFFS + 16) * 7)
function puffData() {
  let k = 0
  const put = (x, y, z, s, age, kind, n) => { puffBuf[k++] = x - cam.at[0]; puffBuf[k++] = y - cam.at[1]; puffBuf[k++] = z - cam.at[2]; puffBuf[k++] = s; puffBuf[k++] = age; puffBuf[k++] = kind; puffBuf[k++] = n }
  for (const p of puffs) { const a = p.t / p.life; put(p.x, p.y, p.z, mix(p.a, p.b, sqrt(a)), a, p.kind, p.n) }
  for (const m of missiles.slice(-8)) if (m.t > 0.28) { const b = along(m.at, m.fr[2], -2.4 * m.scale); put(...b, 1.5 * m.scale, 0.3, FIRE, 0.4); put(...along(b, m.fr[2], 0.5), 0.8 * m.scale, 0, LIGHT, 0) }
  return puffBuf.subarray(0, k)
}

const FONT = (() => {
  const g = {}, put = (keys, rows) => { const r = rows.trim().split(/\s+/); [...keys].forEach((k, i) => { g[k] = r.slice(i * 5, i * 5 + 5) }) }
  put('0123456789', `### #.# #.# #.# ### .#. ##. .#. .#. ### ### ..# ### #.. ### ### ..# .## ..# ### #.# #.# ### ..# ..# ### #.. ### ..# ### ### #.. ### #.# ### ### ..# ..# .#. .#. ### #.# ### #.# ### ### #.# ### ..# ###`)
  put('ABCDEFGHIJKLMNOPQRSTUVWXYZ', `.#. #.# ### #.# #.# ##. #.# ##. #.# ##. .## #.. #.. #.. .## ##. #.# #.# #.# ##. ### #.. ##. #.. ### ### #.. ##. #.. #.. .## #.. #.# #.# .## #.# #.# ### #.# #.# ### .#. .#. .#. ### ..# ..# ..# #.# .#. #.# #.# ##. #.# #.# #.. #.. #.. #.. ### #...# ##.## #.#.# #...# #...# #..# ##.# #.## #..# #..# .#. #.# #.# #.# .#. ##. #.# ##. #.. #.. .#. #.# #.# ### .## ##. #.# ##. #.# #.# .## #.. .#. ..# ##. ### .#. .#. .#. .#. #.# #.# #.# #.# ### #.# #.# #.# #.# .#. #...# #...# #.#.# #.#.# .#.#. #.# #.# .#. #.# #.# #.# #.# .#. .#. .#. ### ..# .#. #.. ###`)
  put('.-+:/% ', `. . . . # ... ... ### ... ... ... .#. ### .#. ... . # . # . ..# ..# .#. #.. #.. #.# ..# .#. #.. #.# .. .. .. .. ..`)
  g.G = ['###', '#..', '#.#', '#.#', '###']
  return g
})()
const width = (s) => [...s].reduce((w, c) => w + (FONT[c]?.[0].length ?? 2) + 1, -1)
let c2 // the sheet being drawn on
const box = (x, y, w, h, c) => { c2.fillStyle = c; c2.fillRect(x, y, w, h) }
const dot1 = (x, y, c) => box(x, y, 1, 1, c)
function text(s, x, y, c, side = 0) { // side: 0 from x, 1 centred, 2 up to x
  s = String(s).toUpperCase()
  if (side) x -= side === 1 ? width(s) >> 1 : width(s) - 1
  c2.fillStyle = c
  for (const ch of s) { const g = FONT[ch] ?? FONT[' ']; g.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === '#') c2.fillRect(x + i, y + j, 1, 1) }); x += g[0].length + 1 }
}
function line(x0, y0, x1, y1, c, dash = 0) {
  x0 = round(x0); y0 = round(y0); x1 = round(x1); y1 = round(y1)
  const n = max(abs(x1 - x0), abs(y1 - y0))
  if (n > 2000) return
  c2.fillStyle = c
  for (let i = 0; i <= n; i++) if (!dash || i % (dash * 2) < dash) c2.fillRect(round(x0 + ((x1 - x0) * i) / (n || 1)), round(y0 + ((y1 - y0) * i) / (n || 1)), 1, 1)
}
function disc(x, y, r, c) { c2.fillStyle = c; for (let j = -r; j <= r; j++) { const w = floor(sqrt((r + 0.35) ** 2 - j * j)); c2.fillRect(x - w, y + j, w * 2 + 1, 1) } }
const spoke = (x, y, a, r0, r1, c) => line(x + sin(a) * r0, y - cos(a) * r0, x + sin(a) * r1, y - cos(a) * r1, c)

const INK = { body: '#2b2838', body2: '#322f41', lip: '#5d576f', lip2: '#8c7f92', deep: '#14121d', face: '#1a1824', tick: '#e8dcc4', dim: '#8a8098', needle: '#ff9a4d', white: '#fff4df', red: '#e0483f', amber: '#ffb347', green: '#9ff0a8' }
// Where everything sits: x from the middle, y from the top, radius. Three panels, so that no dial is ever cut off.
const LAYOUTS = {
  full: { rows: 142, ASI: [-116, 54, 21], ADI: [-65, 58, 25], ALT: [66, 56, 23], VSI: [116, 54, 21], TSI: [-65, 108, 18], HSI: [66, 106, 21], RPM: [[-137, 104, 13], [-107, 104, 13]], CLK: [116, 106, 17], GEE: [161, 50, 16], LEVER: [-178, 34, 88], board: 104 },
  short: { rows: 104, ASI: [-113, 46, 17], ADI: [-65, 61, 25], ALT: [66, 60, 23], VSI: [113, 46, 17], TSI: [-113, 84, 16], HSI: [113, 84, 16], RPM: [[-149, 46, 13], [-149, 82, 13]], CLK: [151, 84, 16], GEE: [151, 46, 16], LEVER: [-180, 33, 51], board: 0 },
  narrow: { rows: 186, ASI: [-91, 157, 20], ADI: [-65, 58, 25], ALT: [66, 56, 23], VSI: [-43, 157, 20], TSI: [-58, 108, 18], HSI: [60, 107, 20], RPM: [[-98, 104, 13], [101, 104, 13]], CLK: [44, 157, 17], GEE: [2, 157, 16], LEVER: [96, 133, 37], board: 104 },
}
const RADAR = [-32, 36, 64, 56]
let kind = '', ASI, ADI, ALT, VSI, TSI, HSI, RPM, CLK, GEE, LEVER, board
const layoutFor = () => view.uw < 392 && view.uh > 400 ? 'narrow' : view.uh * 0.46 < 140 ? 'short' : 'full'
const span = 2.35 // the dials run from -135 to +135 degrees
const dial = (v) => -span + clamp(v, 0, 1) * span * 2
const LAMPS = [['PULL UP', () => jet.pull, INK.red], ['LOW ALT', () => jet.over < 90, INK.amber], ['BURNER', () => jet.boost > 0.3, INK.green], ['ROLL', () => jet.spin > 0, INK.green], ['REARM', () => armed() < 4, INK.amber], ['MISSILE', () => missiles.length > 0, INK.red]]
let plate = null, scope = null, sweep = 0

function bezel(x, y, r) { disc(x, y, r + 3, INK.deep); disc(x, y, r + 2, INK.lip); disc(x + 1, y + 1, r + 1, '#3b374b'); disc(x, y, r, INK.face) }
/** everything on the panel that never moves, drawn once */
function makePlate(w) {
  kind = layoutFor();
  let PANEL_H
  ;({ rows: PANEL_H, ASI, ADI, ALT, VSI, TSI, HSI, RPM, CLK, GEE, LEVER, board } = LAYOUTS[kind])
  const full = kind === 'full', short = kind === 'short'
  plate = Object.assign(document.createElement('canvas'), { width: w, height: PANEL_H })
  c2 = plate.getContext('2d')
  const m = w >> 1, at = (x) => m + x
  for (let x = 0; x < w; x++) { // the glare shield bows down at the sides
    const d = abs(x - m), t = floor((d / 215) ** 2.4 * 11)
    if (t > PANEL_H) continue
    box(x, t, 1, PANEL_H - t, INK.body)
    box(x, t, 1, 11, INK.deep); dot1(x, t, d < 90 ? INK.lip2 : INK.lip)
    if ((x + t) % 4 === 0) dot1(x, t + 3, '#24202f')
    box(x, t + 11, 1, 1, '#0c0a13'); box(x, t + 12, 1, 1, INK.lip)
  }
  for (let y = 26; y < PANEL_H; y++) for (let x = 0; x < w; x++) { const h = (x * 7 + y * 13 + ((x * y) % 11)) % 29; if (h === 0) dot1(x, y, INK.body2); else if (h === 9) dot1(x, y, '#262333') }
  if (full) for (const x of [-196, -152, -90, -40, 40, 90, 140, 186]) { box(at(x), 28, 1, PANEL_H, '#211e2c'); box(at(x) + 1, 28, 1, PANEL_H, '#393547') }
  if (full) for (const x of [-192, -156, -86, -44, 44, 86, 136, 182]) for (const y of [31, 137]) { dot1(at(x), y, INK.lip2); dot1(at(x) + 1, y + 1, INK.deep) }

  LAMPS.forEach(([t], i) => { const x = at(-101) + i * 34; box(x, 14, 32, 10, INK.deep); box(x + 1, 15, 30, 8, '#241f2c') })

  const [ax, ay, ar] = [at(ASI[0]), ASI[1], ASI[2]]
  bezel(ax, ay, ar)
  for (let i = 0; i <= 20; i++) spoke(ax, ay, dial(i / 20), i % 4 ? ar - 2 : ar - 5, ar - 1, i > 16 ? INK.red : INK.tick)
  if (!short) for (const [v, t] of [[0.3, '3'], [0.5, '5'], [0.7, '7']]) text(t, ax + round(sin(dial(v)) * (ar - 9)), ay - round(cos(dial(v)) * (ar - 9)) - 2, INK.dim, 1)
  text('KT', ax, short ? ay - 10 : ay + 14, INK.dim, 1)

  bezel(at(ADI[0]), ADI[1], ADI[2])
  const [lx, ly, lr] = [at(ALT[0]), ALT[1], ALT[2]]
  bezel(lx, ly, lr)
  for (let i = 0; i < 50; i++) if (i % 5 === 0 || i % 5 === 2) spoke(lx, ly, (i / 50) * TAU, i % 5 ? lr - 1 : lr - 4, lr - 1, i % 5 ? INK.dim : INK.tick)
  for (let i = 0; i < 10; i += 1) if (i % 5 !== 0 && i !== 3 && i !== 7) text(i, lx + round(sin(i * 0.628) * (lr - 8)), ly - round(cos(i * 0.628) * (lr - 8)) - 2, INK.dim, 1)
  text('0', lx, ly - lr + 6, INK.dim, 1)

  const [vx, vy, vr] = [at(VSI[0]), VSI[1], VSI[2]]
  bezel(vx, vy, vr)
  for (let i = -6; i <= 6; i++) spoke(vx, vy, -PI / 2 + (i / 6) * 2.6, i % 2 ? vr - 2 : vr - 5, vr - 1, INK.tick)
  text('UP', vx + 1, vy - 12, INK.dim, 1); text('DN', vx + 1, vy + 8, INK.dim, 1)

  const [tx, ty, tr] = [at(TSI[0]), TSI[1], TSI[2]]
  bezel(tx, ty, tr)
  for (const a of [-1, -0.5, 0, 0.5, 1]) spoke(tx, ty + 2, a * 0.95, tr - 5, tr - 2, INK.tick)
  text('L', tx - 13, ty + 1, INK.dim, 1); text('R', tx + 13, ty + 1, INK.dim, 1)
  box(tx - 10, ty + 7, 21, 6, '#4b4a4a'); box(tx - 9, ty + 8, 19, 4, '#6f6a58')

  bezel(at(HSI[0]), HSI[1], HSI[2])
  RPM.forEach(([x, y, r], i) => {
    x = at(x); bezel(x, y, r)
    for (let k = 0; k <= 10; k++) spoke(x, y, dial(k / 10), k % 5 ? r - 1 : r - 3, r - 1, k > 8 ? INK.red : INK.tick)
    text(short ? (i ? 'R' : 'L') : i ? 'ENG R' : 'ENG L', x, short ? y - 9 : y + r + 6, INK.dim, 1)
  })
  const [cx, cy, cr] = [at(CLK[0]), CLK[1], CLK[2]]
  bezel(cx, cy, cr)
  for (let i = 0; i < 12; i++) spoke(cx, cy, (i / 12) * TAU, i % 3 ? cr - 2 : cr - 4, cr - 1, i % 3 ? INK.dim : INK.tick)
  const [gx, gy, gr] = [at(GEE[0]), GEE[1], GEE[2]]
  bezel(gx, gy, gr)
  for (let i = 0; i <= 12; i++) spoke(gx, gy, dial(i / 12), i % 3 ? gr - 1 : gr - 3, gr - 1, i > 10 || i < 1 ? INK.red : INK.tick)
  text('G', gx, gy + 8, INK.dim, 1)

  const [rx, ry, rw, rh] = [at(RADAR[0]), ...RADAR.slice(1)]
  box(rx - 5, ry - 6, rw + 10, rh + 12, INK.deep); box(rx - 4, ry - 5, rw + 8, rh + 10, '#474257'); box(rx - 3, ry - 4, rw + 6, rh + 8, '#2f2b3c'); box(rx, ry, rw, rh, '#0f0a0c')
  for (let i = 0; i < 6; i++) { box(rx + 3 + i * 10, ry + rh + 1, 7, 2, '#6b6478'); box(rx + 3 + i * 10, ry - 3, 7, 2, '#6b6478') }
  // weapons board
  if (board) { box(at(-32), board, 64, 32, INK.deep); box(at(-31), board + 1, 62, 30, '#201d2a'); text('MISSILES', m, board + 3, INK.dim, 1) }
  // throttle slot
  const [sx, sy, sh] = [at(LEVER[0]), LEVER[1], LEVER[2]]
  box(sx - 13, sy - 5, 27, sh + 16, INK.deep); box(sx - 12, sy - 4, 25, sh + 14, '#383446'); box(sx - 2, sy, 5, sh, '#0e0c15')
  for (let i = 0; i <= 8; i++) box(sx + 6, sy + 2 + round((i * (sh - 8)) / 8), i % 4 ? 2 : 4, 1, i ? INK.tick : INK.red)
  text('THR', sx, sy + sh + 3, INK.dim, 1)
  // a row of switches under the G meter
  if (full) for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { const x = at(146) + i * 10, y = 84 + j * 24; box(x, y, 7, 13, INK.deep); box(x + 1, y + 1, 5, 11, '#454055'); box(x + 2, y + ((i + j) % 3 ? 2 : 6), 3, 5, '#b9aec0'); dot1(x + 3, y + 14, (i + j) % 3 ? INK.green : '#5c3036') }

  // side consoles, for wide windows: breakers on the left, a map case on the right
  if (full) for (const s of [-1, 1]) if (m > 262) {
    const x = s < 0 ? m - 270 : m + 202, y = 40
    box(x, y, 66, 90, INK.deep); box(x + 1, y + 1, 64, 88, '#2f2b3b'); box(x + 1, y + 1, 64, 1, INK.lip)
    if (s < 0) for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) { const a = x + 6 + i * 10, b = y + 8 + j * 13, out_ = (i * 5 + j * 3) % 11 === 0; disc(a + 2, b + 2, 3, INK.deep); disc(a + 2, b + (out_ ? 0 : 2), 2, '#6d6679'); dot1(a + 1, b + (out_ ? -1 : 1), '#cfc3cf'); box(a, b + 7, 5, 1, '#5d576f') }
    else {
      box(x + 6, y + 8, 54, 72, '#8d7a62'); box(x + 8, y + 6, 50, 72, '#e0cfa6')
      for (let j = 0; j < 66; j++) for (let i = 0; i < 46; i++) { const g = ground(jet.at[0] + (i - 23) * 170, jet.at[2] + (j - 33) * 170); if (g <= 0) dot1(x + 10 + i, y + 9 + j, g < -30 ? '#5f8fa6' : '#86b4b8'); else if (g > 260) dot1(x + 10 + i, y + 9 + j, '#a58f7c'); else if ((i + j) % 2 && g > 90) dot1(x + 10 + i, y + 9 + j, '#c9b487') }
      box(x + 22, y + 3, 22, 5, '#6d6679'); box(x + 22, y + 3, 22, 1, INK.lip2)
    }
  }

  scope = Object.assign(document.createElement('canvas'), { width: rw, height: rh })
  scope.getContext('2d').fillRect(0, 0, rw, rh)
}

const adi = new ImageData(53, 53)
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const SKY1 = rgb('#7d9bd0'), SKY2 = rgb('#5b76b4'), SOIL1 = rgb('#a5623a'), SOIL2 = rgb('#7c4432'), PALE = rgb('#fff4df')
function drawAdi(x, y, r) {
  const [R, U, F] = jet.fr, k = 34, d = adi.data // k pixels to a radian of pitch
  d.fill(0)
  for (let j = -r; j <= r; j++) { const w = floor(sqrt((r + 0.35) ** 2 - j * j)); for (let i = -w; i <= w; i++) {
    const e = asin(clamp(F[1], -1, 1)) * k + i * R[1] + -j * U[1], s = abs(e) < 0.6 ? PALE : e > 0 ? (e > 13 + ((i + j) & 1) ? SKY2 : SKY1) : e < -13 - ((i + j) & 1) ? SOIL2 : SOIL1
    const o = ((j + 26) * 53 + i + 26) * 4
    d[o] = s[0]; d[o + 1] = s[1]; d[o + 2] = s[2]; d[o + 3] = 255
    const deg = e / k * 57.3, across = i * U[1] + j * R[1]
    if (abs(abs(deg) - 20) < 1 && abs(across) < 6 || abs(abs(deg) - 10) < 1 && abs(across) < 3) { d[o] = PALE[0]; d[o + 1] = PALE[1]; d[o + 2] = PALE[2] }
  } }
  const s = drawAdi.sheet ??= Object.assign(document.createElement('canvas'), { width: 53, height: 53 })
  s.getContext('2d').putImageData(adi, 0, 0)
  c2.drawImage(s, x - 26, y - 26)
  box(x - 13, y, 8, 1, INK.deep); box(x + 6, y, 8, 1, INK.deep); box(x - 13, y - 1, 8, 1, INK.amber); box(x + 6, y - 1, 8, 1, INK.amber); box(x - 1, y - 1, 3, 2, INK.amber)
  for (const a of [-1.05, -0.52, 0, 0.52, 1.05]) spoke(x, y, a, r - 3, r, INK.white)
}

const MILE = 66 // metres to a pixel of the scope: its 56 rows are two nautical miles
const AMBER = ['#0f0a0c', '#4a2410', '#8f4a16', '#d98324', '#ffd27a']
/** the radar looks down at the land ahead: slopes that face it shine, water stays black */
function scan(dt) {
  const s = scope.getContext('2d'), W = scope.width, H = scope.height, step = 0.022, fan = 0.95
  for (let left = min(dt, 0.1) * 1.5; left > 0; left -= step) {
    sweep += step
    const phase = mod(sweep, fan * 4), a = phase < fan * 2 ? phase - fan : fan * 3 - phase, h = jet.yaw + a, dx = sin(h), dz = -cos(h)
    let was = surface(jet.at[0] + dx * 60, jet.at[2] + dz * 60)
    for (let r = 3; r < H; r++) {
      const d = r * MILE, g = ground(jet.at[0] + dx * d, jet.at[2] + dz * d), up = (max(g, 0) - was) / MILE
      was = max(g, 0)
      const x = round(W / 2 + sin(a) * r), y = H - 1 - round(cos(a) * r)
      s.fillStyle = AMBER[g <= 0 ? 0 : clamp(1 + floor(up * 5 + g / 210 + rnd() * 0.9), 1, 4)]
      s.fillRect(x, y, 2, 1)
    }
    scan.a = a
  }
}
const digits = (v, n) => String(max(0, round(v))).padStart(n, '0').slice(-n)
const knots = () => jet.speed * 1.944, feet = () => jet.at[1] * 3.281, heading = () => mod(jet.yaw / TAU * 360, 360)

function drawPanel(w, top, time, dt) {
  if (!plate || plate.width !== w || kind !== layoutFor()) { const to = c2; makePlate(w); c2 = to }
  scan(dt)
  const m = w >> 1, X = (v) => m + v, Y = (v) => top + v
  c2.drawImage(plate, 0, top)
  LAMPS.forEach(([t, on, c], i) => { const x = X(-101) + i * 34, lit = on() && (c !== INK.red || time % 0.5 < 0.32); if (lit) box(x + 1, Y(15), 30, 8, c); text(t, x + 16, Y(17), lit ? INK.deep : '#6a6076', 1) })
  const hand = (g, a, len, c, tail = 3) => { spoke(X(g[0]), Y(g[1]), a, -tail, len, c) }, hub = (g) => disc(X(g[0]), Y(g[1]), 1, INK.lip2)

  hand(ASI, dial(knots() / 1000), ASI[2] - 6, INK.needle); hub(ASI); text(digits(knots(), 3), X(ASI[0]), Y(ASI[1] + 7), INK.white, 1)
  drawAdi(X(ADI[0]), Y(ADI[1]), ADI[2])
  const ft = feet()
  box(X(ALT[0] - 11), Y(ALT[1] + 5), 23, 9, INK.deep); box(X(ALT[0] - 10), Y(ALT[1] + 6), 21, 7, '#35303f'); text(digits(ft, 5), X(ALT[0]), Y(ALT[1] + 7), INK.white, 1)
  hand(ALT, (ft / 10000) * TAU, 10, INK.tick); hand(ALT, (ft / 1000) * TAU, 18, INK.needle); hub(ALT)
  hand(VSI, -PI / 2 + clamp((jet.climb * 196.85) / 30000, -1, 1) * 2.6, VSI[2] - 6, INK.needle); hub(VSI)

  spoke(X(TSI[0]), Y(TSI[1] + 2), clamp(jet.yawRate * 0.95, -1.2, 1.2), 0, 13, INK.white); box(X(TSI[0]) - 2, Y(TSI[1] + 2), 5, 2, INK.white)
  disc(X(TSI[0]) + round(clamp(jet.slip * 9, -7, 7)), Y(TSI[1] + 9) + 1, 1, '#15131c')
  const hx = X(HSI[0]), hy = Y(HSI[1]), yaw = jet.yaw
  for (let i = 0; i < 36; i += 1) spoke(hx, hy, (i / 36) * TAU - yaw, i % 3 ? HSI[2] - 2 : HSI[2] - 4, HSI[2] - 1, i % 3 ? INK.dim : INK.tick)
  ;['N', 'E', 'S', 'W'].forEach((t, i) => { const a = (i / 4) * TAU - yaw; text(t, hx + round(sin(a) * (HSI[2] - 9)), hy - round(cos(a) * (HSI[2] - 9)) - 2, i ? INK.white : INK.needle, 1) })
  box(hx, hy - 6, 1, 12, INK.amber); box(hx - 4, hy - 1, 9, 1, INK.amber); box(hx - 2, hy + 4, 5, 1, INK.amber); box(hx, hy - HSI[2], 1, 4, INK.red)

  const rev = 38 + jet.power * 50 + jet.boost * 11
  RPM.forEach((g, i) => { const v = rev + sin(time * (1.7 + i) + i * 2) * 0.5 - i * 0.6; hand(g, dial(v / 110), 9, INK.needle, 2); hub(g); text(round(v), X(g[0]), Y(g[1] + 5), INK.white, 1) })
  const now = new Date(), s = now.getSeconds(), mi = now.getMinutes() + s / 60
  hand(CLK, ((now.getHours() % 12) + mi / 60) / 12 * TAU, 8, INK.white, 0); hand(CLK, (mi / 60) * TAU, 13, INK.white, 0); hand(CLK, (s / 60) * TAU, 14, INK.needle, 2); hub(CLK)
  hand(GEE, dial((jet.g + 3) / 12), 11, INK.needle); hub(GEE)

  const rx = X(RADAR[0]), ry = Y(RADAR[1]), rw = RADAR[2], rh = RADAR[3]
  c2.save(); c2.beginPath(); c2.rect(rx, ry, rw, rh); c2.clip()
  c2.drawImage(scope, rx, ry)
  for (let r = 18; r < rh; r += 18) for (let a = -0.95; a < 0.96; a += 0.09) dot1(round(rx + rw / 2 + sin(a) * r), round(ry + rh - 1 - cos(a) * r), '#a4682c')
  spoke(rx + rw / 2, ry + rh - 1, scan.a ?? 0, 3, 53, '#ffcf70')
  for (const h of hits) if (h.age < 12) { const d = [h.at[0] - jet.at[0], h.at[2] - jet.at[2]], a = wrapPi(atan2(d[0], -d[1]) - jet.yaw), r = hypot(...d) / MILE; if (abs(a) < 0.95 && r < 53) box(round(rx + rw / 2 + sin(a) * r) - 1, round(ry + rh - 1 - cos(a) * r) - 1, 3, 3, time % 0.4 < 0.2 ? '#fff0c0' : '#ff8a3a') }
  text('2NM', rx + 2, ry + 2, '#c98232')
  c2.restore()

  if (board) rails.forEach((r, i) => { const x = X([-9, 3, -23, 17][i]), y = Y(board + 11), k = 1 - r / REARM; box(x + 2, y, 2, 15, '#3d3848'); box(x, y + 12, 6, 3, '#3d3848'); const h = round(15 * k), c = r > 0 ? '#a0602c' : INK.green; box(x + 2, y + 15 - h, 2, h, c); if (h > 2) box(x, y + 12, 6, 3, c) })

  const ly = Y(LEVER[1]) + round((1 - clamp(jet.power * 0.72 + jet.boost * 0.28, 0, 1)) * (LEVER[2] - 14)), lx = X(LEVER[0])
  box(lx - 9, ly + 1, 19, 11, INK.deep); box(lx - 8, ly, 17, 10, '#57526a'); box(lx - 8, ly, 17, 2, '#a69bb0'); box(lx - 8, ly + 5, 17, 1, '#3b374b'); box(lx - 6, ly + 3, 3, 1, jet.boost > 0.3 ? INK.red : '#7e7590')
}

const HUD = '#b4ffb0', SHADE = 'rgba(28,20,50,.8)'
const strip = () => ceil((26 * (window.devicePixelRatio || 1)) / view.ui) // rows the hint strip covers
const panelRows = () => LAYOUTS[layoutFor()].rows
/** the line of sight sits in the middle of the glass above the panel */
const eyeRow = () => (view.uh - strip() - panelRows()) * 0.5
const eyeLift = () => 1 - (2 * eyeRow() * view.ui) / view.H
const onSheet = (d) => { const p = toScreen(d); return p && [p[0] / view.ui, p[1] / view.ui] }

function glow(fn) { // every mark gets a one-pixel shadow, so it reads on a bright sky
  c2.save(); c2.translate(0, 1); fn(SHADE); c2.restore(); fn(HUD)
}
function drawHud(time) {
  const w = view.uw, cx = view.W / 2 / view.ui, cy = eyeRow(), half = min(96, (w >> 1) - 4), tall = min(cy - 6, 92)
  const L = round(cx - half), R = round(cx + half), T = round(cy - tall), B = round(cy + tall), M = round(cx)
  const f = cam.fr[2], yaw = atan2(f[0], -f[2])
  // the glass itself
  c2.fillStyle = 'rgba(34,40,76,.13)'; c2.fillRect(L, T, R - L, B - T)
  for (const x of [L, R]) for (let y = T; y < B; y += 2) dot1(x, y, 'rgba(230,240,220,.35)')
  glow((c) => {
    c2.save(); c2.beginPath(); c2.rect(L + 27, T + 15, R - L - 54, B - T - 26); c2.clip()
    for (let e = -80; e <= 80; e += 10) {
      const dir = (a) => { const p = (e * PI) / 180; return [sin(yaw + a) * cos(p), sin(p), -cos(yaw + a) * cos(p)] }
      const wide = (e ? 0.13 : 0.34) / max(cos((e * PI) / 180), 0.2), gap = 0.055 / max(cos((e * PI) / 180), 0.2)
      const p = [-wide, -gap, gap, wide].map((a) => onSheet(dir(a)))
      if (p.some((q) => !q || abs(q[1] - cy) > 400)) continue
      line(...p[0], ...p[1], c, e < 0 ? 3 : 0); line(...p[2], ...p[3], c, e < 0 ? 3 : 0)
      if (e) { const d = [(p[3][0] - p[0][0]), (p[3][1] - p[0][1])], l = hypot(...d) || 1, tick = e > 0 ? 3 : -3; line(...p[0], p[0][0] - (d[1] / l) * tick, p[0][1] + (d[0] / l) * tick, c); line(...p[3], p[3][0] - (d[1] / l) * tick, p[3][1] + (d[0] / l) * tick, c); text(abs(e), round(p[3][0] + (d[0] / l) * 6), round(p[3][1] + (d[1] / l) * 6) - 2, c, 1) }
    }
    c2.restore()
    // where it is flying to
    const v = onSheet(f)
    if (v) { const x = round(v[0]), y = round(v[1]); for (const [i, j] of [[-1, -3], [0, -3], [1, -3], [-1, 3], [0, 3], [1, 3], [-3, -1], [-3, 0], [-3, 1], [3, -1], [3, 0], [3, 1], [-2, -2], [2, -2], [-2, 2], [2, 2]]) dot1(x + i, y + j, c); box(x - 9, y, 6, 1, c); box(x + 4, y, 6, 1, c); box(x, y - 6, 1, 3, c) }
    // heading tape
    const h = heading()
    c2.save(); c2.beginPath(); c2.rect(M - 46, T, 93, 14); c2.clip()
    for (let d = floor((h - 30) / 5) * 5; d < h + 30; d += 5) { const x = round(M + (d - h) * 1.9), ten = d % 10 === 0; box(x, T + (ten ? 8 : 10), 1, ten ? 4 : 2, c); if (d % 20 === 0 && abs(x - M) < 42) text(digits(mod(d, 360) / 10, 2), x, T + 1, c, 1) }
    c2.restore()
    line(M - 3, T + 17, M, T + 14, c); line(M, T + 14, M + 3, T + 17, c)
    text(digits(h, 3), M, T + 19, c, 1)
    // speed on the left, height on the right
    const frame = (x, y, wd) => { box(x, y, wd, 1, c); box(x, y + 10, wd, 1, c); box(x, y, 1, 11, c); box(x + wd - 1, y, 1, 11, c) }
    const y = round(cy) - 5
    frame(L + 3, y, 22); text(digits(knots(), 3), L + 14, y + 3, c, 1); text('KT', L + 14, y - 8, c, 1)
    frame(R - 27, y, 25); text(digits(feet(), 5), R - 15, y + 3, c, 1); text('ALT', R - 15, y - 8, c, 1)
    text(`G ${jet.g.toFixed(1)}`, L + 3, y + 16, c); text(`M ${(jet.speed / 340).toFixed(2)}`, L + 3, y + 24, c)
    if (jet.over < 760) text(`R ${round(jet.over * 3.281)}`, R - 3, y + 16, c, 2)
    text(`MSL ${armed()}`, R - 3, y + 24, c, 2)
    const n = jet.pull ? 'PULL UP' : jet.over < 90 ? 'LOW ALTITUDE' : missiles.length ? `IMPACT ${max(0, round(hypot(...[0, 1, 2].map((i) => missiles[0].to[i] - missiles[0].at[i])) / 450))}` : armed() === 0 ? 'REARMING' : jet.boost > 0.5 ? 'BURNER' : ''
    if (n && (!jet.pull || time % 0.4 < 0.26)) text(n, M, B - 9, c, 1)
  })
}

/** the bow of the canopy and its rails, dark against the sky */
function drawCanopy(top) {
  const w = view.uw, m = w / 2, far = min(m - 2, 238)
  for (const s of [-1, 1]) for (let y = 0; y < top + 14; y++) {
    const k = y / (top + 14), x = far * (0.62 + 0.38 * sqrt(k)), t = 7 + round(k * 5), a = round(m + s * x)
    box(s < 0 ? a - t : a, y, t, 1, '#1b1726'); dot1(s < 0 ? a - 1 : a, y, k > 0.5 ? '#6d5a72' : '#a87a74'); dot1(s < 0 ? a - t : a + t - 1, y, '#3a3347')
    if (y % 22 === 11) dot1(s < 0 ? a - 4 : a + 3, y, '#5d5169')
  }
}

let sheet
function drawSheet(time, dt) {
  c2 = sheet
  const { uw, uh } = view, k = inCockpit()
  c2.clearRect(0, 0, uw, uh)
  if (k <= 0) return
  const rows = panelRows(), top = uh - strip() - round(rows * k)
  if (k > 0.35) { c2.save(); c2.translate(0, -round((1 - k) * uh * 0.8)); drawCanopy(uh - strip() - rows); c2.restore() }
  if (k > 0.92 && mode === COCKPIT) drawHud(time)
  // the coaming that holds the glass
  const m = uw >> 1
  if (k > 0.6) { box(m - 40, top - 4, 81, 6, '#1b1726'); box(m - 38, top - 5, 77, 1, '#6d5a72'); box(m - 10, top - 7, 21, 3, '#120f1b'); box(m - 9, top - 7, 19, 1, '#7a4a52') }
  drawPanel(uw, top, time, dt)
  box(0, uh - strip(), uw, strip(), '#14121d')
}

// All sound is made here, live. It stays off until asked for.
const sound = (() => {
  let ac, out, on = false, eng, noise
  const buffer = () => { const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b }
  const hiss = (type, f, q, to, loop = true) => { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = loop; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(to); s.start(ac.currentTime, Math.random()); return { s, fl, g } }
  const tone = (type, f, to) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.value = 0; o.connect(g).connect(to); o.start(); return { o, g } }
  function build() {
    ac = new AudioContext()
    const lim = ac.createDynamicsCompressor()
    out = ac.createGain(); out.gain.value = 0
    out.connect(lim).connect(ac.destination)
    noise = buffer()
    const low = ac.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 420; low.connect(out)
    eng = { a: tone('sawtooth', 58, low), b: tone('sawtooth', 58.7, low), whine: tone('triangle', 900, out), rush: hiss('bandpass', 520, 0.5, out), roar: hiss('lowpass', 260, 0.4, out) }
  }
  const once = (kind, f0, f1, vol, len, q = 0.6, wait = 0) => {
    if (!on || ac.state !== 'running') return
    const t = ac.currentTime + wait, h = hiss(kind, f0, q, out)
    h.fl.frequency.setValueAtTime(f0, t); h.fl.frequency.exponentialRampToValueAtTime(f1, t + len)
    h.g.gain.setValueAtTime(0.0001, t); h.g.gain.exponentialRampToValueAtTime(vol, t + min(0.05, len / 4)); h.g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    h.s.stop(t + len + 0.05)
  }
  const blip = (f0, f1, vol, len, type = 'square', wait = 0) => {
    if (!on || ac.state !== 'running') return
    const t = ac.currentTime + wait, o = tone(type, f0, out)
    o.o.frequency.setValueAtTime(f0, t); o.o.frequency.exponentialRampToValueAtTime(f1, t + len)
    o.g.gain.setValueAtTime(vol, t); o.g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.o.stop(t + len + 0.05)
  }
  return {
    get on() { return on },
    set(v) { on = v; if (v) { if (!ac) build(); void ac.resume() } if (ac) { out.gain.setTargetAtTime(v ? 0.5 : 0, ac.currentTime, 0.08); if (!v) setTimeout(() => !on && ac.suspend(), 500) } },
    hold(stopped) { if (ac && on) void (stopped ? ac.suspend() : ac.resume()) },
    tick() {
      if (!on || !ac) return
      const t = ac.currentTime, p = jet.power, b = jet.boost, inside = inCockpit(), to = (a, v) => a.setTargetAtTime(v, t, 0.08)
      to(eng.a.o.frequency, 46 + p * 34 + b * 16); to(eng.b.o.frequency, 46.8 + p * 35 + b * 16.5); to(eng.a.g.gain, 0.10 + p * 0.06); to(eng.b.g.gain, 0.10 + p * 0.06)
      to(eng.whine.o.frequency, 700 + p * 620 + b * 180); to(eng.whine.g.gain, 0.006 + inside * 0.006)
      to(eng.rush.fl.frequency, 380 + jet.speed * 2.3); to(eng.rush.g.gain, (0.05 + jet.speed / 3400) * (1 - inside * 0.45)); to(eng.roar.g.gain, 0.10 + b * 0.5); to(eng.roar.fl.frequency, 170 + b * 330)
    },
    whoosh: () => once('bandpass', 320, 1500, 0.3, 0.75, 0.8),
    missile: () => { blip(170, 60, 0.12, 0.12, 'triangle'); once('bandpass', 2400, 420, 0.42, 1.5, 0.7, 0.24) },
    boom: (far, wet) => { const v = clamp(900 / (far + 350), 0.12, 0.95), w = min(1.2, far / 1700); once('lowpass', wet ? 900 : 1500, 60, v, wet ? 1.5 : 2.4, 0.4, w); blip(95, 28, v * 0.7, 1, 'sine', w); if (wet) once('highpass', 1800, 700, v * 0.25, 1.9, 0.4, w + 0.15) },
    click: () => blip(760, 520, 0.05, 0.05),
  }
})()

let heldAt = 0, held = false, moved = 0, last = null
const HOLD = 200 // ms: shorter is a click, longer is the burner
let onStart = () => {}, tell = null

function wake() { if (!ask.live) { ask.live = true; onStart() } }
function steer(x, y) {
  const k = window.devicePixelRatio || 1, cx = innerWidth / 2, cy = mode === COCKPIT ? (eyeRow() * view.ui) / k : innerHeight / 2
  ask.sx = x * k; ask.sy = y * k
  // the full turn is reached before the edge of the window
  ask.x = clamp((x - cx) / (min(innerWidth, innerHeight * 1.7) * 0.4), -1, 1)
  ask.y = clamp((cy - y) / (min(cy, innerHeight - cy) * 0.85), -1, 1)
}
const press = () => { held = true; heldAt = performance.now() }
const release = () => { if (held && performance.now() - heldAt < HOLD) rollOver(); held = false; ask.burn = false }
/** each frame: a press that has lasted long enough is the burner */
const holdCheck = () => { if (held && performance.now() - heldAt >= HOLD) ask.burn = true }

function listen(root) {
  const onButton = (e) => e.target.closest?.('button, a')
  // plain mouse events: with pointer events a second button pressed during a hold would never arrive
  addEventListener('mousemove', (e) => {
    if (touching) return
    if (last) moved += abs(e.clientX - last[0]) + abs(e.clientY - last[1])
    last = [e.clientX, e.clientY]
    if (moved > 24) wake()
    steer(e.clientX, e.clientY)
  })
  addEventListener('mousedown', (e) => {
    if (onButton(e) || touching) return
    e.preventDefault(); window.focus()
    steer(e.clientX, e.clientY); wake()
    if (e.button === 0) press()
    else if (e.button === 2) fire()
  })
  addEventListener('mouseup', (e) => e.button === 0 && release())
  addEventListener('contextmenu', (e) => e.preventDefault())
  const letGo = () => { held = false; ask.burn = false }
  addEventListener('blur', letGo)
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    // inside HibiQ these belong to the app: it puts the game away
    if (tell && (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'KeyG')) { e.preventDefault(); return void (e.repeat || tell('exit')) }
    if (e.repeat) return void (e.code === 'Space' && e.preventDefault())
    if (e.code === 'Space') { if (e.target.closest?.('button')) e.target.blur(); e.preventDefault(); nextView() }
    else if (e.code === 'KeyF') { wake(); fire() }
    else if (e.code === 'KeyM') setSound(!sound.on)
  })
  // a focused button would also be pressed by the Space that changes the view
  addEventListener('keyup', (e) => e.code === 'Space' && e.preventDefault())

  // touch: one finger steers from where it lands, the buttons do the rest
  let touching = false, stick = null
  const nub = root.querySelector('.stick')
  root.addEventListener('touchstart', (e) => {
    touching = true; document.body.classList.add('touch')
    for (const t of e.changedTouches) if (!onButton(t) && !stick) { stick = { id: t.identifier, x: t.clientX, y: t.clientY }; wake(); ask.x = ask.y = 0; nub.style.translate = `${t.clientX}px ${t.clientY}px`; nub.classList.add('on') }
    if (!onButton(e)) e.preventDefault()
  }, { passive: false })
  root.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) if (stick?.id === t.identifier) {
      const dx = clamp((t.clientX - stick.x) / 62, -1, 1), dy = clamp((stick.y - t.clientY) / 62, -1, 1), p = toScreen(rel(jet.at)) ?? [view.W / 2, view.H / 2]
      ask.x = dx; ask.y = dy; ask.sx = p[0] + dx * view.H * 0.4; ask.sy = p[1] - dy * view.H * 0.4
      nub.firstElementChild.style.translate = `${dx * 26}px ${-dy * 26}px`
    }
    e.preventDefault()
  }, { passive: false })
  const lift = (e) => { for (const t of e.changedTouches) if (stick?.id === t.identifier) { stick = null; ask.x = ask.y = 0; const p = toScreen(rel(jet.at)); if (p) [ask.sx, ask.sy] = p; nub.classList.remove('on'); nub.firstElementChild.style.translate = '' } }
  root.addEventListener('touchend', lift); root.addEventListener('touchcancel', lift)
  // the mouse events a tap leaves behind are not a mouse; a real one takes over again later
  let back = 0
  addEventListener('touchend', () => { clearTimeout(back); back = setTimeout(() => { if (!stick) touching = false }, 900) })

  const button = (sel, down, up) => { const b = root.querySelector(sel); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); wake(); down(); b.classList.add('down') }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => { up?.(); b.classList.remove('down') }) }
  button('.t-burn', () => { ask.burn = true }, () => { ask.burn = false })
  button('.t-fire', fire); button('.t-roll', rollOver); button('.t-view', () => nextView())
  root.querySelector('.sound').addEventListener('click', (e) => { setSound(!sound.on); e.currentTarget.blur() })
}
function setSound(v) {
  sound.set(v)
  const b = document.querySelector('.sound')
  b.setAttribute('aria-pressed', String(v)); b.querySelector('span').textContent = v ? 'on' : 'off'
}

const $ = (s) => document.querySelector(s)
let running = false, raf = 0, before = 0, time = 0, coarser = 0, times = [], tried = null, settle = 0, noDrop = false

function measure() {
  const k = window.devicePixelRatio || 1, W = max(2, round(innerWidth * k)), H = max(2, round(innerHeight * k))
  const ui = clamp(floor(W / 236), 1, max(2, round(H / 340))), px = max(2, ui) + coarser
  Object.assign(view, { W, H, ui, px, uw: ceil(W / ui), uh: ceil(H / ui), gw: ceil(W / px), gh: ceil(H / px) })
  const fit = (c, w, h, s) => { c.style.width = `${(w * s) / k}px`; c.style.height = `${(h * s) / k}px` }
  fit($('#world'), view.gw, view.gh, px); fit($('#sheet'), view.uw, view.uh, ui)
  $('#sheet').width = view.uw; $('#sheet').height = view.uh
  sizeGL()
}
/**
 * The world gets coarser when frames are slow, the panel never does. A screen shows frames only at its own beat, so one
 * step may change nothing yet: it goes back only when a second one did not help either (a capped screen, say).
 */
function watch(ms) {
  if (noDrop) return
  if (settle > 0) return void settle--
  times.push(ms)
  if (times.length < 50) return
  const mid = times.sort((a, b) => a - b)[25], more = coarser < 4 && view.gh > 130
  times = []
  if (tried && mid < tried.ms * 0.88) tried = null
  if (tried && (tried.steps === 2 || !more)) { coarser -= tried.steps; tried = null; noDrop = true; return measure() }
  if ((tried || mid > 21) && more) { tried ??= { ms: mid, steps: 0 }; tried.steps++; coarser++; settle = 12; measure() }
}

function step(dt) { holdCheck(); fly(dt); effects(dt); look(dt); time += dt }
let shown = -1
function render(dt) {
  draw(time)
  drawSheet(time, dt)
  const n = rails.reduce((m, r, i) => m | (r <= 0 ? 1 << i : 0), 0)
  if (n !== shown) { shown = n; document.querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('gone', !((n >> i) & 1))); $('.pips').setAttribute('aria-label', `${armed()} of 4 missiles ready`) }
}
function frame(now) {
  raf = requestAnimationFrame(frame)
  const ms = now - before
  if (slowest && ms < 1000 / slowest - 3) return
  before = now
  if (ms <= 0) return
  if (!slowest) watch(ms)
  const dt = min(ms / 1000, 0.05)
  step(dt); render(dt); sound.tick()
}
const start = () => { if (running || !gl) return; running = true; before = performance.now(); times = []; settle = 20; sound.hold(false); raf = requestAnimationFrame(frame) }
const stop = () => { running = false; cancelAnimationFrame(raf); held = false; ask.burn = false; sound.hold(true) }
let slowest = 0 // frames a second the host allows, 0 for no limit
let parked = false // put away by the host, which also decides when to go on

/** For the app that shows the game in a frame: pause and resume, limit(30) for low power, and `on` hears 'exit' for Esc, P and G. */
window.dusk = { pause() { parked = true; stop() }, resume() { parked = false; start() }, set on(f) { tell = f }, get ready() { return !!gl }, sound: (v) => setSound(v), limit(fps) { slowest = fps; times = []; settle = 12 } }

async function boot() {
  const bar = $('.bar i'), say = $('.load b')
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('This needs WebGL2, which this browser does not offer.')
    world = await makeWorld((v) => { bar.style.transform = `scaleX(${v})`; say.textContent = v < 0.34 ? 'Raising the hills' : v < 0.67 ? 'Planting the forests' : 'Setting the sun'; $('.bar').setAttribute('aria-valuenow', String(round(v * 100))) })
    // start over a lake, with the sun ahead and to one side
    let best = -1
    for (let i = 0; i < 160; i++) { const x = rnd() * TILE, z = rnd() * TILE; let s = 0; for (let d = 200; d < 2600; d += 120) { const g = ground(x - d * 0.93, z + d * 0.36); s += g < -4 ? 1.1 : g > 150 ? 0.9 : 0.3 } if (s > best) { best = s; jet.at[0] = x; jet.at[2] = z } }
    jet.yaw = camYaw = atan2(SUN[0], -SUN[2]) + 0.24
    startGL($('#world'))
    sheet = $('#sheet').getContext('2d')
    measure()
    fly(0.016); look(0.016)
  } catch (e) {
    gl = null
    say.textContent = e.message; $('.load').classList.add('bad')
    console.error(e)
    return
  }
  const born = performance.now()
  onStart = () => setTimeout(() => document.body.classList.add('flying'), max(0, 1400 - (performance.now() - born)))
  listen(document.body)
  let wait = 0
  addEventListener('resize', () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(() => { times = []; settle = 12; measure(); if (!running) render(0) }) })
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (!parked) start() })
  $('#world').addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop() })
  $('#world').addEventListener('webglcontextrestored', () => { fbo = {}; tex = {}; startGL($('#world')); measure(); if (!parked) start() })
  // HibiQ's loading screens all stay 2.5 s at least (LOADER_MIN in src/App.tsx)
  await new Promise((r) => setTimeout(r, 2500 - performance.now()))
  document.body.classList.add('ready')
  if (location.hash === '#test') window.duskTest = { jet, ask, cam, view, puffs, missiles, hits, rails, step, render, fire, rollOver, nextView, surface, toScreen, watch, stop, start, sound, gl, PALETTE, blendIs: () => blend, modeIs: () => mode, struckIs: () => struck, coarse: () => coarser, hold: (v) => { noDrop = v }, eyeRow, LAYOUTS, layoutFor, again: () => { noDrop = false; tried = null; times = []; settle = 0; coarser = 0; measure() }, set mode(m) { mode = m; blend = 1; from = null }, set time(t) { time = t } }
  if (!parked && !document.hidden) start()
}
void boot()

})()
