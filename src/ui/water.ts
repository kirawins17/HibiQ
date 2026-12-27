/**
 * The top bar's water. A pill of it with one drop that sits under the open section: pick another and
 * the drop stretches across, breaks into droplets on a long jump and runs back together with a ripple.
 * The pointer lifts the surface, a press sends a wave along it, and it stirs with the music.
 * 3.9: the bottom bar has a thinner coat of the same water (no drop): a press ripples it, it stirs
 * while music plays and settles, then sleeps, when it pauses.
 *
 * Shader and drop physics after "Waterline" (Nimbus UI) by guglielmogiannattasio.it, pulled out of its
 * navbar so it can sit behind the app's own buttons, and tinted by the cover instead of sea blue.
 */
import { useEffect, useRef, useState, type RefObject } from 'react'
import { frameDue, IDLE_FPS } from '@/core/loops'
import { levels } from '@/core/audio'
import { parseHex } from '@/core/palette'

/** the canvas reaches this far past the pill, for shadows and ripples */
export const BLEED = 14
const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'
const FRAG = `precision highp float;
uniform vec2 uRes;uniform float uDpr;uniform float uTime;uniform vec4 uPill;uniform float uRad;
uniform vec4 uBlob[6];uniform float uSy[6];uniform vec4 uRip[6];uniform vec3 uMouse;uniform vec3 uTint;uniform float uAmb;
float sdRB(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float sdCap(vec2 p,vec4 B,float sy){p-=B.xy;p.y/=sy;p.x=max(abs(p.x)-B.z,0.);return(length(p)-B.w)*min(1.,sy);}
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float dropD(vec2 p){float d=1e4;for(int i=0;i<6;i++){if(uBlob[i].w>.5){d=smin(d,sdCap(p,uBlob[i],uSy[i]),13.);}}return d;}
float pillD(vec2 p){vec2 h=uPill.zw*.5;return sdRB(p-uPill.xy-h,h,uRad);}
float lens(float d,float w){float t=clamp(-d/w,0.,1.);return sqrt(1.-(1.-t)*(1.-t));}
float waves(vec2 p){float w=0.;
 for(int i=0;i<6;i++){vec4 R=uRip[i];if(R.w>0.){float x=length(p-R.xy)-R.z*240.;w+=R.w*exp(-R.z*1.7)*sin(x*.3)*exp(-x*x/700.);}}
 vec2 m=p-uMouse.xy;w+=uMouse.z*3.6*exp(-dot(m,m)/1000.);
 w+=uAmb*(sin(p.x*.05+uTime*1.2)*.45+sin(p.x*.13-uTime*.85+p.y*.2)*.25);return w;}
float H(vec2 p){float dp=pillD(p);return lens(dp,uRad*.72)*2.4+lens(dropD(p),11.)*7.5+waves(p)*smoothstep(0.,7.,-dp);}
float caus(vec2 p,float t){vec2 q=p;float c=0.;for(int i=0;i<3;i++){q+=vec2(sin(q.y*1.1+t),cos(q.x*1.3-t*.7))*.6;c+=1./(1.+16.*abs(sin(q.x)*sin(q.y)));}return c/3.;}
void main(){
 vec2 p=vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr;
 float dp=pillD(p);float dd=dropD(p);
 float h0=H(p);vec3 n=normalize(vec3(h0-H(p+vec2(1.,0.)),h0-H(p+vec2(0.,1.)),1.));
 vec3 V=vec3(0.,0.,1.);
 float spec=pow(max(dot(reflect(-normalize(vec3(-.45,-.8,.85)),n),V),0.),70.);
 float spec2=pow(max(dot(reflect(-normalize(vec3(.6,.75,.7)),n),V),0.),22.)*.3;
 float fres=clamp((1.-n.z)*4.,0.,1.);
 vec3 irid=mix(uTint,vec3(1.),.5+.5*cos(6.2831*(fres*.85+p.x*.006+uTime*.035)));
 float pm=smoothstep(1.,-1.,dp);float dm=smoothstep(1.,-1.,dd)*smoothstep(1.,-2.,dp);
 float sh=smoothstep(9.,-9.,dropD(p-vec2(0.,5.)))*(1.-dm)*pm*.3;
 vec3 c=uTint*.1*sh;float a=sh;
 float pa=clamp(pm*(fres*.5+spec*.9+spec2),0.,1.);
 c=mix(vec3(1.),irid,.5*fres)*pa+c*(1.-pa);a=pa+a*(1.-pa);
 float th=lens(dd,11.);
 float cs=caus((p+n.xy*th*18.)*.085,uTime*.9);
 vec3 tint=mix(uTint,vec3(1.),.22);
 float rim=dm*(1.-smoothstep(0.,8.,-dd));
 float cres=dm*smoothstep(.12,.55,dot(n.xy,normalize(vec2(.55,.85))))*smoothstep(0.,3.,-dd);
 float body=.5+.5*clamp(-n.y*3.,-1.,1.);
 float da=dm*(.30+.16*body);vec3 dc=mix(tint,vec3(1.),body*.35);
 float la=rim*.4;vec3 lc=uTint*.8;dc=lc*la+dc*da*(1.-la);da=la+da*(1.-la);
 la=clamp(cres*.7+smoothstep(.6,1.,cs)*.28*th*dm,0.,1.);dc=vec3(1.)*la+dc*(1.-la);da=la+da*(1.-la);
 la=clamp(dm*(spec*1.2+spec2*.5),0.,1.);dc=vec3(1.)*la+dc*(1.-la);da=la+da*(1.-la);
 la=dm*smoothstep(-2.,0.,dd)*.4;dc=mix(vec3(1.),irid,.35)*la+dc*(1.-la);da=la+da*(1.-la);
 c=dc+c*(1.-da);a=da+a*(1.-da);
 gl_FragColor=vec4(c,a);
}`
const UNIFORMS = ['uRes', 'uDpr', 'uTime', 'uPill', 'uRad', 'uBlob', 'uSy', 'uRip', 'uMouse', 'uTint', 'uAmb'] as const
type GL = { gl: WebGLRenderingContext; u: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null> }

