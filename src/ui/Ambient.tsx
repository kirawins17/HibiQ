import { useEffect, useRef } from 'react'
import { frameDue, IDLE_FPS } from '@/core/loops'
import { levels } from '@/core/audio'
import { parseHex, type Palette } from '@/core/palette'

/**
 * Album-lit ambient field: four palette colours drift as soft domain-warped blobs over a dark,
 * art-tinted base, plus slow light leaks sweeping in from the corners and fine grain against
 * banding. Rendered at a fraction of screen resolution; the upscale is part of the softness.
 */
const FRAG = `
precision mediump float;
uniform vec2 uRes; uniform float uTime; uniform float uIntensity; uniform float uLeaks; uniform float uEnergy;
uniform vec3 uBase; uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform vec3 uLeak;
uniform float uRain; uniform float uSnow; uniform float uDust; uniform float uGrain; uniform float uVignette; uniform float uIdle;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
vec2 hash2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3)))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float blob(vec2 uv, vec2 c, float r){ float d = length(uv - c); return 1. - smoothstep(0., r, d); }

// the album-lit light field at a point; evaluated again at lens-shifted points under rain drops
vec3 field(vec2 uv, float asp, float t){
  vec2 p = vec2(uv.x * asp, uv.y);
  vec2 w = p + 0.35 * vec2(noise(p * 1.3 + t * 0.05), noise(p * 1.3 - t * 0.04 + 7.));
  vec3 col = uBase;
  float e = 1. + uEnergy * 0.6;
  col = mix(col, uC0, blob(w, vec2(asp*(0.28 + 0.12*sin(t*0.07)), 0.72 + 0.1*cos(t*0.05)), 0.75*e) * 0.85 * uIntensity);
  col = mix(col, uC1, blob(w, vec2(asp*(0.78 + 0.1*cos(t*0.06)), 0.3 + 0.12*sin(t*0.08)), 0.7*e) * 0.8 * uIntensity);
  col = mix(col, uC2, blob(w, vec2(asp*(0.55 + 0.2*sin(t*0.045+2.)), 0.12 + 0.1*sin(t*0.09)), 0.55) * 0.6 * uIntensity);
  col = mix(col, uC3, blob(w, vec2(asp*(0.12 + 0.08*cos(t*0.05+1.)), 0.2), 0.5) * 0.5 * uIntensity);
  float l1 = (1. - smoothstep(0., 0.9, length((uv - vec2(1.05, 1.05)) * vec2(1.0, 1.6)))) * (0.55 + 0.45 * sin(t * 0.21));
  float l2 = (1. - smoothstep(0., 0.75, length((uv - vec2(-0.08, -0.05)) * vec2(1.6, 1.0)))) * (0.5 + 0.5 * sin(t * 0.17 + 2.));
  return col + uLeak * (l1 * 0.32 + l2 * 0.22) * uLeaks;
}

// still drops beading on glass: xy = lens normal, z = coverage
vec3 beads(vec2 p, float t, float density){
  vec2 g = p * vec2(15., 15.);
  vec2 id = floor(g); vec2 st = fract(g) - .5;
  vec2 n = hash2(id);
  st -= (n - .5) * .5;
  float life = fract(t * .07 + n.x * 7.);
  float r = (.12 + n.y * .2) * smoothstep(0., .05, life) * (1. - smoothstep(.75, 1., life));
  float on = step(1. - density, hash(id + 3.1));
  float m = (1. - smoothstep(r * .55, r, length(st))) * on;
  return vec3(st / max(r, .001) * m, m);
}

// drops sliding down the pane, each leaving a dotted trail
vec3 runs(vec2 p, float t, float density){
  vec2 cell = vec2(7., 2.2);
  vec2 g = p * cell;
  float col = floor(g.x);
  float cx = hash(vec2(col, 11.));
  if (cx > density) return vec3(0.);
  g.y += t * .18 + cx * 3.;
  vec2 id = floor(g); vec2 st = fract(g) - vec2(.5, 0.);
  vec2 n = hash2(id);
  float x = (n.x - .5) * .6 + sin(g.y * 9. + n.y * 6.) * .03;
  float y = fract(-t * (.25 + n.y * .2) - n.x);
  vec2 d = (st - vec2(x, y)) * vec2(1., cell.x / cell.y);
  float r = .07 + n.y * .04;
  float drop = 1. - smoothstep(r * .6, r, length(d * vec2(1.15, .85)));
  float above = step(0., st.y - y);
  vec2 td = vec2(st.x - x, fract((st.y - y) * 7.) - .5) * vec2(1., cell.x / cell.y / 7.);
  float trail = (1. - smoothstep(.006, .02, length(td))) * above * (1. - smoothstep(0., .5, st.y - y));
  float m = max(drop, trail * .8);
  return vec3(d / r * drop + td * 6. * trail, m);
}

float flakes(vec2 p, float t, float layer){
  vec2 g = p * (9. + layer * 7.);
  g.y += t * (.35 + layer * .25);
  g.x += sin(t * .4 + layer * 2. + g.y * .3) * .4;
  vec2 id = floor(g); vec2 st = fract(g) - .5;
  vec2 n = hash2(id + layer * 13.);
  float r = .04 + n.x * .05;
  return (1. - smoothstep(r * .3, r, length(st - (n - .5) * .7))) * step(.55, n.y) * (1. - layer * .3);
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes; float asp = uRes.x / uRes.y; vec2 p = vec2(uv.x * asp, 1. - uv.y);
  float t = uTime;
  vec3 col;
  if (uRain > .001) {
    float dens = clamp(uRain * (.75 + uEnergy * .5), 0., 1.);
    vec3 a = beads(p, t, dens * .8);
    vec3 b = runs(p, t, dens);
    vec2 lens = a.xy + b.xy;
    float m = clamp(a.z + b.z, 0., 1.);
    // a drop is a tiny lens: it shows the light from a shifted, slightly inverted point
    vec3 seen = field(uv - lens * .06, asp, t);
    vec3 glass = field(uv, asp, t) * (1. - .16 * uRain);
    // water shading so drops read on any background: bright refracted core, darker rim, a small catch-light
    float rim = smoothstep(.45, 1., length(lens)) * m;
    col = mix(glass, seen * 1.3 + .05, m);
    col *= 1. - rim * .45;
    float catchLight = (1. - smoothstep(0., .35, length(lens - vec2(-.35, -.4)))) * m;
    col += catchLight * .22 + m * smoothstep(.3, .95, lens.y) * .06;
  } else {
    col = field(uv, asp, t);
  }
  if (uSnow > .001) {
    float s = flakes(p, t, 0.) + flakes(p + 3.7, t, 1.) + flakes(p + 7.1, t, 2.) * .7;
    col += vec3(.92, .94, 1.) * s * uSnow * .55;
  }
  if (uDust > .001) {
    // slow out-of-focus motes catching the leak light
    vec2 g = p * 3. + vec2(t * .015, -t * .01);
    vec2 id = floor(g); vec2 st = fract(g) - .5;
    vec2 n = hash2(id + 5.);
    float d = length(st - (n - .5) * .6 - .08 * vec2(sin(t * .3 + n.x * 6.), cos(t * .25 + n.y * 6.)));
    float mote = (1. - smoothstep(.02, .14 + n.x * .06, d)) * step(.6, n.y);
    col += mix(uLeak, vec3(1.), .4) * mote * uDust * .22;
  }
  // vignette keeps the edges dark so the border light reads
  col *= mix(1.0, (1. - smoothstep(0.35, 1.25, length((uv - 0.5) * vec2(asp, 1.0) * 0.9))), uVignette);
  // dither against banding comes from a full-resolution static grain layer (CSS): this canvas is
  // upscaled, so its own noise showed as squares. Only extra film grain from Atmosphere stays here.
  col += (hash(gl_FragCoord.xy + fract(t)) - 0.5) * max(0., uGrain - .12) * .1 * (1. - uIdle);
  gl_FragColor = vec4(clamp(col, 0., 1.), 1.0);
}`
const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'

