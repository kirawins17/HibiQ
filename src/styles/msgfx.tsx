import { useEffect, useRef } from 'react'
import { lowPower } from '@/core/screen'
import { edgeFx } from '@/ui/edgeBus'
import { VARIANTS, type ScreenFx } from './msglex'
import { Stage, albumPal, mulberry, type Env, type Run } from './msgfx/kit'
import { balloons, bubbles, confetti, hearts, money, petals } from './msgfx/party'
import { fireworks, glitter, lasers, neon, shockwave, spotlight } from './msgfx/light'
import { galaxy, lightning, meteors, rain, snow } from './msgfx/sky'

/**
 * Full-screen message effects on one canvas. Everything is sprite based (lights, hearts, paper,
 * balloons are painted once and cached) so a frame is a few hundred drawImage calls, cheap on an
 * integrated GPU. Each effect is a function of (time, seeded randomness); `variant` picks the
 * palette (variant % 4, where 3 is drawn from the album) and the layout (the rest), so the same
 * effect looks different each time. Effects also reach the conversation through the Stage: they
 * shove, light, flash and coat the real bubbles with CSS properties, and flash the edge light.
 */
const PAL: Record<ScreenFx, string[][]> = {
  hearts: [['#ff3b5c', '#ff7a93', '#ff2d55'], ['#ff5fa2', '#c86bff', '#ff9ac8'], ['#ff6b6b', '#ffb36b', '#ff4d6d']],
  confetti: [['#ff453a', '#ffd60a', '#32d74b', '#0a84ff', '#bf5af2', '#ff9f0a'], ['#ff6bd6', '#6be3ff', '#fff36b', '#a06bff'], ['#ffd60a', '#ffffff', '#f5c542', '#ff9f0a']],
  balloons: [['#ff453a', '#ffd60a', '#32d74b', '#0a84ff', '#bf5af2'], ['#ff7ab6', '#ffb3d9', '#b388ff', '#7ad7ff'], ['#ffd60a', '#ff9f0a', '#ff6b35', '#ffe58a']],
  fireworks: [['#ff6b4a', '#ffd166', '#ffffff', '#ff3b7f'], ['#5ec8ff', '#9d7bff', '#ffffff', '#62ffd8'], ['#ff5fa2', '#ffd166', '#7cffb2', '#7a9bff']],
  lasers: [['#ff2bd6', '#00f0ff', '#9d4dff'], ['#39ff88', '#00d4ff', '#c8ff3a'], ['#ff3b30', '#ff9f0a', '#ffd60a']],
  spotlight: [['#fff1cc'], ['#cfe6ff'], ['#ffd6ec']],
  neon: [['#ff2bd6', '#00f0ff', '#ffe14d'], ['#39ff88', '#ffe600', '#00d4ff'], ['#ff5a36', '#ffd60a', '#ff2bd6']],
  meteors: [['#bcd4ff', '#ffe2b8', '#a98bff'], ['#7fe8ff', '#ffffff', '#5e8bff'], ['#ffb4d9', '#ffd9a0', '#c9a6ff']],
  galaxy: [['#b26bff', '#4d7bff', '#ff6bc8'], ['#4dd6ff', '#7a5cff', '#ffd27a'], ['#ff7a59', '#ff4d9e', '#ffd166']],
  rain: [['#7fa8ff'], ['#9fd0ff'], ['#c2a8ff']],
  snow: [['#dff0ff'], ['#ffffff'], ['#e8e0ff']],
  lightning: [['#cfe0ff', '#9d7bff'], ['#bde8ff', '#ffffff'], ['#d9c2ff', '#7fb2ff']],
  money: [['#3fae6a', '#ffd34d'], ['#2f9e8f', '#ffe08a'], ['#5bbf5a', '#ffc94d']],
  petals: [['#ffc1d6', '#ff9ec0', '#fff0f5'], ['#d6143c', '#ff3355', '#9e0a2a'], ['#ffd1e8', '#ffffff', '#ffb3c7']],
  bubbles: [['#9fe6ff', '#ff9ee8', '#fff3a8'], ['#a8ffdf', '#9fb8ff', '#ffffff'], ['#ffc2a8', '#ff9ee8', '#c2a8ff']],
  glitter: [['#ffd76b', '#ff9ee8', '#9fe6ff'], ['#c9a6ff', '#ffffff', '#7fe8ff'], ['#ff6b9e', '#ffd166', '#ffffff']],
  shockwave: [['#7fe8ff', '#ff5fa2'], ['#ffd166', '#ff6b4a'], ['#b26bff', '#4dffd2']],
}
// spotlight and the weather keep their natural colours; everything else can wear the album's
const KEEP = new Set<ScreenFx>(['spotlight', 'rain', 'snow', 'money'])