function initGL(canvas: HTMLCanvasElement): GL | null {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power' })
  if (!gl) return null
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null
  }
  const vs = make(gl.VERTEX_SHADER, VERT)
  const fs = make(gl.FRAGMENT_SHADER, FRAG)
  if (!vs || !fs) return null
  const p = gl.createProgram()!
  gl.attachShader(p, vs)
  gl.attachShader(p, fs)
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null
  gl.useProgram(p)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(p, 'a')
  gl.enableVertexAttribArray(loc)
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  return { gl, u: Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(p, n)])) as GL['u'] }
}

interface Body { x: number; v: number }
interface Droplet { x: number; y: number; vx: number; vy: number; r: number; k: number }
/** Where the drop is going: centre, half-length of its straight part, radius. */
export interface Target { x: number; cy: number; q: number; r: number }

/** The drop itself, apart from any drawing: two bodies on springs, the one nearer the goal leading. */
export class Drop {
  a: Body = { x: 0, v: 0 }
  b: Body = { x: 0, v: 0 }
  lead: 0 | 1 = 0
  lagUntil = 0
  q = 0
  /** 0 when no section is open, 1 when the drop is full size */
  size = 0
  shown = false
  squash = { s: 1, v: 0 }
  droplets: Droplet[] = []
  ripples: { x: number; y: number; age: number; amp: number }[] = []
  t: Target = { x: 0, cy: 0, q: 0, r: 22 }
  w = 0
  moving = false
  split = false

  /** null: no section is open, the drop sinks away where it is */
  aim(t: Target | null, now: number, still: boolean) {
    this.shown = !!t
    if (!t) return
    const fresh = this.size < 0.05
    if (fresh || still) {
      this.a = { x: t.x, v: 0 }
      this.b = { x: t.x, v: 0 }
      this.q = t.q
      this.moving = false
    } else if (Math.abs(t.x - this.t.x) > 0.5) {
      this.lead = Math.abs(t.x - this.a.x) <= Math.abs(t.x - this.b.x) ? 0 : 1
      this.lagUntil = now + 70
      this.moving = true
      this.split = false
    }
    this.t = t
  }

