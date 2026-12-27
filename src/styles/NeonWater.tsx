import { useEffect, useRef } from 'react'
import { quality } from '@/core/gpu'

/** the waterline on screen, as a fraction up from the bottom; everything above it is empty black */
export const HORIZON = 0.385

/** Shared with Neon.tsx: written there every frame, read here. Nothing in it is allocated per frame. */
export interface WaterState {
  cv: HTMLCanvasElement // the sign and the cover at rest, for the reflection
  ver: number // bump to re-upload cv
  a: number[] // accent rgb 0..1
  b: number[] // second accent rgb 0..1
  bass: number
  beat: number
  fade: number // 0..1, reflection fade-in after a line change
  speed: number // water time scale
  amp: number // ripple size
  sign: number[] // sign box in uv (y up): centre x, centre y, half width, half height
  cover: number[] // the cover's box, the same way
  float: number[] // how far each has drifted from rest, uv: sign x, y, cover x, y
  hits: number[] // queued extra drops from bass onsets (0..1 strength); the water also drops on its own
}

let probe: CanvasRenderingContext2D | null = null
/** Any CSS colour to [r, g, b] in 0..1. */
export function rgbOf(css: string): number[] {
  probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!probe) return [1, 0.2, 0.6]
  probe.clearRect(0, 0, 1, 1)
  probe.fillStyle = '#000'
  probe.fillStyle = css
  probe.fillRect(0, 0, 1, 1)
  const d = probe.getImageData(0, 0, 1, 1).data
  return [d[0] / 255, d[1] / 255, d[2] / 255]
}

function hsl(c: number[]) {
  const [r, g, b] = c
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const l = (mx + mn) / 2
  const d = mx - mn
  if (d < 1e-4) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
function fromHsl(h: number, s: number, l: number) {
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return [f(0), f(8), f(4)]
}
/** The second colour, pushed to a clearly different hue when it is within ~30 degrees of the first. */
export function distinct(a: number[], b: number[]): number[] {
  const ha = hsl(a)
  const hb = hsl(b)
  const dh = Math.abs(((ha[0] - hb[0] + 540) % 360) - 180)
  if (dh >= 30 && hb[1] > 0.15) return b
  // classic sign colours: cyan or hot pink, whichever is further away
  const far = (h: number) => Math.abs(((ha[0] - h + 540) % 360) - 180)
  return fromHsl(far(188) > far(325) ? 188 : 325, 0.9, 0.6)
}

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uTime, uBass, uBeat, uFade, uAmp, uTaps, uGlow, uEv, uSwell;
uniform vec3 uA, uB;
uniform vec4 uSign, uCover; // where the sign and the cover hang, uv: centre, half size
uniform vec4 uFloat; // how far each has drifted from there: sign xy, cover xy
uniform vec4 uHit0, uHit1, uHit2; // ripple events: x, z of the drop, age in s, strength
uniform sampler2D uTex;

// Still water under an empty sky. Nothing here is lit but the tubes themselves: above the horizon the
// picture is pure black, and the water shows only where it mirrors them or a crest turns toward them.
// The plane has no far side: distance z runs from the bottom of the window out to the horizon line H.
const float H = ${HORIZON.toFixed(3)}, E = .2, LINE = .012, SQ = 1.75; // LINE: the sign's waterline, just under the horizon;
// SQ: seen from this low the mirror image is foreshortened, so all of it fits above the player bar
const float FAR = 1.5; // how far out the sign hangs
const float K = 22., CW = .95; // ripple wavenumber, speed

float hash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }

// summed directional waves: analytic slope of the height field. Each wave fades out where it would be
// finer than a pixel (fw is how much water one pixel covers), so the distance is calm, never grainy.
vec2 waves(vec2 p, float t, float fw) {
  p += .018 * sin(p.yx * 9. + t * .35);
  vec2 g = vec2(0.), d;
  #define WAVE(D, A, F, S) d = D; g += A * exp(-F * F * fw * fw) * d * cos(dot(d, p) * F + t * S);
  WAVE(vec2(.31, .95), .020, 7., .55)
  WAVE(vec2(.90, .43), .030, 19., .9)
  WAVE(vec2(-.50, .87), .030, 27., -1.2)
  WAVE(vec2(.71, -.71), .022, 41., 1.5)
  WAVE(vec2(-.95, .31), .016, 63., -1.9)
  WAVE(vec2(.20, .98), .012, 92., 2.3)
  return g;
}

// one expanding ring from a drop, running out over open water: slope only. A sharp front, a short wake.
vec2 ripple(vec2 p, vec4 h) {
  if (h.w < .004) return vec2(0.);
  vec2 q = p - h.xy;
  float r = length(q) + 1e-3, u = r - CW * h.z, sg = u < 0. ? 9. : 60.;
  float a = h.w * .005 * exp(-h.z * .8 - u * u * sg) / sqrt(1. + r * 5.);
  return q / r * a * (-K * sin(K * u) - 2. * sg * u * cos(K * u));
}

