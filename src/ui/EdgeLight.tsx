import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject } from 'react'
import { audioKind } from '@/core/audio'
import { beat, tickBeat } from '@/core/beatClock'
import { clock } from '@/core/clock'
import { usePlayback } from '@/state/playback'
import { cornerRadius, edgePath, useScreen } from '@/core/screen'
import { cameraShape, useDisplay } from '@/core/hardware'
import { WAITING_GLOW, type Palette } from '@/core/palette'
import type { BorderSettings } from '@/state/settings'
import { edgeFx, edgeKick } from './edgeBus'
import { headAt, homeLinks, lightSize, links } from './edgeSnake'
import { IDLE_FPS, edgePace, frameDue } from '@/core/loops'
import './edge-light.css'

/**
 * Edge light that traces the display's real outline (corner radius, optional camera notch), built
 * like a neon tube: a wide bloom, the coloured tube and a white-hot core, each a bitmap drawn once
 * that masks a gradient. Only the gradients turn, plain transforms. With the chase animation the
 * gradients are gone: a chain of soft lights runs behind the masks, so only that stretch is lit.
 * The bloom also carries flashes from on-screen effects (edgeBus): a wash of colour plus a hot spot
 * nearest the burst. (Blurred full-screen SVGs,
 * repainted every frame, were the app's single biggest cost.) On resize the old mask stretches until
 * the new one is ready, so it never flickers.
 */
async function drawMask(d: string, w: number, h: number, th: number, layers: [width: number, blur: number, alpha: number][]) {
  const k = Math.min(devicePixelRatio || 1, 2)
  const c = document.createElement('canvas')
  c.width = Math.round(w * k)
  c.height = Math.round(h * k)
  const g = c.getContext('2d')
  if (!g) return null
  g.scale(k, k)
  g.lineJoin = 'round'
  const path = new Path2D(d)
  for (const [lw, blur, a] of layers) {
    g.filter = blur ? `blur(${th * blur * k}px)` : 'none'
    g.globalAlpha = a
    g.lineWidth = th * lw
    g.stroke(path)
  }
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r))
  c.width = c.height = 0
  if (!blob) return null
  const url = URL.createObjectURL(blob)
  const img = new Image()
  img.src = url
  await img.decode().catch(() => {})
  return url
}
const LIGHT: [number, number, number][] = [[7.5, 3, 0.42], [2.8, 1.1, 0.8], [1.2, 0.25, 1]]
const BLOOM: [number, number, number][] = [[18, 6, 0.62], [8, 3, 0.58]]
const CORE: [number, number, number][] = [[0.5, 0.12, 1]]
/** depth: light the tube throws into the room, a very wide soft falloff inward from the edge */
const DEPTH: [number, number, number][] = [[70, 16, 0.5], [30, 8, 0.35]]
/** beat ripples: up to two pairs of lights in flight, each pair one bar long */
const RIPPLES = 4
/** where a ripple is at progress p (0..1): fraction round the edge from the bottom, how bright, how big */
function rippleAt(p: number, big: number) {
  const rise = Math.min(1, p / 0.08)
  const land = p > 0.86 ? 1 + (p - 0.86) / 0.14 * 0.9 : 1 // brightens as the two meet at the top
  const out = p > 1 ? Math.max(0, 1 - (p - 1) / 0.12) : 1
  return { along: 0.5 * Math.min(1, p), alpha: rise * land * out * (0.55 + 0.45 * big), size: 0.75 + 0.35 * Math.min(1, p) }
}
const rgbOf = (c: string): [number, number, number] => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(c)
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 240, 235]
}