const make: Record<ScreenFx, (e: Env) => Run> = { confetti, hearts, balloons, fireworks, lasers, spotlight, neon, meteors, galaxy, rain, snow, lightning, money, petals, bubbles, glitter, shockwave }

/** crisp paper and solid things get extra resolution; soft light does not need it */
const SHARP = new Set<ScreenFx>(['confetti', 'hearts', 'balloons', 'money', 'petals', 'snow', 'rain'])
/** solid things may cross in front of the thread a little; light and weather always pass behind it */
const SOLID = new Set<ScreenFx>(['confetti', 'hearts', 'balloons', 'money', 'petals', 'bubbles'])

/** the palette for a look: variant % 4 picks one of three, or the album's own at 3 */
function paletteFor(fx: ScreenFx, v: number, album: [string, string]) {
  const k = v % 4
  return k === 3 && !KEEP.has(fx) ? albumPal(album[0], album[1]) : PAL[fx][k % 3]
}

/** a full-screen canvas that plays one effect each time `id` changes */
export function ScreenEffect({ fx, id, variant, reduced, album }: { fx: ScreenFx | null; id: number; variant: number; reduced: boolean; album: [string, string] }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage | null>(null)
  const albumRef = useRef(album)
  albumRef.current = album
  // the stage outlives single effects so a coat of rain can dry while the next effect plays
  useEffect(() => {
    edgeFx.live++
    return () => {
      edgeFx.live--
      stage.current?.clear()
    }
  }, [])
  useEffect(() => {
    const c = cv.current
    if (!c || !fx || reduced) return
    const g = c.getContext('2d')
    if (!g) return
    const st = (stage.current ??= new Stage(c))
    const low = lowPower()
    const dpr = !low && SHARP.has(fx) ? Math.min(devicePixelRatio || 1, 1.5) : 1
    const W = c.clientWidth || innerWidth, H = c.clientHeight || innerHeight
    c.width = Math.round(W * dpr)
    c.height = Math.round(H * dpr)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    st.lite = low
    st.W = W
    st.H = H
    st.begin(0)
    const colW = Math.min(760, W - 32)
    const v = ((variant % VARIANTS[fx]) + VARIANTS[fx]) % VARIANTS[fx]
    const run = make[fx]({ W, H, dpr, q: low ? 0.5 : 1, st, r: mulberry(id * 7919 + v * 104729 + 1), pal: paletteFor(fx, v, albumRef.current), layout: Math.floor(v / 4), col: { l: (W - colW) / 2, r: (W + colW) / 2 } })
    c.style.mixBlendMode = run.blend
    let raf = 0, last = performance.now()
    const t0 = last
    let drawn = true
    const wipe = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, c.width, c.height); g.setTransform(dpr, 0, 0, dpr, 0, 0) }
    const tick = (now: number) => {
      const t = (now - t0) / 1000
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      st.begin(t)
      if (t < run.dur) { run.frame(g, t, dt); st.knockout(g, SOLID.has(fx) ? 0.75 : 1) }
      else if (drawn) { drawn = false; wipe() }
      // after the effect the bubbles settle and coats fade before the loop stops
      const busy = st.end(dt)
      if (t < run.dur || (busy && t < run.dur + 14)) raf = requestAnimationFrame(tick)
      else st.idle()
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      wipe()
      c.style.mixBlendMode = ''
    }
  }, [fx, id, variant, reduced])
  useEffect(() => { if (reduced) stage.current?.clear() }, [reduced])
  return <canvas ref={cv} className="imsg-fx" aria-hidden="true" />
}
