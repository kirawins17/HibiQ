import * as THREE from 'three'
import { isRtl } from './textWidth'

// Spiral style: the helix every line sits on, how a line is set on it, and the shaders that wind it.
// Positions are measured as an angle along the coil; the sung line is always at the front, angle 0.

export const R = 4.2 // coil radius at the front
export const PITCH = 2.15 // height between one turn and the next
const TAPER = 0.13 // radius lost per finished turn: the past winds down into the distance
const MIN_STEP = 0.95 // radians between short lines
const GAP = 0.34 // radians of air between two lines
const TURNS = 2.7 // finished turns still in sight

const FONT_URL = '/fonts/bricolage-grotesque-latin-700-normal.woff'
const FAMILY = 'GlowSpiralFont'
const PX = 96 // texture pixels per em
/** line height in em: scripts with marks over and under the letters need more of it */
const leadOf = (words: { text: string }[]) => (words.some((w) => /[^\u0000-\u024f\u2000-\u206f]/.test(w.text)) ? 1.5 : 1.16)
const SPACE = 0.27 // word space, em

let fontP: Promise<void> | null = null
/** Loads the lyric font for canvas drawing once. Other scripts fall through to the system's fonts. */
export function loadFont() {
  fontP ??= (async () => {
    const f = new FontFace(FAMILY, `url(${FONT_URL})`, { weight: '700' })
    await f.load()
    document.fonts.add(f)
    await document.fonts.load(`700 ${PX}px "${FAMILY}"`)
  })().catch(() => {})
  return fontP
}

const FONT = `700 ${PX}px "${FAMILY}", system-ui, sans-serif`
let mctx: CanvasRenderingContext2D | null = null
/** width of a word in em */
function measureEm(text: string) {
  mctx ??= document.createElement('canvas').getContext('2d')!
  mctx.font = FONT
  return mctx.measureText(text).width / PX
}

interface SetWord { text: string; x: number; w: number; row: number } // em, x from the row's middle
export interface SetLine { lead: number; size: number; rows: number; width: number; words: SetWord[] } // size and width in world units

/** Set a line as large as it can go: rows no wider than `room`, and no more rows than fit between two turns. */
export function setLine(words: { text: string; sp?: boolean }[], room: number, measure = measureEm): SetLine {
  const em = words.map((w) => measure(w.text))
  const lead = leadOf(words)
  const rtl = isRtl(words.map((w) => w.text).join(' '))
  let size = 0.62
  for (;;) {
    const max = room / size
    const rows: SetWord[][] = [[]]
    let x = 0
    words.forEach((w, j) => {
      const gap = x && w.sp !== false ? SPACE : 0
      if (x && x + gap + em[j] > max) {
        rows.push([])
        x = 0
      } else x += gap
      rows.at(-1)!.push({ text: w.text, x, w: em[j], row: rows.length - 1 })
      x += em[j]
    })
    const wide = rows.map((r) => (r.length ? r.at(-1)!.x + r.at(-1)!.w : 0))
    const w = Math.max(...wide, 0.01)
    if ((rows.length * lead * size <= PITCH * 0.66 && w * size <= room * 1.001) || size < 0.04) {
      rows.forEach((r, k) => r.forEach((v) => (v.x = rtl ? wide[k] / 2 - v.x - v.w : v.x - wide[k] / 2)))
      return { lead, size, rows: rows.length, width: w * size, words: rows.flat() }
    }
    size *= 0.94
  }
}

/** The angle each line sits at: side by side along the coil, long lines taking more of it. */
export function wind(widths: number[]): number[] {
  let a = 0
  return widths.map((w, i) => (a += i ? Math.max(MIN_STEP, (widths[i - 1] + w) / 2 / R + GAP) : 0))
}

/** Lines worth drawing around the sung one: the finished turns still in sight, and the next line waiting. */
export function inSight(angles: number[], active: number): [number, number] {
  let from = active
  while (from > 0 && angles[active] - angles[from - 1] < TURNS * Math.PI * 2 && active - from < 16) from--
  return [from, Math.min(angles.length - 1, active + 1)]
}

