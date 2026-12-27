import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { usePointerPan } from '@/ui/CursorTrail'
import AuroraTrail from './AuroraTrail'
import { parseHex } from '@/core/palette'
import GlScene from '@/ui/GlScene'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import './aurora.css'

/**
 * Aurora over the Grand Tetons. One uncut night photograph (NPS / Bill Bjornstad, public domain)
 * pans gently with the mouse. Slow aurora curtains are drawn over its sky only (masked at the
 * ridge, inside the same moving frame, so there is never a seam) and drift through greens, teals,
 * violets and pinks over a few minutes. A soft ribbon of light trails the cursor.
 * The aurora is deliberately calm: it does not react to the beat.
 */
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform float uStill;
uniform vec3 uTintA; uniform vec3 uTintB;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=.5; } return v; }

// four real aurora colourings, blended slowly: green, teal-violet, pink-red, blue-cyan
vec3 pick(int i, vec3 a, vec3 b, vec3 c, vec3 d){ return i==0?a:i==1?b:i==2?c:d; }
void pal(float x, out vec3 h, out vec3 m, out vec3 t){
  float f = fract(x) * 4.; int i = int(floor(f)); int n = i == 3 ? 0 : i + 1; float k = smoothstep(0., 1., fract(f));
  vec3 H0=vec3(.22,.95,.6), H1=vec3(.2,.9,.85), H2=vec3(.95,.35,.6), H3=vec3(.3,.7,1.);
  vec3 M0=vec3(.15,.78,.72), M1=vec3(.35,.55,.95), M2=vec3(.85,.3,.75), M3=vec3(.25,.9,.8);
  vec3 T0=vec3(.62,.3,.9), T1=vec3(.8,.35,.85), T2=vec3(.55,.25,.9), T3=vec3(.4,.35,.95);
  h = mix(pick(i,H0,H1,H2,H3), pick(n,H0,H1,H2,H3), k);
  m = mix(pick(i,M0,M1,M2,M3), pick(n,M0,M1,M2,M3), k);
  t = mix(pick(i,T0,T1,T2,T3), pick(n,T0,T1,T2,T3), k);
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes; float asp = uRes.x / uRes.y;
  vec2 p = vec2((uv.x - .5) * asp, uv.y);
  float t = uTime * .07 * uStill;   // slow, continuous drift
  vec3 col = vec3(0.);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    // each curtain folds back on itself and sways as it drifts across the sky
    float sway = .16*sin(p.x*2.6 + uTime*.32*uStill + fi*1.7);
    float wx = p.x * (.75 + fi*.12) + .38*sin(p.x*.9 + t*(1.3 + fi*.4) + fi*2.1) + .28*fbm(vec2(p.x*.6 + fi*4., t*.8)) + sway;
    float hem = .34 + fi*.075 + .09*sin(wx*1.8 + t*1.1 + fi) + .06*fbm(vec2(wx*1.8 + fi, t*.6)) + .4*sway*.25;
    float h = uv.y - hem;
    float corona = fi > 2.5 ? 1. : 0.;   // the 4th layer is a faint, high, soft veil
    float rise = smoothstep(-.025, .03, h);
    // tall rays fading upward, with a bright lower hem and dark gaps between curtains
    float fade = exp(-max(h, 0.) * mix(3.4 + fi*.7, 1.8, corona));
    float hemGlow = exp(-pow(abs(h) * 20., 1.3)) * mix(.75, .25, corona);
    float along = smoothstep(.38, .66, fbm(vec2(wx*1.3 + fi*9., t*1.4)));
    float lean = h * .5;
    float rays = .22 + .5*noise(vec2(wx*30. + fi*13. + lean, t*3. + h*1.5)) + .3*noise(vec2(wx*80. + fi*5. + lean*2., t*2.));
    rays = mix(rays, .7, corona);
    // a slow brightening that travels along the ribbon
    float run = smoothstep(.55, 1., sin(wx*1.7 - uTime*.14*uStill + fi*2.3) * .5 + .5);
    float body = (rise*fade*rays + hemGlow) * along * (1. + .4*run);
    vec3 hemCol, midCol, topCol;
    float ph = fi < .5 ? 0. : fi < 1.5 ? .5 : fi < 2.5 ? .26 : .75;   // green, pink, teal, violet at once
    pal(uTime * .02 + ph + wx * .03, hemCol, midCol, topCol);
    hemCol = mix(hemCol, uTintA, .08); topCol = mix(topCol, uTintB, .15);
    vec3 c = mix(hemCol, midCol, smoothstep(0., .1, h));
    c = mix(c, topCol, smoothstep(.12, .4, h));
    col += c * body * mix(.85 - fi*.15, .2, corona);
  }
  // hue-preserving roll-off: compress by the brightest channel so overlapping curtains stay coloured
  // and never wash out to a white band when blended over the photo; dithered so gradients never band
  float lum = dot(col, vec3(.3, .55, .15));
  col = max(mix(vec3(lum), col, 1.6), 0.);
  float m = max(max(col.r, col.g), max(col.b, 1e-4));
  col *= (1. - exp(-m * 1.5)) * .82 / m;
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`

const TRAIL = ['#7dffc8', '#9d8bff', '#ff8fd0']
const toVec = (h: string) => parseHex(h).map((x) => x / 255)

// the same colour journey as pal() in the shader (hem and top colours), for the glow on the snow
const HEM = [[.22, .95, .6], [.2, .9, .85], [.95, .35, .6], [.3, .7, 1]]
const TOP = [[.62, .3, .9], [.8, .35, .85], [.55, .25, .9], [.4, .35, .95]]
function journey(x: number, set: number[][]): string {
  const f = (x - Math.floor(x)) * 4
  const i = Math.floor(f)
  const k = f - i
  const e = k * k * (3 - 2 * k)
  const a = set[i]
  const b = set[(i + 1) % 4]
  return `rgb(${a.map((v, n) => Math.round((v + (b[n] - v) * e) * 255)).join(' ')})`
}

export default function Aurora({ lyrics, settings, palette, reduced }: StyleProps) {
  const active = useActiveIndex(lyrics.lines)
  const root = useRef<HTMLDivElement>(null)
  usePointerPan(root, reduced)

  // the sky's colour, a couple of times a second: the snow and the words follow it
  useEffect(() => {
    const t0 = performance.now()
    const set = () => {
      const x = ((performance.now() - t0) / 1000) * 0.02
      root.current?.style.setProperty('--ag1', journey(x, HEM))
      root.current?.style.setProperty('--ag2', journey(x + 0.37, TOP))
    }
    set()
    const id = window.setInterval(set, 500)
    return () => clearInterval(id)
  }, [])

  useFrame((t) => {
    const r = root.current
    if (!r) return
    const words = r.querySelectorAll<HTMLElement>(`.aurora-line[data-line="${active}"] .aw`)
    lyrics.lines[active]?.words.forEach((w, j) => words[j]?.classList.toggle('on', t >= w.start))
  })

  const line = lyrics.lines[active]
  return (
    <div ref={root} className={`aurora aurora-photo ${settings.font === 'bricolage' ? 'aur-display' : ''} ${reduced ? 'reduced' : ''}`} style={baseVars(settings, palette)}>
      {/* one picture, one transform: the sky, the aurora and the mountains always move together */}
      <div className="ap-pan" aria-hidden="true">
        <div className="ap-photo" />
        <div className="ap-lights">
          <GlScene frag={FRAG} scale={0.55} uniforms={() => ({ uStill: reduced ? 0.15 : settings.motion, uTintA: toVec(palette.vivid2), uTintB: toVec(palette.vivid) })} />
        </div>
        <div className="ap-snowglow" />
      </div>
      <AuroraTrail colors={TRAIL} reduced={reduced} />
      <div className="aurora-text">
        <AnimatePresence mode="popLayout" initial={false}>
          {line && (
            <motion.p
              key={active}
              data-line={active}
              dir="auto"
              className="aurora-line"
              initial={{ opacity: 0, y: reduced ? 0 : 16, filter: reduced ? 'none' : 'blur(12px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={reduced ? { opacity: 0, transition: { duration: 0.5 } } : { opacity: 0, y: -70, scaleY: 1.18, filter: 'blur(16px) brightness(1.7)', transition: { duration: 1.5, ease: [0.3, 0, 0.4, 1] } }}
              transition={{ duration: 1.2 * settings.motion ** -1, ease: [0.22, 1, 0.36, 1] }}
            >
              {line.words.map((w, j) => (
                <span key={j} className="aw" style={{ '--j': j } as React.CSSProperties}>{w.text}{w.sp === false ? '' : ' '}</span>
              ))}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
      <p className="ap-credit">Grand Teton · NPS / Bill Bjornstad · cursor ribbon after React Bits</p>
    </div>
  )
}