  step(dt: number, now: number, still: boolean) {
    const T = this.t
    this.size += ((this.shown ? 1 : 0) - this.size) * Math.min(1, dt * 11)
    this.q += (T.q - this.q) * Math.min(1, dt * 12)
    const bodies = [this.a, this.b]
    let rest = true
    if (still) {
      this.a = { x: T.x, v: 0 }
      this.b = { x: T.x, v: 0 }
      this.size = this.shown ? 1 : 0
      this.squash.s = 1
      this.droplets = []
    } else {
      bodies.forEach((B, i) => {
        const lead = i === this.lead
        B.v += ((lead ? 210 : 72) * (T.x - B.x) - (lead ? 25 : 13) * B.v) * dt * (!lead && now < this.lagUntil ? 0.08 : 1)
        B.x += B.v * dt
        // the pill's ends: it squashes against them
        const lo = BLEED + this.q + T.r + 1, hi = BLEED + this.w - this.q - T.r - 1
        if (hi > lo && (B.x < lo || B.x > hi)) {
          this.squash.v -= Math.min(Math.abs(B.v), 900) * 0.0016
          B.x = Math.max(lo, Math.min(hi, B.x))
          B.v *= -0.25
        }
        if (Math.abs(T.x - B.x) > 0.3 || Math.abs(B.v) > 3) rest = false
      })
      const sq = 1 - 0.2 * Math.min(Math.abs(bodies[this.lead].v) / 1500, 1)
      this.squash.v += (280 * (sq - this.squash.s) - 9 * this.squash.v) * dt
      this.squash.s += this.squash.v * dt
      if (Math.abs(this.squash.s - 1) > 0.002 || Math.abs(this.squash.v) > 0.02) rest = false
      // stretched too far: the neck breaks into droplets
      const sep = Math.abs(this.a.x - this.b.x)
      const r = T.r * (1 - 0.3 * Math.min(sep / (2 * (T.q + T.r) || 1), 1))
      if (!this.split && this.moving && sep - 2 * T.q - 2 * r > -6) {
        this.split = true
        const tail = bodies[1 - this.lead], head = bodies[this.lead]
        for (const [j, at] of [0.3, 0.5, 0.72].entries())
          this.droplets.push({ x: tail.x + (head.x - tail.x) * at + (Math.random() - 0.5) * 6, y: T.cy + (Math.random() - 0.5) * 10, vx: (tail.v + head.v) * 0.45, vy: (Math.random() - 0.5) * 60, r: 5 + Math.random() * 3 - j * 0.5, k: 70 + Math.random() * 90 })
      }
      this.droplets = this.droplets.filter((d) => {
        d.vx += (d.k * (T.x - d.x) - 9 * d.vx) * dt
        d.vy += (90 * (T.cy - d.y) - 7 * d.vy) * dt
        d.x = Math.max(BLEED + 6 + d.r, Math.min(BLEED + this.w - 6 - d.r, d.x + d.vx * dt))
        d.y = Math.max(T.cy - T.r + d.r, Math.min(T.cy + T.r - d.r, d.y + d.vy * dt))
        if (Math.abs(T.x - d.x) < T.q + T.r * 0.5) d.r -= dt * 26
        return d.r > 0.6
      })
      if (this.droplets.length) rest = false
    }
    if (this.moving && rest) {
      this.moving = false
      if (!still) this.ripple(T.x, T.cy, this.split ? 1.2 : 0.7)
    }
    this.ripples.forEach((p) => (p.age += dt))
    this.ripples = this.ripples.filter((p) => p.age < 2.4)
  }

  ripple(x: number, y: number, amp: number) {
    this.ripples.push({ x, y, age: 0, amp })
    if (this.ripples.length > 6) this.ripples.shift()
  }
  get busy() {
    return this.moving || this.droplets.length > 0 || this.ripples.length > 0 || Math.abs((this.shown ? 1 : 0) - this.size) > 0.01
  }
}

const ACTIVE = '.dock-btn.on, .dock-btn[aria-expanded="true"]'

export interface WaterOpts {
  /** the element the drop sits under; none: no drop (the bottom bar) */
  active?: string
  /** corner radius in px; default: a full pill */
  radius?: number
  /** how strongly the surface swells and ripples (1: the top bar) */
  depth?: number
  /** stir only while this is true (music playing); without it the top bar's swell never stops */
  stirring?: () => boolean
  /** changes when `stirring` may have changed, so a sleeping surface wakes */
  wake?: unknown
  /** changes when the element itself comes or goes (a bar that renders nothing without a song) */
  mount?: unknown
}

