// The Koi water surface: a WebGL pass that takes the 2D pond (floor, weed, fish) as a texture and
// shows it through a moving water surface: ripples and wind waves refract it, caustics play on the
// floor, depth tints it, and the sky, the tree canopy and the moon reflect off the top.
// Nothing floating (pads, petals, rocks, grass) is drawn here; those sit in a canvas above.

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }'

/** the shader in parts, so the album view can float its cover on the same water (src/ui/albumPond.ts) */
export const WATER_HEAD = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime, uCalm;
uniform vec4 uA[16]; // ripple x, y, age, amplitude
uniform vec4 uB[16]; // wavenumber, speed, width, decay

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
float fbm(vec2 p){
  float a = .5, s = 0.;
  for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.7); a *= .5; }
  return s;
}
void wave(vec2 p, vec2 d, float k, float w, float a, inout float h, inout vec2 g){
  float ph = dot(d, p + .05 * vec2(sin(p.y * 5.3 + uTime * .13 + k), cos(p.x * 4.1 - uTime * .11 + k))) * k + w * uTime + k;
  h += a * uCalm * sin(ph);
  g += d * (a * uCalm * k * cos(ph));
}
// caustic network: the bright seams between animated cells
vec2 hash2(vec2 p){ vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
float cell(vec2 p, float t){
  vec2 i = floor(p), f = fract(p);
  float d1 = 8., d2 = 8.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    vec2 o = vec2(float(x), float(y));
    vec2 r = .5 + .5 * sin(t + 6.2831 * hash2(i + o));
    vec2 d = o + r - f;
    float l = dot(d, d);
    if (l < d1){ d2 = d1; d1 = l; } else if (l < d2) d2 = l;
  }
  return sqrt(d2) - sqrt(d1);
}
float caus(vec2 p, float t){
  float c = 1. - smoothstep(0., .26, cell(p, t));
  return c * c;
}

