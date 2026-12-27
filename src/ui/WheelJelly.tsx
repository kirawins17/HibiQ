import { useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { beat, tickBeat } from '@/core/beatClock'
import { IDLE_FPS, frameDue } from '@/core/loops'
import { parseHex, type Palette } from '@/core/palette'

/**
 * The ground behind the style wheel: a slab of jelly in the song's own colours, held at the window's right
 * edge from top to bottom. One field makes all of it: how deep a point lies in the jelly. Its zero line is
 * the soft edge, bubbles are added to it so they stick to the edge before they let go, and the contour map
 * is drawn from the same depth, so the lines bend round whatever moves. A beat pushes the edge a little,
 * and now and then a slow bulge slithers along it.
 */
const FRAG = `#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform vec2 uRes; uniform float uK, uT, uBeat; uniform vec3 uBase, uA, uB;
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float hash(float n){ return fract(sin(n * 91.7) * 4375.5); }
/* signed distance to the jelly, in px: below 0 is inside */
float jelly(vec2 p, float H, float W){
  float y = p.y / 100.;
  float e = W * .36 + 20. * sin(y * .62 + uT * .5) + 11. * sin(y * 1.37 - uT * .73 + 1.7) + 5. * sin(y * 2.9 + uT * 1.1);
  // the slither: a bulge that sets off every so often and travels down the edge
  float s = fract(uT / 9.), at = mix(-160., H + 160., s);
  e -= 46. * exp(-pow((p.y - at) / 95., 2.)) * sin(3.1416 * s);
  e -= uBeat * (7. + 6. * sin(y * 1.9 + uT));
  float d = e - p.x;
  for (int i = 0; i < 9; i++) {
    float n = float(i) + 1., life = fract(uT * (.035 + .03 * hash(n)) + hash(n + 20.));
    float r = (9. + 19. * hash(n + 7.)) * sin(3.1416 * min(1., life * 1.15 + .12)) * (1. + uBeat * .12);
    vec2 c = vec2(W * (.4 - (.05 + .2 * hash(n + 3.)) * life) + 9. * sin(uT * (.6 + hash(n)) + n), H * (1.05 - life * (.55 + .5 * hash(n + 11.)) - .45 * hash(n + 31.)));
    d = smin(d, length(p - c) - max(r, 0.), 34.);
  }
  return d;
}
float map(vec2 q){
  float u = q.x + .55 * sin(q.y * .9 + 1.3), v = q.y + .55 * sin(q.x * 1.1 - 1.3);
  return sin(u * .8 + v * .5 + .4) + .57 * sin(v * 1.35 - u * .6 + 2.1) + .4 * sin(u * 1.7 + v * 1.2 + 4.);
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uK; float W = uRes.x / uK, H = uRes.y / uK;
  float d = jelly(p, H, W), deep = -d;
  float a = smoothstep(1.5, -1.5, d);
  // thin and see-through at the skin, thicker behind the names
  float body = mix(.34, .9, smoothstep(0., 170., deep));
  vec3 tint = mix(uA, uB, .5 + .5 * sin(p.y / H * 3. + uT * .17));
  vec3 col = mix(uBase * .6, tint * tint * tint, .24 + .16 * exp(-deep / 80.)); // cubed: the deep, full version of the colour, not a greyed one
  // light caught by the skin: wide and soft, brightest where the edge faces up
  vec2 n = normalize(vec2(dFdx(d), dFdy(d)) + 1e-5);
  float up = .5 + .5 * dot(n, normalize(vec2(-.5, .8)));
  float rim = exp(-pow((deep - 5.) / 5., 2.)), glow = exp(-max(deep, 0.) / 34.);
  col += tint * glow * .2 + mix(tint, vec3(1.), .4) * rim * (.06 + .3 * up * up);
  // the map, carried by the jelly: the depth is part of the height, so lines run along the edge and round the bubbles
  float h = map(p / 330. + vec2(uT * .012, -uT * .02)) + .8 * exp(-max(deep, 0.) / 90.) + uBeat * .04;
  float g = h / .34, w = max(fwidth(g), 1e-4), f = abs(fract(g - .5) - .5) / w;
  float bold = 1. - step(.5, mod(floor(g + .5), 5.));
  float line = 1. - smoothstep(.35 + .35 * bold, 1.25 + .4 * bold, f);
  float names = smoothstep(W * .52, W * .74, p.x);
  col += mix(tint, vec3(1.), .5) * line * mix(.12, .2, bold) * smoothstep(4., 26., deep) * (1. - .62 * names);
  // small bubbles rising inside it, only their upper rim catching the light
  for (int i = 0; i < 8; i++) {
    float k = float(i) + 40., life = fract(uT * (.03 + .03 * hash(k)) + hash(k + 5.));
    vec2 c = vec2(W * (.42 + .5 * hash(k + 9.)) + 8. * sin(uT * .8 + k), H * (1.04 - 1.1 * life));
    float r = 4. + 9. * hash(k + 2.), q = length(p - c), t = dot((p - c) / max(q, 1.), vec2(-.5, -.8)) * .5 + .5;
    col += mix(tint, vec3(1.), .5) * (exp(-pow((q - r) / 1.3, 2.)) * t * .3 + (1. - smoothstep(0., r, q)) * .05) * smoothstep(6., 40., deep) * smoothstep(0., .1, life) * (1. - smoothstep(.85, 1., life)) * (1. - .4 * names);
  }
  a *= min(1., body + rim * .2 + line * .04);
  // and a breath of the same colour outside, so it glows onto the lyrics' ground
  float out_ = .16 * exp(-max(d, 0.) / 38.) * (1. - smoothstep(1., -1., d)) * smoothstep(0., 60., p.x);
  gl_FragColor = vec4(col * a + tint * out_ * .7, a + out_ * .7);
}`
const vec = (h: string) => parseHex(h).map((x) => x / 255)

export default function WheelJelly({ palette, still, reduced }: { palette: Palette; still: boolean; reduced: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const colours = useRef(palette)
  colours.current = palette
  const redraw = useRef(() => {})

  useEffect(() => {
    const c = canvas.current!
    const gl = c.getContext('webgl', { antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' })
    const prog = gl?.createProgram()
    if (gl && prog) {
      gl.getExtension('OES_standard_derivatives')
      for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'], [gl.FRAGMENT_SHADER, FRAG]] as const) {
        const s = gl.createShader(type)!
        gl.shaderSource(s, src)
        gl.compileShader(s)
        gl.attachShader(prog, s)
      }
      gl.bindAttribLocation(prog, 0, 'p')
      gl.linkProgram(prog)
    }
    if (!gl || !prog || !gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      root.current?.setAttribute('data-plain', '')
      return
    }
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const U = Object.fromEntries(['uRes', 'uK', 'uT', 'uBeat', 'uBase', 'uA', 'uB'].map((n) => [n, gl.getUniformLocation(prog, n)]))
    let raf = 0, last = performance.now(), push = 0, t = 20
    const now = () => { const p = colours.current; return [p.base, p.vivid, p.vivid2].map(vec) }
    const live = now()
    const draw = () => {
      gl.uniform2f(U.uRes, c.width, c.height)
      gl.uniform1f(U.uK, c.height / Math.max(1, c.clientHeight))
      gl.uniform1f(U.uT, t)
      gl.uniform1f(U.uBeat, push)
      ;[U.uBase, U.uA, U.uB].forEach((l, i) => gl.uniform3fv(l, live[i]))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const fit = () => {
      const k = Math.min(devicePixelRatio || 1, 1.5)
      c.width = Math.max(1, Math.round(c.clientWidth * k))
      c.height = Math.max(1, Math.round(c.clientHeight * k))
      gl.viewport(0, 0, c.width, c.height)
      draw()
    }
    const frame = (at: number) => {
      raf = requestAnimationFrame(frame)
      if (!frameDue(at, last, IDLE_FPS)) return // slow and soft: 30 a second looks the same
      const dt = Math.min(0.1, (at - last) / 1000)
      last = at
      t += dt
      // the beat swells in and sinks back like something soft, not like a flash
      tickBeat()
      push += (beat.pulse - push) * (1 - Math.exp(-dt / (beat.pulse > push ? 0.07 : 0.28)))
      now().forEach((v, i) => v.forEach((x, j) => { live[i][j] += (x - live[i][j]) * Math.min(1, dt * 2.5) }))
      draw()
    }
    redraw.current = () => { if (still) { now().forEach((v, i) => { live[i] = v }); draw() } }
    fit()
    addEventListener('resize', fit)
    if (!still) raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', fit)
      redraw.current = () => {}
      // a dev-mode remount keeps the same canvas, and a lost context cannot be revived
      window.setTimeout(() => { if (!c.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext() }, 0)
    }
  }, [still])
  useEffect(() => redraw.current(), [palette])

  return (
    <motion.div ref={root} className="wheel-jelly" aria-hidden="true" initial={reduced ? { opacity: 0 } : { opacity: 0, x: 220 }} animate={{ opacity: 1, x: 0 }} exit={reduced ? { opacity: 0 } : { opacity: 0, x: 260, transition: { duration: 0.3, ease: 'easeIn' } }} transition={reduced ? { duration: 0.12 } : { type: 'spring', stiffness: 170, damping: 21, opacity: { duration: 0.2 } }}>
      <canvas ref={canvas} />
    </motion.div>
  )
}