/** A line as white text on transparent, one texture however many rows. */
export function lineTexture(line: SetLine, aniso: number) {
  const pad = 0.12 // em of air so mipmaps never bleed at the edge
  const wEm = line.width / line.size + pad * 2, hEm = line.rows * line.lead
  const k = Math.min(PX, 4096 / wEm)
  const c = document.createElement('canvas')
  c.width = Math.ceil(wEm * k)
  c.height = Math.ceil(hEm * k)
  const g = c.getContext('2d')!
  g.scale(k / PX, k / PX)
  g.font = FONT
  g.fillStyle = '#fff'
  g.textBaseline = 'alphabetic'
  for (const w of line.words) g.fillText(w.text, (w.x + wEm / 2) * PX, (w.row * line.lead + line.lead * 0.55 + 0.27) * PX)
  const t = new THREE.CanvasTexture(c)
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.anisotropy = aniso
  t.colorSpace = THREE.NoColorSpace
  return { tex: t, wEm, hEm }
}

/** One strip per word, cut fine enough to bend with the coil. */
export function lineGeometry(line: SetLine, starts: number[], wEm: number, hEm: number) {
  const SEG = 10
  const n = line.words.length * (SEG + 1) * 2
  const at = new Float32Array(n * 4), uv = new Float32Array(n * 2), idx: number[] = []
  let v = 0
  line.words.forEach((w, j) => {
    const x0 = w.x - 0.06, x1 = w.x + w.w + 0.06
    const top = w.row * line.lead, bot = top + line.lead
    for (let s = 0; s <= SEG; s++) for (const e of [top, bot]) {
      const x = x0 + ((x1 - x0) * s) / SEG
      at.set([x * line.size, (hEm / 2 - e) * line.size, ((x0 + x1) / 2) * line.size, starts[j] / 1000], v * 4)
      uv.set([(x + wEm / 2) / wEm, 1 - e / hEm], v * 2)
      if (s < SEG && e === top) idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3)
      v++
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)) // three wants one; the shader places everything
  g.setAttribute('at', new THREE.BufferAttribute(at, 4))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

/** The wire the words hang on: a thin flat strand along the whole visible coil. */
export function wireGeometry() {
  const N = 520, from = -TURNS * Math.PI * 2, to = Math.PI * 1.5
  const at = new Float32Array((N + 1) * 2 * 2), idx: number[] = []
  for (let i = 0; i <= N; i++) {
    const a = from + ((to - from) * i) / N
    at.set([a, -1, a, 1], i * 4)
    if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 2 * 3), 3))
  g.setAttribute('at', new THREE.BufferAttribute(at, 2))
  g.setIndex(idx)
  return g
}

const f = (n: number) => n.toFixed(5)

/** a = angle along the coil from the sung line: below 0 is sung, above 0 still to come */
const HELIX = /* glsl */ `
uniform float uSway;
const float TAU = 6.2831853;
float radiusAt(float a) { return ${f(R)} * (1.0 - ${f(TAPER)} * max(0.0, -a) / TAU); }
vec3 dirAt(float a) { return vec3(sin(a + uSway), 0.0, cos(a + uSway)); }
vec3 coil(float a) { return dirAt(a) * radiusAt(a) + vec3(0.0, a / TAU * ${f(PITCH)}, 0.0); }
uniform vec4 uKeep; // from the bottom, in device px: clear, whole, whole, clear
float kept(float y) { return smoothstep(uKeep.x, uKeep.y, y) * (1.0 - smoothstep(uKeep.z, uKeep.w, y)); }
float seen(float a) { return (1.0 - smoothstep(${f(TURNS * 0.35)}, ${f(TURNS * 0.97)}, -a / TAU)) * (1.0 - smoothstep(0.35, 0.72, a / TAU)); }
`