`
/** opens main(): the slope `g` of the surface at `p`, from the wind waves and every live ring */
export const WATER_SURFACE = `void main(){
  float asp = uRes.x / uRes.y;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = vec2(uv.x * asp, uv.y);
  float t = uTime;
  vec2 moon = vec2(.76 * asp, .78);

  // --- height field gradient: wind waves, then every live ripple ring
  float h = 0.; vec2 g = vec2(0.);
  wave(p, vec2(.8, .6), 60., .9 * 1., .0004, h, g);
  wave(p, vec2(-.5, .86), 110., 1.3, .00025, h, g);
  wave(p, vec2(.2, -.98), 170., 1.7, .00012, h, g);
  wave(p, vec2(-.9, -.4), 270., 2.3, .00005, h, g);
  g += vec2(sin(p.y * 23. + t * .7 + sin(p.x * 17. - t * .5) * 1.6), cos(p.x * 21. - t * .6 + sin(p.y * 19. + t * .4) * 1.6)) * .011 * uCalm;
  for (int i = 0; i < 16; i++){
    vec4 a = uA[i];
    if (a.w <= 0.) continue;
    vec4 b = uB[i];
    vec2 dv = p - a.xy;
    float d = length(dv), r = b.y * a.z, w = b.z * (1. + a.z * .9), x = d - r;
    if (abs(x) > 3. * w) continue;
    float e = exp(-x * x / (w * w));
    float A = a.w * exp(-a.z * b.w) * inversesqrt(1. + r * 14.) * min(1., a.z * 6.);
    float c = cos(b.x * x), s = sin(b.x * x);
    float dh = A * e * (-2. * x / (w * w) * c - b.x * s);
    g += dv / max(d, 1e-4) * dh;
  }
`
const FRAG = WATER_HEAD + WATER_SURFACE + `  float sl = length(g);
  vec2 gs = g * 1.0;

  // --- refracted floor, with a slight colour split on steep slopes
  vec2 tuv = vec2(uv.x, 1. - uv.y);
  vec2 off = vec2(g.x / asp, -g.y) * .06;
  vec3 col;
  col.r = texture2D(uTex, tuv + off * 1.14).r;
  col.g = texture2D(uTex, tuv + off).g;
  col.b = texture2D(uTex, tuv + off * .86).b;

  // --- depth: shallow near the banks, deeper in the middle
  float bd = min(min(uv.x * asp, (1. - uv.x) * asp), min(uv.y, 1. - uv.y));
  float shallow = 1. - smoothstep(.02, .3, bd + (fbm(p * 3.) - .5) * .14);
  float lum = dot(col, vec3(.3, .55, .15));
  col = mix(col, col * vec3(.7, .92, .96) + vec3(0., .018, .03), (1. - shallow) * .55 + .15);

  // --- caustics on the floor: stronger in the shallows and in the moonlight, weak in the dark
  float moonlit = exp(-length((p - moon) * vec2(1., 1.2)) * 1.7);
  vec2 cp = p * 5. + gs * 3. + (vec2(vnoise(p * 3. + t * .1), vnoise(p * 3. + 5. - t * .1)) - .5) * .5;
  cp += .16 * vec2(sin(cp.y * 1.9 + t * .4), cos(cp.x * 2.1 - t * .35));
  float C = caus(cp, t * .5) * .7 + caus(mat2(.8, .6, -.6, .8) * cp * 1.7 + 3.1, t * .7 + 4.) * .5;
  float cmask = .12 + .55 * shallow + .7 * moonlit;
  col += vec3(.45, .85, .8) * C * cmask * (.1 + lum * .7);

  // --- crests catch the moon, troughs fall into shade
  float lit = dot(g, normalize(vec2(.6, .8)));
  col += vec3(.45, .6, .8) * max(lit, 0.) * .5;
  col *= 1. - clamp(-lit, 0., .5) * .55;

  // --- reflection: dark tree canopy round the edges with moonlit sky between the leaves
  vec2 rp = p + g * 1.3 + vec2(sin(t * .4 + p.y * 7.), cos(t * .33 + p.x * 6.)) * .004;
  float e = min(min(rp.x, asp - rp.x), min(rp.y, 1. - rp.y));
  float thr = .15 + (fbm(rp * 4. + vec2(0., t * .02)) - .5) * .26;
  float dens = smoothstep(thr, thr - .08, e);
  float leaf = vnoise(rp * 34. + vec2(t * .05, 0.)) * .65 + vnoise(rp * 71.) * .35;
  float cover = clamp(dens * smoothstep(.2, .55, leaf + dens * .38), 0., 1.);
  vec3 sky = vec3(.05, .09, .17) + vec3(.1, .15, .24) * exp(-length(rp - moon) * 2.6);
  vec3 refl = mix(sky, vec3(.006, .02, .018), cover);
  float fres = .3 + sl * 1.5;
  col += refl * fres;

  // --- the moon, broken into glints by the ripples and by fine wind chop
  vec2 mg = vec2(vnoise(p * 150. + t * .7), vnoise(p * 150. + 9.1 - t * .6)) - .5;
  vec2 mq = p + (g * 1.1 + mg * (.08 + sl * 2.)) * .9;
  float md = length((mq - moon) * vec2(1., .55));
  float glint = smoothstep(.09, 0., md);
  float spark = smoothstep(.62, .9, vnoise(p * 430. + t * 1.1) * .6 + vnoise(p * 190. - t * .7) * .4 + sl * 1.2);
  col += vec3(.8, .9, 1.) * (glint * glint * spark * 1.3 + exp(-md * 9.) * .1);

  col += (hash(gl_FragCoord.xy + t) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`

export interface Water {
  /** true once the shader has compiled and the context is alive */
  ready(): boolean
  resize(w: number, h: number): void
  /** `src` null keeps the bottom it has; `light` is for a shader that takes uLight */
  render(src: HTMLCanvasElement | null, t: number, calm: number, a: Float32Array, b: Float32Array, light?: readonly [number, number, number]): void
  dispose(): void
}

export function createWater(c: HTMLCanvasElement, frag = FRAG): Water | null {
  const gl = c.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!gl) return null
  if ((gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) as number) < 64) return null
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    return s
  }
  const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, frag)
  const prog = gl.createProgram()!
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  gl.bindAttribLocation(prog, 0, 'p')
  gl.linkProgram(prog)
  // compile off the main thread where the driver allows it
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null
  let state: 'wait' | 'ok' | 'bad' = 'wait'
  let lost = false
  const onLost = (e: Event) => {
    e.preventDefault()
    lost = true
  }
  c.addEventListener('webglcontextlost', onLost)
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const U: Record<string, WebGLUniformLocation | null> = {}
  const check = () => {
    if (state !== 'wait') return
    if (par && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) return
    if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      state = 'ok'
      gl.useProgram(prog)
      for (const n of ['uTex', 'uRes', 'uTime', 'uCalm', 'uA', 'uB', 'uLight']) U[n] = gl.getUniformLocation(prog, n)
      gl.uniform1i(U.uTex, 0)
    } else {
      console.warn(gl.getShaderInfoLog(fs))
      state = 'bad'
    }
  }
  if (!par) check()
  return {
    ready: () => {
      check()
      return state === 'ok' && !lost && !gl.isContextLost()
    },
    resize(w, h) {
      c.width = w
      c.height = h
      gl.viewport(0, 0, w, h)
    },
    render(src, t, calm, a, b, light) {
      if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
      gl.uniform2f(U.uRes, c.width, c.height)
      gl.uniform1f(U.uTime, t)
      gl.uniform1f(U.uCalm, calm)
      if (light) gl.uniform3f(U.uLight, light[0], light[1], light[2])
      gl.uniform4fv(U.uA, a)
      gl.uniform4fv(U.uB, b)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() {
      c.removeEventListener('webglcontextlost', onLost)
      gl.deleteTexture(tex)
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
      // free the context once the canvas has really left the page (a dev remount keeps the same canvas)
      window.setTimeout(() => {
        if (!c.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      }, 0)
    },
  }
}