const toVec = (h: string) => parseHex(h).map((x) => x / 255) as [number, number, number]

interface Props {
  palette: Palette
  intensity: number
  leaks: number
  speed: number
  reduced: boolean
  atmosphere?: Atmosphere
  /** nothing playing: smooth gradient, no grain squares */
  idle?: boolean
}

interface Atmosphere {
  rain: number
  snow: number
  dust: number
  grain: number
  vignette: number
}
const NONE: Atmosphere = { rain: 0, snow: 0, dust: 0, grain: 0.12, vignette: 0.55 }

export default function Ambient({ palette, intensity, leaks, speed, reduced, atmosphere = NONE, idle = false }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const props = useRef({ palette, intensity, leaks, speed, reduced, atmosphere, idle })
  props.current = { palette, intensity, leaks, speed, reduced, atmosphere, idle }
  const idleMix = useRef(idle ? 1 : 0)
  // colours ease toward the new palette so track changes cross-fade instead of cutting
  const live = useRef<number[][] | null>(null)

  useEffect(() => {
    const c = canvas.current!
    const gl = c.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'low-power' })
    if (!gl) {
      c.dataset.fallback = 'true'
      return
    }
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(prog)
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const u = (n: string) => gl.getUniformLocation(prog, n)
    const U = {
      res: u('uRes'), time: u('uTime'), int: u('uIntensity'), leaks: u('uLeaks'), energy: u('uEnergy'), base: u('uBase'),
      c: [u('uC0'), u('uC1'), u('uC2'), u('uC3')], leak: u('uLeak'),
      rain: u('uRain'), snow: u('uSnow'), dust: u('uDust'), grain: u('uGrain'), vignette: u('uVignette'), idle: u('uIdle'),
    }

    let raf = 0
    let t = 0
    let last = performance.now()
    // soft light renders at 1/3 resolution; drops and flakes need more pixels to stay crisp
    let scale = 0
    const resize = () => {
      const a = props.current.atmosphere
      scale = a.rain > 0.001 || a.snow > 0.001 ? Math.min(0.6, 1600 / innerWidth) : props.current.idle ? 0.5 : 0.33
      c.width = Math.max(64, Math.round(innerWidth * scale))
      c.height = Math.max(64, Math.round(innerHeight * scale))
      gl.viewport(0, 0, c.width, c.height)
    }
    resize()
    addEventListener('resize', resize)
    let lastSharp = false
    let lastIdle = props.current.idle

    let ran = 0
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      // a soft, slow light: 30 fps looks the same and halves the work (on the same frames as the other slow loops)
      if (!frameDue(now, ran, IDLE_FPS)) return
      ran = now
      const p = props.current
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      t += dt * p.speed * (p.reduced ? 0.15 : 1)
      const target = [p.palette.base, ...p.palette.colors, p.palette.vivid].map(toVec)
      if (!live.current) live.current = target.map((v) => [...v])
      live.current.forEach((v, i) => v.forEach((x, j) => (v[j] = x + (target[i][j] - x) * Math.min(1, dt * 1.5))))
      const [base, c0, c1, c2, c3, leak] = live.current
      gl.uniform2f(U.res, c.width, c.height)
      gl.uniform1f(U.time, t)
      gl.uniform1f(U.int, p.intensity)
      gl.uniform1f(U.leaks, p.leaks)
      gl.uniform1f(U.energy, p.reduced ? 0 : levels.energy)
      gl.uniform3fv(U.base, base)
      ;[c0, c1, c2, c3].forEach((v, i) => gl.uniform3fv(U.c[i], v))
      gl.uniform3fv(U.leak, leak)
      const a = p.atmosphere
      const sharp = a.rain > 0.001 || a.snow > 0.001
      if (sharp !== lastSharp || p.idle !== lastIdle) {
        lastSharp = sharp
        lastIdle = p.idle
        resize()
      }
      gl.uniform1f(U.rain, a.rain)
      gl.uniform1f(U.snow, p.reduced ? 0 : a.snow)
      gl.uniform1f(U.dust, a.dust)
      gl.uniform1f(U.grain, a.grain)
      gl.uniform1f(U.vignette, a.vignette)
      idleMix.current += ((p.idle ? 1 : 0) - idleMix.current) * Math.min(1, dt * 1.2)
      gl.uniform1f(U.idle, idleMix.current)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', resize)
      // free resources but keep the context: a remount reuses this canvas and must get a live context
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
    }
  }, [])

  return (
    <>
      <canvas ref={canvas} className="ambient" style={{ background: palette.base }} aria-hidden="true" />
      <div className="ambient-dither" aria-hidden="true" />
    </>
  )
}