export const LINE_VERT = /* glsl */ `
attribute vec4 at; // along the line, up, middle of its word, when the word is sung (s)
uniform float uAng, uNow, uFlip, uSpin, uLive;
varying vec2 vUv;
varying float vFace, vLit, vAng;
${HELIX}
mat2 rot(float t) { float c = cos(t), s = sin(t); return mat2(c, -s, s, c); }
void main() {
  vUv = uv;
  float lit = uLive > 0.5 ? step(at.w, uNow) : step(0.0, -uAng);
  float q = uLive > 0.5 ? clamp((uNow - at.w) / 0.46, 0.0, 1.0) : 1.0;
  float a = uAng + at.x / ${f(R)}, m = uAng + at.z / ${f(R)};
  // waiting words stand turned a little away; a sung one spins once round and settles facing you, a little past and back
  float back = 1.0 + 2.4 * pow(q - 1.0, 3.0) + 1.4 * pow(q - 1.0, 2.0);
  float spin = uSpin * (lit > 0.5 ? (1.0 - back) * -TAU : (uLive > 0.5 ? 0.3 * clamp(m * 4.0, -1.0, 1.0) : 0.0));
  vec3 mid = coil(m), o = coil(a) - mid;
  o.xz = rot(spin) * o.xz;
  vec3 n = dirAt(a);
  n.xz = rot(spin) * n.xz;
  vec3 p = mid + o;
  // the whole line turns over once as it arrives
  vec3 up = vec3(0.0, cos(uFlip), 0.0) + n * sin(uFlip);
  p += up * at.y;
  vLit = lit * mix(1.0, smoothstep(0.0, 0.25, q), uSpin);
  vAng = a;
  vFace = dot(n, normalize(cameraPosition - p));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`

export const LINE_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform vec3 uBase, uAcc, uV2, uHot;
uniform float uLive, uHeat;
varying vec2 vUv;
varying float vFace, vLit, vAng;
${HELIX}
void main() {
  float t = texture2D(uTex, vUv).a;
  float past = max(0.0, -vAng) / TAU;
  // sung turns take on the album's colours as they wind away; the far side of the coil is in shadow
  vec3 col = mix(mix(uBase, uAcc, smoothstep(0.0, 0.5, past)), uV2, smoothstep(0.5, 1.8, past));
  float face = smoothstep(-0.35, 0.8, vFace);
  float al = mix(0.16, 0.78, face) * seen(vAng);
  vec3 rest = col * mix(0.45, 0.95, face);
  float live = uHeat;
  vec3 c = mix(rest, mix(uBase, uHot, vLit), live);
  al = mix(al * (vAng > 0.0 && uLive < 0.5 ? 0.4 : 1.0), mix(0.36, 1.0, vLit), live);
  gl_FragColor = vec4(c, t * al * kept(gl_FragCoord.y));
  #include <colorspace_fragment>
}
`

export const WIRE_VERT = /* glsl */ `
attribute vec2 at; // angle along the coil, side
uniform float uHead;
varying float vAng, vFace, vRun;
${HELIX}
void main() {
  vec3 p = coil(at.x) - vec3(0.0, ${f(PITCH / 2)}, 0.0);
  vec3 view = normalize(cameraPosition - p);
  vFace = dot(dirAt(at.x), view);
  vAng = at.x;
  vRun = at.x + uHead;
  p.y += at.y * 0.016;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`
export const WIRE_FRAG = /* glsl */ `
uniform vec3 uAcc, uV2, uHot;
uniform float uBeat;
varying float vAng, vFace, vRun;
${HELIX}
void main() {
  // beads of light riding the wire: they turn with the coil, so the eye sees it wind
  float bead = pow(0.5 + 0.5 * cos(vRun * 5.0), 24.0);
  float face = smoothstep(-0.6, 0.8, vFace);
  vec3 col = mix(uAcc, uV2, smoothstep(0.0, 1.6, -vAng / TAU)) * mix(0.35, 0.9, face) + uHot * bead * (0.35 + 0.5 * uBeat) * face;
  gl_FragColor = vec4(col, seen(vAng) * mix(0.22, 0.75, face) * kept(gl_FragCoord.y));
  #include <colorspace_fragment>
}
`