// the sign and cover as they hang right now, seen straight on; black everywhere else
vec3 tex(vec2 uv) {
  vec2 c = abs(uv - uCover.xy) / (uCover.zw * 1.45);
  uv -= max(c.x, c.y) < 1. ? uFloat.zw : uFloat.xy;
  vec2 e = step(vec2(0.), uv) * step(uv, vec2(1.));
  return texture2D(uTex, uv).rgb * e.x * e.y;
}

// light from one hanging thing on the water at P: a broad glitter path toward the eye
float sheen(vec2 P, vec3 R, vec4 box, float asp) {
  vec3 S = vec3((box.x - .5) * asp * FAR, (box.y - H) * FAR + E, FAR);
  vec3 L = S - vec3(P.x, 0., P.y);
  float d2 = dot(L, L);
  return pow(max(dot(R, L / sqrt(d2)), 0.), 26.) / (.35 + d2);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float d = H - uv.y; // screen distance below the horizon
  if (d <= .0005) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  float asp = uRes.x / uRes.y, x = (uv.x - .5) * asp;
  float z = E / d;
  vec2 P = vec2(x * z, z);
  float fw = z * z / (E * uRes.y) * 1.6;
  vec2 g = waves(P, uTime, fw) * uSwell * (1. + .35 * uBass + .2 * uBeat) * uAmp;
  vec2 rp = ripple(P, uHit0);
  if (uEv > 1.5) rp += ripple(P, uHit1);
  if (uEv > 2.5) rp += ripple(P, uHit2);
  g += rp * .4 * exp(-fw * fw * 400.);

  vec3 I = normalize(vec3(x, -d, 1.));
  vec3 R = reflect(I, normalize(vec3(-g.x, 1., -g.y)));
  float near = smoothstep(0., .3, d);

  // the mirror image: upside down about the waterline, broken by the slope of each wave
  vec2 m = vec2(uv.x + g.x * .42 / asp, H - LINE + (H - LINE - uv.y) * SQ + g.y * (.5 + 1.1 * near));
  float sm = .004 + .05 * d;
  vec3 tx = vec3(0.);
  float ws = 0.;
  for (int k = 0; k < 8; k++) {
    float fk = float(k);
    if (fk > uTaps) break;
    float w = exp(-pow((fk - uTaps * .5) / (uTaps * .4), 2.));
    tx += tex(m + vec2(0., (fk - uTaps * .5) * sm)) * w;
    ws += w;
  }
  float fres = .34 + .32 * exp(-d * 14.); // glancing water mirrors more than water underfoot
  vec3 col = tx / ws * uFade * fres * exp(-d * 3.2);

  // a glitter path under each light, and the faintest glint on crests all the way out
  vec3 light = uA * sheen(P, R, uSign, asp) + mix(uA, uB, .75) * sheen(P, R, uCover, asp) * .7;
  col += light * (.05 + .05 * uGlow) * (.4 + .6 * uFade);
  float crest = smoothstep(.015, .075, g.y) * exp(-pow(abs(x) * .7, 2.)) / (1. + .05 * z * z);
  col += mix(uB, uA, smoothstep(-.8, .8, x)) * crest * (.055 + .04 * uGlow);

  col = 1. - exp(-col * 1.15);
  // dither only what is lit, so black stays black
  float lum = max(col.r, max(col.g, col.b));
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 200. * smoothstep(.004, .03, lum);
  gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
}
`

const UNIFORMS = ['uRes', 'uTime', 'uBass', 'uBeat', 'uFade', 'uAmp', 'uTaps', 'uGlow', 'uEv', 'uSwell', 'uSign', 'uCover', 'uFloat', 'uA', 'uB', 'uHit0', 'uHit1', 'uHit2', 'uTex'] as const

/** Each drop's light swells twice and dies away. */
const ECHO: [number, number][] = [[0, 1], [0.1, 0.5]]
const TAIL = 0.8 // seconds, the glow's decay constant
const SLOTS = 3

export default function NeonWater({ water, onFail }: { water: WaterState; onFail: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const fail = useRef(onFail)
  fail.current = onFail

  useEffect(() => {
    const c = canvas.current!
    const gl = c.getContext('webgl', { antialias: false, premultipliedAlpha: false })
    if (!gl) {
      fail.current()
      return
    }
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s))
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }'))
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG))
    gl.bindAttribLocation(prog, 0, 'p')
    gl.linkProgram(prog)
    // compile off the main thread where the driver allows it
    const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null
    let ready = !par
    if (ready) gl.useProgram(prog)
    c.style.opacity = ready ? '1' : '0'
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

    const tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

    const L: Record<string, WebGLUniformLocation | null> = {}
    let tier = quality.tier
    const fit = () => {
      tier = quality.tier
      const s = Math.min(0.85 * [1, 0.8, 0.6][tier], 1800 / innerWidth)
      c.width = Math.round(innerWidth * s)
      c.height = Math.round(innerHeight * s)
      gl.viewport(0, 0, c.width, c.height)
    }
    fit()
    addEventListener('resize', fit)

    let raf = 0
    let last = 0
    let wt = 0
    let ver = -1
    // ripple slots: x, z of the drum, birth time, strength
    const slot = new Float32Array(SLOTS * 4)
    const gw = new Float32Array(SLOTS) // how much each drop lights the room (own drops softly, bass drops fully)
    let next = 0
    let seed = 7
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
    const drop = (x: number, z: number, a: number, g: number) => {
      const o = (next++ % SLOTS) * 4
      slot[o] = x
      slot[o + 1] = z
      slot[o + 2] = wt
      slot[o + 3] = Math.min(1.2, a)
      gw[o / 4] = g
    }
    // the pool's own rhythm: drops at irregular intervals (now and then a pair), plus slow swells
    // from incommensurate periods. No lyric coupling.
    let nextDrop = 0.8 + rnd() * 1.5
    const swellPh = rnd() * 6.28
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (!ready) {
        if (!gl.getProgramParameter(prog, par!.COMPLETION_STATUS_KHR)) return
        ready = true
        gl.useProgram(prog)
        c.style.opacity = '1'
      }
      if (!L.uRes) for (const n of UNIFORMS) L[n] = gl.getUniformLocation(prog, n)
      if (quality.tier !== tier) fit()
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
      last = now
      wt += dt * water.speed
      if (wt > nextDrop) {
        const big = rnd() < 0.18
        drop((rnd() - 0.5) * 2.4, 0.6 + rnd() * 1.6, big ? 1 : 0.35 + rnd() * 0.5, big ? 0.5 : 0.2)
        if (rnd() < 0.2) drop((rnd() - 0.5) * 2.4, 0.6 + rnd() * 1.6, 0.3 + rnd() * 0.3, 0.15)
        nextDrop = wt + 1.1 + rnd() * rnd() * 7 + rnd() * 1.5
      }
      while (water.hits.length) drop((rnd() - 0.5) * 0.8, 0.9 + rnd() * 0.4, water.hits.shift()! * 0.5, 0.8)
      const swell = 0.8 + 0.28 * Math.sin(wt * 0.23 + swellPh) + 0.22 * Math.sin(wt * 0.091 + swellPh * 1.7) * Math.sin(wt * 0.37)
      // glow: every hit rings through early reflections and a decaying tail
      let glow = 0
      for (let i = 0; i < SLOTS; i++) {
        const age = wt - slot[i * 4 + 2]
        if (slot[i * 4 + 3] <= 0 || age > 3.2) { slot[i * 4 + 3] = 0; continue }
        for (const [dly, g] of ECHO) if (age >= dly) glow += slot[i * 4 + 3] * gw[i] * g * Math.exp(-(age - dly) / TAIL)
      }
      if (water.ver !== ver) {
        ver = water.ver
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, water.cv)
      }
      gl.uniform2f(L.uRes, c.width, c.height)
      gl.uniform1f(L.uTime, wt)
      gl.uniform1f(L.uBass, water.bass)
      gl.uniform1f(L.uBeat, water.beat)
      gl.uniform1f(L.uFade, water.fade)
      gl.uniform1f(L.uAmp, water.amp)
      gl.uniform1f(L.uTaps, 6 - tier * 1.5)
      gl.uniform1f(L.uGlow, Math.min(1.6, glow) * (water.amp > 0.5 ? 1 : 0.3))
      gl.uniform1f(L.uEv, [3, 2, 2][tier])
      gl.uniform1f(L.uSwell, swell)
      gl.uniform4f(L.uSign, water.sign[0], water.sign[1], water.sign[2], water.sign[3])
      gl.uniform4f(L.uCover, water.cover[0], water.cover[1], water.cover[2], water.cover[3])
      gl.uniform4f(L.uFloat, water.float[0], water.float[1], water.float[2], water.float[3])
      for (let i = 0; i < SLOTS; i++) {
        const age = wt - slot[i * 4 + 2]
        gl.uniform4f(L[`uHit${i}`], slot[i * 4], slot[i * 4 + 1], age, slot[i * 4 + 3])
      }
      gl.uniform3f(L.uA, water.a[0], water.a[1], water.a[2])
      gl.uniform3f(L.uB, water.b[0], water.b[1], water.b[2])
      gl.uniform1i(L.uTex, 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', fit)
      gl.deleteBuffer(buf)
      gl.deleteTexture(tex)
      gl.deleteProgram(prog)
      // free the context only once the canvas has really left the page (a dev remount keeps it)
      window.setTimeout(() => {
        if (!c.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      }, 0)
    }
  }, [water])

  return <canvas ref={canvas} className="neon-water" aria-hidden="true" />
}