/** Draws the water into `canvas`, behind the buttons of `nav`. Returns whether WebGL is there at all. */
export function useWater(nav: RefObject<HTMLElement | null>, canvas: RefObject<HTMLCanvasElement | null>, calm: boolean, opts: WaterOpts = {}): boolean {
  const [ok, setOk] = useState(true)
  const calmRef = useRef(calm)
  calmRef.current = calm
  const optsRef = useRef(opts)
  optsRef.current = opts
  const wakeRef = useRef<() => void>(() => {})
  const gl = useRef<WebGLRenderingContext | null>(null)
  useEffect(() => wakeRef.current(), [opts.wake])
  useEffect(() => {
    const el = nav.current, cv = canvas.current
    const app = el?.closest<HTMLElement>('.app')
    if (!el || !cv || !app) return
    let glc = initGL(cv)
    if (!glc) return setOk(false)
    gl.current = glc.gl
    const drop = new Drop()
    const mouse = { x: 0, y: 0, s: 0, on: false, moved: false }
    const tint = [1, 0.2, 0.2]
    let goal = [...tint]
    let raf = 0, last = 0, time = 0, drawn = 0, hiddenAt = 0
    let dirty = true // the size changed: one new frame even when nothing moves
    let shape = ''
    const box = { w: el.offsetWidth, h: el.offsetHeight }
    const calmQuery = matchMedia('(prefers-reduced-motion: reduce)')
    const still = () => calmRef.current || app.classList.contains('reduced') || calmQuery.matches
    const depth = () => optsRef.current.depth ?? 1
    const stirs = () => !still() && (optsRef.current.stirring?.() ?? true)
    // how stirred the surface is: rises while music plays, eases to flat when it pauses
    let amb = 0
    const hidden = () => document.visibilityState !== 'visible' || app.classList.contains('idle')

    const draw = () => {
      if (!glc) return
      const { gl: g, u } = glc
      const T = drop.t
      const s = drop.size
      const thin = Math.min(Math.abs(drop.a.x - drop.b.x) / (2 * (drop.q + T.r) || 1), 1)
      const [head, tail] = drop.lead === 0 ? [drop.a, drop.b] : [drop.b, drop.a]
      g.viewport(0, 0, g.drawingBufferWidth, g.drawingBufferHeight)
      // the bar's size as measure() last read it: reading layout on every frame forced a style pass each time
      const { w: ew, h: eh } = box
      g.uniform2f(u.uRes, ew + BLEED * 2, eh + BLEED * 2)
      g.uniform1f(u.uDpr, cv.width / (ew + BLEED * 2))
      g.uniform1f(u.uTime, time)
      g.uniform4f(u.uPill, BLEED, BLEED, ew, eh)
      g.uniform1f(u.uRad, Math.min(eh / 2, optsRef.current.radius ?? eh / 2))
      const blobs = new Float32Array(24)
      if (s > 0.03) blobs.set([head.x, T.cy, drop.q * (1 - 0.25 * thin) * s, T.r * (1 - 0.12 * thin) * s, tail.x, T.cy, drop.q * (1 - 0.8 * thin) * s, T.r * (1 - 0.5 * thin) * s])
      const sy = new Float32Array(6).fill(1)
      sy[0] = sy[1] = drop.squash.s
      drop.droplets.slice(0, 4).forEach((d, i) => blobs.set([d.x, d.y, 0, d.r], 8 + i * 4))
      g.uniform4fv(u.uBlob, blobs)
      g.uniform1fv(u.uSy, sy)
      const rips = new Float32Array(24)
      drop.ripples.slice(-6).forEach((p, i) => rips.set([p.x, p.y, p.age, p.amp], i * 4))
      g.uniform4fv(u.uRip, rips)
      g.uniform3f(u.uMouse, mouse.x, mouse.y, mouse.s)
      g.uniform3f(u.uTint, tint[0], tint[1], tint[2])
      g.uniform1f(u.uAmb, amb * depth())
      g.clearColor(0, 0, 0, 0)
      g.clear(g.COLOR_BUFFER_BIT)
      g.drawArrays(g.TRIANGLES, 0, 3)
    }
    const tick = (now: number) => {
      raf = 0
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      time += dt
      drop.step(dt, now, still())
      const lift = mouse.on && !still() ? depth() : 0
      mouse.s += (lift - mouse.s) * Math.min(1, dt * 7)
      const want = stirs() ? 0.8 + Math.min(1.6, levels.energy * 1.5 + levels.beat * 0.6) : 0
      amb = still() ? 0 : amb + (want - amb) * Math.min(1, dt * (want ? 6 : 2.6))
      const settling = amb > 0.01 && !stirs()
      let turning = false
      for (let i = 0; i < 3; i++) {
        tint[i] += (goal[i] - tint[i]) * Math.min(1, dt * 3)
        if (Math.abs(goal[i] - tint[i]) > 0.004) turning = true
      }
      // a pointer resting on the bar needs no new frames, only one that moves or a lift on its way
      const busy = drop.busy || mouse.moved || Math.abs(lift - mouse.s) > 0.01 || turning || settling
      // full rate while something moves; the calm swell needs half of it; nothing when all is still
      if (busy || dirty || (stirs() && frameDue(now, drawn, IDLE_FPS))) {
        draw()
        drawn = now
        mouse.moved = false
        dirty = false
      }
      if (hidden()) { if (!hiddenAt) hiddenAt = now } else hiddenAt = 0
      if (hiddenAt && now - hiddenAt > 700) return // faded out: stop until it comes back
      // a bar that stirs only with the music sleeps once it has settled
      if (busy || stirs()) raf = requestAnimationFrame(tick)
    }
    const run = () => {
      hiddenAt = 0
      if (raf || !glc) return
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }
    wakeRef.current = run
    const measure = () => {
      const sel = 'active' in optsRef.current ? optsRef.current.active : ACTIVE
      const on = sel ? el.querySelector<HTMLElement>(sel) : null
      drop.w = box.w = el.offsetWidth
      box.h = el.offsetHeight
      const r = (on?.offsetHeight ?? 44) / 2
      drop.aim(on ? { x: BLEED + on.offsetLeft + on.offsetWidth / 2, cy: BLEED + on.offsetTop + r, q: Math.max(0, on.offsetWidth / 2 - r), r } : null, performance.now(), still())
      // the bar is zoomed on large screens, so the canvas follows its real size
      const scale = Math.min(2.5, (window.devicePixelRatio || 1) * (el.getBoundingClientRect().width / el.offsetWidth || 1))
      const [W, H] = [el.offsetWidth + BLEED * 2, el.offsetHeight + BLEED * 2]
      const now = `${W}x${H}@${scale}:${on ? on.offsetLeft : -1}`
      if (now !== shape) (shape = now), (dirty = true)
      if (cv.width !== Math.round(W * scale) || cv.height !== Math.round(H * scale)) {
        cv.width = Math.round(W * scale)
        cv.height = Math.round(H * scale)
        cv.style.width = `${W}px`
        cv.style.height = `${H}px`
      }
      run()
    }
    const recolour = () => {
      const c = getComputedStyle(app).getPropertyValue('--accent').trim()
      if (/^#[0-9a-f]{6}$/i.test(c)) goal = parseHex(c).map((v) => v / 255)
      run()
    }
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      const z = r.width / el.offsetWidth || 1
      return { x: (e.clientX - r.left) / z + BLEED, y: (e.clientY - r.top) / z + BLEED }
    }
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') { Object.assign(mouse, at(e), { on: true, moved: true }); run() } }
    const leave = () => void (mouse.on = false)
    const down = (e: PointerEvent) => { if (!still()) { const p = at(e); drop.ripple(p.x, p.y, 0.8 * depth()); run() } }
    // a lost context keeps its canvas (preventDefault) so the browser can give it back: draw nothing
    // until it does, then build the program again on the same canvas
    const lost = (e: Event) => { e.preventDefault(); glc = null }
    const restored = () => {
      glc = initGL(cv)
      if (!glc) return setOk(false)
      gl.current = glc.gl
      dirty = true
      measure()
    }
    const inNav = new MutationObserver(measure)
    inNav.observe(el, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-expanded'], childList: true })
    const onApp = new MutationObserver(recolour)
    onApp.observe(app, { attributes: true, attributeFilter: ['class', 'style'] })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('pointerdown', down)
    cv.addEventListener('webglcontextlost', lost)
    cv.addEventListener('webglcontextrestored', restored)
    document.addEventListener('visibilitychange', run)
    recolour()
    goal.forEach((v, i) => (tint[i] = v))
    measure()
    return () => {
      cancelAnimationFrame(raf)
      inNav.disconnect()
      onApp.disconnect()
      ro.disconnect()
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
      el.removeEventListener('pointerdown', down)
      cv.removeEventListener('webglcontextlost', lost)
      cv.removeEventListener('webglcontextrestored', restored)
      document.removeEventListener('visibilitychange', run)
    }
  }, [nav, canvas, opts.mount])
  // free the GL context when the bar goes away for good (a page only gets a handful). Not in the effect
  // above: it re-runs on the same canvas, and a lost context cannot be used again.
  // The delay lets StrictMode's test remount (dev) keep the context.
  const here = useRef(false)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
      setTimeout(() => { if (!here.current) gl.current?.getExtension('WEBGL_lose_context')?.loseContext() }, 0)
    }
  }, [])
  return ok
}