export default function EdgeLight({ b, palette, reduced, ring = false }: { b: BorderSettings; palette: Palette; reduced: boolean; /** the start page's chase: a longer red to orange snake that also lights the room, over an edge that glows faintly all the way round */ ring?: boolean }) {
  const s = useScreen()
  const hw = useDisplay()
  // a built-in Mac panel reports its real corner radius; otherwise the usual guess
  const r = b.shape === 'auto' && hw?.cornerRadius && s.edgeToEdge ? hw.cornerRadius : cornerRadius(b, s)
  const { w, h } = s
  const th = b.thickness
  const cam = useMemo(() => cameraShape(b, hw, { w, h }), [b, hw, w, h])
  const notchGeo = cam.kind === 'notch' ? { cx: cam.cx, w: cam.w, h: cam.h } : false
  const d = useMemo(() => edgePath(w, h, r, th / 2, notchGeo), [w, h, r, th, notchGeo && notchGeo.cx, notchGeo && notchGeo.w, notchGeo && notchGeo.h]) // eslint-disable-line react-hooks/exhaustive-deps
  const halo = useRef<SVGGElement | null>(null)
  const light = useRef<HTMLDivElement>(null)
  const bloom = useRef<HTMLDivElement>(null)
  const core = useRef<HTMLDivElement>(null)
  const depth = useRef<HTMLDivElement>(null)
  const path = useRef<SVGPathElement>(null)
  const props = useRef({ b, palette, reduced, w, h, ring })
  props.current = { b, palette, reduced, w, h, ring }
  const wordsApi = useRef<WordsApi>({ tps: [], len: 0 })
  const track = usePlayback((st) => st.track)

  // with no song there is no album to take colours from: red into orange while HibiQ looks for music
  const [ca, cb] = b.colorSource !== 'album' ? [b.colorA, b.colorB] : track ? [palette.vivid, palette.vivid2] : WAITING_GLOW

  const on = b.enabled
  useEffect(() => {
    if (!on) return
    let live = true
    let urls: (string | null)[] = []
    const t = window.setTimeout(() => {
      void Promise.all([drawMask(d, w, h, th, LIGHT), drawMask(d, w, h, th, BLOOM), drawMask(d, w, h, th, CORE), drawMask(d, w, h, th, DEPTH)]).then((u) => {
        urls = u
        if (!live) return u.forEach((x) => x && URL.revokeObjectURL(x))
        ;[light.current, bloom.current, core.current, depth.current].forEach((el, i) => {
          if (el && u[i]) el.style.maskImage = `url(${u[i]})`
        })
      })
    }, light.current?.style.maskImage ? 90 : 0)
    return () => {
      live = false
      clearTimeout(t)
      // the old mask stays up until the next one replaces it
      window.setTimeout(() => urls.forEach((x) => x && URL.revokeObjectURL(x)), 1500)
    }
  }, [d, w, h, th, on])

  useEffect(() => {
    if (!on) return
    let raf = 0
    let poll = 0
    let points: DOMPoint[] = []
    let forPath = ''
    let ang = 0
    let last = performance.now()
    let ran = 0
    let tint = ''
    let lastBeat = ''
    let onsets = 0
    let creep = 0
    let shift = 0
    const flights: { t0: number; dur: number; big: number; met: boolean }[] = []
    const frame = (now: number) => {
      raf = 0
      const { b, reduced } = props.current
      tickBeat()
      // hidden or minimised: stop (visibilitychange wakes it); nothing changing: look again in 250 ms;
      // slow drift with no sound: 30 fps; sound or an effect flash: every frame
      const pace = edgePace({ hidden: document.hidden, reduced, animation: b.animation, camBeat: b.camBeat, audioLive: audioKind() !== 'off', fxActive: edgeFx.level > 0.02 || flights.length > 0, playing: clock.isPlaying() })
      if (pace === 'stop') return
      if (pace === 'static') poll = window.setTimeout(() => { poll = 0; raf = requestAnimationFrame(frame) }, 250)
      else raf = requestAnimationFrame(frame)
      if (pace === 'idle' && !frameDue(now, ran, IDLE_FPS)) return
      ran = now
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const moving = !reduced && b.animation !== 'none'
      // colour flows round the tube: fast for chase and rainbow, a slow drift otherwise
      if (moving) ang += dt * (b.animation === 'chase' || b.colorSource === 'rainbow' ? 0.55 : 0.12) * b.speed
      let op = b.opacity
      let pulse = 0
      // a new beat: the song's own (beatClock), from its BPM lined up with the lyrics, or heard
      const fresh = beat.id !== lastBeat && beat.pulse > 0.5
      if (fresh) lastBeat = beat.id
      if (!reduced) {
        if (b.animation === 'breathe') op *= 0.6 + 0.4 * Math.sin(now / 1000 * 1.4 * b.speed)
        if (b.animation === 'beat' || b.animation === 'marquee') {
          pulse = beat.pulse
          op *= b.animation === 'marquee' ? 0.3 + 0.2 * pulse : 0.5 + 0.5 * pulse
          // every bar (every fourth heard onset) two lights leave the bottom and meet at the top a bar later
          if (b.animation === 'beat' && fresh && (audioKind() === 'off' ? beat.bar : onsets++ % 4 === 0) && flights.length < 2) {
            flights.push({ t0: now, dur: Math.max(1100, Math.min(3200, beat.period * 4)), big: beat.bar ? 1 : 0.7, met: false })
          }
        } else if (moving) pulse = beat.pulse * (edgeFx.live > 0 ? 0.5 : 0.3) // the other animations still breathe on the beat
      }
      // effect flashes: decay here so the edge settles even when the effect has stopped
      const fx = reduced ? 0 : Math.min(1.6, edgeFx.level)
      edgeFx.level *= Math.exp(-dt * 3.2)
      // the camera glow breathes with the beat like the edge does
      if (halo.current) {
        const cam = reduced || !b.camBeat ? 0 : beat.pulse
        halo.current.style.opacity = String(b.camIntensity * (0.75 + 0.25 * cam))
        halo.current.style.transform = `scale(${1 + cam * 0.12})`
      }
      const el = light.current
      if (!el) return
      const chase = !reduced && b.animation === 'chase'
      // tube, core and bloom. With Beat the layers stay lit for the ripples riding in them, and only
      // the colour band dims between beats
      const lit = (o: number, p: number) => [Math.min(1, o + fx * 0.3), Math.min(1, o * (0.85 + 0.15 * p) + fx * 0.5), Math.min(1, o * (chase ? 0.8 : 0.32 + 0.68 * p) + fx * 0.85)]
      const ripple = !reduced && b.animation === 'beat'
      const is = lit(op, pulse), top = ripple ? lit(b.opacity, 1) : is
      ;[el, core.current, bloom.current].forEach((x, i) => {
        if (!x) return
        x.style.opacity = String(top[i])
        const turn = x.querySelector<HTMLElement>(':scope > i')
        if (turn) {
          turn.style.transform = `rotate(${ang.toFixed(4)}rad)`
          turn.style.opacity = ripple ? (is[i] / Math.max(0.001, top[i])).toFixed(3) : ''
        }
      })
      // the room light swells a little with the beat and with effect flashes (opacity only)
      if (depth.current) depth.current.style.opacity = String(Math.min(1, (chase ? (props.current.ring ? op * 0.95 : 0) : op * (0.5 + 0.25 * pulse)) + fx * 0.25))
      const bl = bloom.current
      if (bl) {
        const wash = bl.querySelector('s'), spot = bl.querySelector('u')
        if (wash && spot) {
          const col = `${edgeFx.r},${edgeFx.g},${edgeFx.b}`
          if (col !== tint) {
            tint = col
            wash.style.background = `rgb(${col})`
            spot.style.background = `radial-gradient(closest-side, rgba(255,255,255,.95), rgba(${col},.9) 30%, rgba(${col},0))`
          }
          wash.style.opacity = (Math.min(1, fx) * 0.75).toFixed(3)
          spot.style.opacity = Math.min(1, fx).toFixed(3)
          const { w, h } = props.current
          spot.style.transform = `translate(${(edgeFx.x * w).toFixed(0)}px, ${(edgeFx.y * h).toFixed(0)}px) scale(${(0.6 + Math.min(1, fx) * 0.6).toFixed(3)})`
        }
      }
      const rippling = !reduced && b.animation === 'beat'
      if ((chase || rippling) && path.current && forPath !== path.current.getAttribute('d')) {
        forPath = path.current.getAttribute('d')!
        const len = path.current.getTotalLength()
        points = Array.from({ length: 240 }, (_, i) => path.current!.getPointAtLength((len * i) / 240))
      }
      const at240 = (f: number) => {
        const g = (((f % 1) + 1) % 1) * 240
        const p0 = points[Math.floor(g) % 240], p1 = points[Math.floor(g + 1) % 240], k = g % 1
        return [p0.x + (p1.x - p0.x) * k, p0.y + (p1.y - p0.y) * k]
      }
      if (rippling && points.length) {
        const { w, h } = props.current
        // the bottom middle, as a fraction of the way round from the path's start
        let f0 = 0, best = Infinity
        for (let i = 0; i < 240; i += 2) { const dd = Math.hypot(points[i].x - w / 2, points[i].y - h); if (dd < best) (best = dd), (f0 = i / 240) }
        const lights = [el, bl, core.current].map((x) => x ? [...x.querySelectorAll<HTMLElement>(':scope > b')] : [])
        for (let i = flights.length - 1; i >= 0; i--) {
          const fl = flights[i], p = (now - fl.t0) / fl.dur
          if (p >= 1 && !fl.met) {
            fl.met = true
            edgeKick(0.7 + 0.5 * fl.big, rgbOf(props.current.palette.vivid), 0.5, 0)
          }
          if (p > 1.12) flights.splice(i, 1)
        }
        for (let j = 0; j < RIPPLES; j++) {
          const fl = flights[j >> 1]
          const r = fl ? rippleAt((now - fl.t0) / fl.dur, fl.big) : null
          const [x, y] = r ? at240(f0 + (j & 1 ? -r.along : r.along)) : [0, 0]
          for (const layer of lights) {
            const n = layer[j]
            if (!n) continue
            n.style.opacity = r ? r.alpha.toFixed(3) : '0'
            if (r) n.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${r.size.toFixed(3)})`
          }
        }
      }
      // the words creep round and step forward on each beat
      const wd = wordsApi.current
      if (wd.tps.length && wd.len) {
        if (!reduced) shift = (shift + dt * 38 * b.speed * (1 + 4 * beat.pulse)) % wd.len
        wd.tps.forEach((tp, i) => tp.setAttribute('startOffset', (shift - (i & 1 ? wd.len : 0)).toFixed(1)))
      }
      if (chase && points.length) {
        // the head surges a little on each beat
        creep += dt * 0.045 * b.speed * beat.pulse
        const head = headAt(now / 1000, b.speed) + creep
        const at = (props.current.ring ? homeLinks : links).map(({ back, size }) => {
          const f = ((((head - back) % 1) + 1) % 1) * 240
          const p0 = points[Math.floor(f) % 240], p1 = points[Math.floor(f + 1) % 240], k = f % 1
          return `translate(${(p0.x + (p1.x - p0.x) * k).toFixed(1)}px, ${(p0.y + (p1.y - p0.y) * k).toFixed(1)}px) scale(${size.toFixed(3)})`
        })
        // the lights come first in each layer, head to tail
        for (const x of [el, bl, core.current, props.current.ring ? depth.current : null]) if (x) for (let i = 0; i < at.length; i++) (x.children[i] as HTMLElement).style.transform = at[i]
      }
    }
    const wake = () => { if (!raf && !poll && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame) } }
    document.addEventListener('visibilitychange', wake)
    raf = requestAnimationFrame(frame)
    return () => {
      document.removeEventListener('visibilitychange', wake)
      cancelAnimationFrame(raf)
      clearTimeout(poll)
    }
  }, [on])

  if (!b.enabled) return null
  const camGlow = cam.kind === 'notch'
    ? { cx: cam.cx, cy: cam.h, rx: cam.w * 0.62, ry: cam.h * 1.5 } // the notch itself has no pixels: light spills out from its edge
    : cam.kind === 'halo'
      ? { cx: cam.cx, cy: 0, rx: cam.w, ry: cam.h * 1.6 }
      : null
  const R = Math.hypot(w, h)
  const box = { width: R, height: R, left: (w - R) / 2, top: (h - R) / 2 }
  const rainbow = 'conic-gradient(#ff5c5c, #ffd65c, #5cff8a, #5cd6ff, #a15cff, #ff5c5c)'
  const spin: CSSProperties = { ...box, background: b.colorSource === 'rainbow' ? rainbow : `linear-gradient(90deg, ${ca}, color-mix(in oklab, ${ca}, ${cb}) 30%, ${cb} 50%, color-mix(in oklab, ${cb}, white 18%) 70%, ${ca})` }
  // the white-hot core keeps a whisper of the colour so it reads as neon, not as a white line
  const hot = (c: string) => `color-mix(in oklab, ${c} 32%, white)`
  const coreSpin: CSSProperties = { ...box, background: b.colorSource === 'rainbow' ? rainbow : `linear-gradient(90deg, ${hot(ca)}, ${hot(cb)}, ${hot(ca)})` }
  const chase = b.animation === 'chase' && !reduced
  const size = lightSize(w, h)
  /** the snake's links for one layer; heat is how white they burn */
  const snake = (heat: number) => (ring ? homeLinks : links).map((l, i) => {
    const c = b.colorSource === 'rainbow' ? `hsl(${Math.round(l.mix * 300)} 95% 66%)` : `color-mix(in oklab, ${ca}, ${cb} ${Math.round(l.mix * 100)}%)`
    return <b key={i} style={{ width: size, height: size, left: -size / 2, top: -size / 2, opacity: l.alpha, background: `radial-gradient(closest-side, color-mix(in oklab, ${c}, white ${Math.round(heat * (1 - l.mix * 0.7))}%) 22%, transparent)` }} />
  })
  /** after the snake's links, which the loop moves by their place in the layer */
  const under = chase && ring
  const wash = `radial-gradient(ellipse at 50% 50%, color-mix(in oklab, ${cb} 70%, transparent), ${ca})`
  const ripples = b.animation === 'beat' && !reduced
  /** the beat ripples for one layer: small round lights, hidden until a bar sends them */
  const rip = (heat: number) => ripples && Array.from({ length: RIPPLES }, (_, i) => {
    const sz = Math.round(size * 0.7)
    return <b key={`r${i}`} style={{ width: sz, height: sz, left: -sz / 2, top: -sz / 2, opacity: 0, background: `radial-gradient(closest-side, color-mix(in oklab, ${i & 1 ? cb : ca}, white ${heat}%) 18%, transparent)` }} />
  })
  const words = b.animation === 'marquee' && track
    ? `${(track.album && track.album !== track.title ? track.album : track.title).toUpperCase()}\u2002\u2022\u2002${track.artist.toUpperCase()}\u2002\u2022\u2002`
    : ''
  return (
    <div className="edge" aria-hidden="true" data-radius={r}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <path ref={path} d={d} fill="none" />
      </svg>
      {/* static album-colour wash under the tube: gives the edge depth without per-frame paint */}
      <div ref={depth} className="edge-light edge-depth" style={under ? undefined : { background: wash }}>{under && <>{snake(0)}<i className="edge-under" style={{ inset: 0, background: wash }} /></>}</div>
      <div ref={bloom} className="edge-light edge-bloom">{chase && snake(0)}{(!chase || under) && <i className={under ? 'edge-under' : undefined} style={spin} />}{rip(10)}<s /><u /></div>
      <div ref={light} className="edge-light">{chase && snake(12)}{(!chase || under) && <i className={under ? 'edge-under' : undefined} style={spin} />}{rip(45)}</div>
      <div ref={core} className="edge-light edge-core">{chase && snake(58)}{(!chase || under) && <i className={under ? 'edge-under' : undefined} style={coreSpin} />}{rip(92)}</div>
      {words && <EdgeWords w={w} h={h} r={r} th={th} text={words} ca={ca} api={wordsApi} />}
      {camGlow && (
        <svg className="edge-cam" width={w} height={h} viewBox={`0 0 ${w} ${h}`} data-cam={cam.kind} style={{ mixBlendMode: 'screen' }}>
          <defs>
            <radialGradient id="edge-cam-g">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
              <stop offset="0.18" stopColor={cb} stopOpacity="0.95" />
              <stop offset="0.55" stopColor={ca} stopOpacity="0.45" />
              <stop offset="1" stopColor={ca} stopOpacity="0" />
            </radialGradient>
          </defs>
          <g ref={halo} style={{ transformOrigin: `${camGlow.cx}px ${Math.max(0, camGlow.cy)}px`, transformBox: 'view-box' }}>
            <ellipse cx={camGlow.cx} cy={camGlow.cy} rx={camGlow.rx} ry={camGlow.ry} fill="url(#edge-cam-g)" />
          </g>
        </svg>
      )}
    </div>
  )
}

interface WordsApi { tps: SVGTextPathElement[]; len: number }

/**
 * The album and artist written round the edge, just inside the tube, reading clockwise with the
 * letters' tops to the outside. Two copies of one exactly-fitted ring of text, one a full lap
 * behind the other, so the ring never shows a seam as it turns. The edge light's loop moves it.
 */
function EdgeWords({ w, h, r, th, text, ca, api }: { w: number; h: number; r: number; th: number; text: string; ca: string; api: MutableRefObject<WordsApi> }) {
  const id = useId().replace(/:/g, '')
  const fs = Math.round(Math.max(11, Math.min(17, Math.min(w, h) * 0.017)))
  const d = useMemo(() => edgePath(w, h, r, th + fs * 0.95, false), [w, h, r, th, fs])
  const ring = useRef<SVGPathElement>(null)
  const [fit, setFit] = useState<{ len: number; reps: number } | null>(null)
  useLayoutEffect(() => {
    let live = true
    void document.fonts.ready.then(() => {
      const p = ring.current
      const g = document.createElement('canvas').getContext('2d')
      if (!live || !p || !g) return
      g.font = `600 ${fs}px Chillax, "Instrument Sans Variable", sans-serif`
      g.letterSpacing = `${(fs * 0.16).toFixed(1)}px`
      const len = p.getTotalLength()
      setFit({ len, reps: Math.max(1, Math.round(len / g.measureText(text).width)) })
    })
    return () => { live = false }
  }, [d, text, fs])
  const tps = useRef<SVGTextPathElement[]>([])
  useLayoutEffect(() => {
    api.current = { tps: tps.current.filter(Boolean), len: fit?.len ?? 0 }
    return () => { api.current = { tps: [], len: 0 } }
  }, [fit, api])
  const body = fit ? text.repeat(fit.reps) : ''
  const copy = (k: number, cls: string) => [0, 1].map((lap) => (
    <text key={`${cls}${lap}`} className={cls} dominantBaseline="central">
      <textPath ref={(el) => { if (el) tps.current[k * 2 + lap] = el }} href={`#${id}`} startOffset={lap ? -(fit?.len ?? 0) : 0} textLength={fit?.len} lengthAdjust="spacing">{body}</textPath>
    </text>
  ))
  return (
    <svg className="edge-words" width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ ['--ew-a' as string]: ca, fontSize: fs }}>
      <path ref={ring} id={id} d={d} fill="none" />
      {fit && copy(0, 'ew-glow')}
      {fit && copy(1, 'ew-ink')}
    </svg>
  )
}
