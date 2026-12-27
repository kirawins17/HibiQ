import { Canvas, useFrame as useR3fFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { clock } from '@/core/clock'
import type { Line } from '@/core/lyrics/types'
import { levels } from '@/core/audio'
import { accentColor, textColor, useActiveIndex, type StyleProps } from './shared'
import { lowPower } from '@/core/screen'
import { quality } from '@/core/gpu'
import {
  LINE_FRAG, LINE_VERT, R, WIRE_FRAG, WIRE_VERT, inSight, lineGeometry, lineTexture, loadFont, setLine, wind, wireGeometry,
  type SetLine,
} from './spiral'

const FOV = 50
const EYE = 2.15 // camera height over the sung line: high enough that each turn of the coil opens into an ellipse
const BACK = 5.5 // camera distance from the front of the coil
const FLIP = 0.8 // seconds a line takes to turn over as it arrives

type Uniforms = Record<string, { value: unknown }>
const num = (u: { value: unknown }) => u.value as number

/** How far back the camera stands and how wide a row of text may be, for this window's shape. */
function useLayout() {
  const size = useThree((s) => s.size)
  return useMemo(() => {
    const wide = 2 * Math.tan((FOV / 2) * (Math.PI / 180)) * (size.width / size.height)
    const back = Math.max(BACK, 4.9 / wide) // a tall window steps back until a line has room
    return { back, room: Math.min(wide * back * 0.76, R * 1.42) }
  }, [size.width, size.height])
}

/** One line on the coil. Everything that moves is a uniform: the shader winds, flips and spins it. */
function CoilLine({ line, set, angle, live, flip, shared, reduced, motion }: { line: Line; set: SetLine; angle: number; live: boolean; flip: boolean; shared: Uniforms; reduced: boolean; motion: number }) {
  const gl = useThree((s) => s.gl)
  const { geo, tex } = useMemo(() => {
    const { tex, wEm, hEm } = lineTexture(set, Math.min(8, gl.capabilities.getMaxAnisotropy()))
    return { tex, geo: lineGeometry(set, line.words.map((w) => w.start), wEm, hEm) }
  }, [set, line, gl])
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { ...shared, uTex: { value: tex }, uAng: { value: 0 }, uFlip: { value: 0 }, uLive: { value: 0 }, uHeat: { value: 0 } },
    vertexShader: LINE_VERT, fragmentShader: LINE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  }), [shared, tex])
  useEffect(() => () => { geo.dispose(); tex.dispose() }, [geo, tex])
  useEffect(() => () => mat.dispose(), [mat])
  const born = useRef(0)
  const was = useRef(false)
  useR3fFrame((_, dt) => {
    const u = mat.uniforms
    if (live !== was.current) {
      was.current = live
      if (live) born.current = flip ? performance.now() : 0
    }
    const p = Math.min(1, ((performance.now() - born.current) / 1000 / FLIP) * motion)
    u.uFlip.value = live && !reduced ? (1 - p) ** 3 * Math.PI * 2 : 0
    u.uAng.value = angle - num(shared.uHead)
    u.uLive.value = live ? 1 : 0
    // the light goes out of a finished line as it swings away
    const heat = live ? 1 : 0
    u.uHeat.value = reduced || heat ? heat : num(u.uHeat) * Math.exp(-dt * 3.2)
  })
  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={live ? 1000 : line.index} />
}

/** The strand the words wind around with, and dust turning in the same sense, faster with the music. */
function Wire({ shared }: { shared: Uniforms }) {
  const geo = useMemo(wireGeometry, [])
  const mat = useMemo(() => new THREE.ShaderMaterial({ uniforms: shared, vertexShader: WIRE_VERT, fragmentShader: WIRE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), [shared])
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={-1} />
}

/**
 * Dust turning in the coil's own sense, edge to edge: it reaches far past the coil and its height grows with its
 * distance, so whatever the window's shape there is dust in every corner of it. Three soft arms wind out of the coil.
 */
function Vortex({ color, second, reduced, n, size, opacity }: { color: THREE.Color; second: THREE.Color; reduced: boolean; n: number; size: number; opacity: number }) {
  const pts = useRef<THREE.Points>(null)
  const geo = useMemo(() => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color(), white = new THREE.Color('#fff')
    for (let i = 0; i < n; i++) {
      const r = 1.2 + Math.random() ** 0.62 * 22
      const loose = i % 5 < 2 ? 6.3 : 1.1
      const a = r * 0.34 + ((i % 3) * Math.PI * 2) / 3 + (Math.random() - 0.5) * loose
      pos.set([Math.cos(a) * r, (Math.random() * 2 - 1) * (3.4 + (r + R) * 0.52), Math.sin(a) * r], i * 3)
      c.copy(color).lerp(second, Math.random()).lerp(white, Math.random() ** 3 * 0.7).toArray(col, i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g
  }, [n, color, second])
  // round, soft dust: without a sprite, points are hard squares when they pass close to the camera
  const dot = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    const f = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    f.addColorStop(0, '#fff')
    f.addColorStop(0.4, 'rgba(255,255,255,.6)')
    f.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = f
    g.fillRect(0, 0, 64, 64)
    return new THREE.CanvasTexture(c)
  }, [])
  useEffect(() => () => { geo.dispose(); dot.dispose() }, [geo, dot])
  useR3fFrame((_, dt) => {
    if (pts.current && !reduced) pts.current.rotation.y -= dt * (0.07 + levels.energy * 0.5 + levels.beat * 0.25)
  })
  return (
    <points ref={pts} geometry={geo} renderOrder={-2} frustumCulled={false}>
      <pointsMaterial size={size} map={dot} vertexColors transparent opacity={opacity} blending={THREE.AdditiveBlending} sizeAttenuation depthWrite={false} />
    </points>
  )
}

interface SceneProps {
  lines: Line[]
  active: number
  base: THREE.Color
  acc: THREE.Color
  v2: THREE.Color
  hot: THREE.Color
  dust: THREE.Color
  reduced: boolean
  motion: number
  glow: number
}

function Scene({ lines, active, base, acc, v2, hot, dust, reduced, motion, glow }: SceneProps) {
  const { back, room } = useLayout()
  const sets = useMemo(() => lines.map((l) => setLine(l.words, room)), [lines, room])
  const angles = useMemo(() => wind(sets.map((s) => s.width)), [sets])
  const shared = useMemo<Uniforms>(() => ({
    uHead: { value: 0 }, uSway: { value: 0 }, uNow: { value: 0 }, uSpin: { value: 1 }, uBeat: { value: 0 },
    uKeep: { value: new THREE.Vector4(0, 0, 1e6, 1e6) },
    uBase: { value: new THREE.Color() }, uAcc: { value: new THREE.Color() }, uV2: { value: new THREE.Color() }, uHot: { value: new THREE.Color() },
  }), [])
  useEffect(() => {
    for (const [k, c] of [['uBase', base], ['uAcc', acc], ['uV2', v2], ['uHot', hot]] as const) (shared[k].value as THREE.Color).copy(c)
  }, [shared, base, acc, v2, hot])

  // a seek (or a new window shape) goes straight there; only the next line swings round
  const turn = useRef({ active: -9, angles, vel: 0 })
  const next = turn.current.active + 1 === active && turn.current.angles === angles
  const looks = useRef(0)
  useR3fFrame(({ camera, clock: c, gl, size }, dt) => {
    // the coil fades before the bars; the dust round it does not
    if (looks.current++ % 30 === 0) {
      const css = getComputedStyle(gl.domElement.closest('.depth') ?? gl.domElement), k = gl.getPixelRatio()
      const top = parseFloat(css.scrollMarginTop) || 104, bar = parseFloat(css.scrollMarginBottom) || 132
      ;(shared.uKeep.value as THREE.Vector4).set((bar - 8) * k, (bar + 24) * k, (size.height - top - 24) * k, (size.height - top + 28) * k)
    }
    const s = turn.current
    const target = angles[active] ?? 0
    const head = num(shared.uHead)
    if (reduced || (s.active !== active && !(s.active + 1 === active && s.angles === angles)) || s.angles !== angles) {
      shared.uHead.value = target
      s.vel = 0
    } else {
      // a spring, so each new line swings round, runs a touch past and settles
      const h = Math.min(dt, 0.04)
      s.vel = (s.vel + (target - head) * 34 * motion * h) * Math.exp(-h * 7.5)
      shared.uHead.value = head + s.vel * h
    }
    s.active = active
    s.angles = angles
    shared.uNow.value = clock.now() / 1000
    shared.uSpin.value = reduced ? 0 : 1
    shared.uBeat.value = reduced ? 0 : levels.beat
    shared.uSway.value = reduced ? 0 : Math.sin(c.elapsedTime * 0.45 * motion) * 0.07
    camera.position.set(reduced ? 0 : Math.sin(c.elapsedTime * 0.13) * 0.35, EYE * (back / BACK), R + back - (reduced ? 0 : levels.beat * 0.16))
    camera.lookAt(0, -0.18 * (back / BACK), R)
  })

  const [from, to] = inSight(angles, active)
  return (
    <>
      <Vortex color={dust} second={v2} reduced={reduced} n={lowPower() ? 1500 : 5600} size={0.08} opacity={0.8} />
      <Vortex color={dust} second={v2} reduced={reduced} n={lowPower() ? 60 : 170} size={0.3} opacity={0.22} />
      <Wire shared={shared} />
      {lines.slice(from, to + 1).map((l) => sets[l.index].words.length > 0 && (
        <CoilLine key={l.index} line={l} set={sets[l.index]} angle={angles[l.index]} live={l.index === active} flip={next} shared={shared} reduced={reduced} motion={motion} />
      ))}
      {glow > 0.02 && (
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={0.6 + glow * 1.6} luminanceThreshold={0.55} luminanceSmoothing={0.2} radius={0.75} />
        </EffectComposer>
      )}
    </>
  )
}

/**
 * Spiral: the song wound on one coil you look down into. The sung line is big at the front, each word spinning
 * round to face you; the next line swings the whole coil round on a spring, and what has been sung winds away
 * to the left, behind and below, turn under turn.
 *
 * The motion is the 2.x Spiral's (a helix that turns, words that spin in). That one only ever showed a line
 * or two loose in space, so here the lines share one real helix, bent to it, with a wire and a camera
 * raised enough to see its turns.
 */
export default function Depth({ lyrics, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = Math.max(0, useActiveIndex(lines))
  const [ready, setReady] = useState(false) // lines are measured with the real font
  useEffect(() => {
    let live = true
    void loadFont().then(() => live && setReady(true))
    return () => { live = false }
  }, [])
  const base = useMemo(() => new THREE.Color(textColor(settings, palette)), [settings, palette])
  const acc = useMemo(() => new THREE.Color(accentColor(settings, palette)), [settings, palette])
  const v2 = useMemo(() => new THREE.Color(palette.vivid2), [palette])
  const hot = useMemo(() => new THREE.Color(accentColor(settings, palette)).lerp(new THREE.Color('#ffffff'), 0.55).multiplyScalar(1 + settings.glow * 1.4), [settings, palette])
  const dust = useMemo(() => new THREE.Color(accentColor(settings, palette)).lerp(new THREE.Color('#ffffff'), 0.3), [settings, palette])

  return (
    <div className="depth" aria-hidden="true">
      {/* sized by layout, not the bounding box: the style's enter transition scales it a little, and
          measured mid-scale the canvas stayed a few px smaller than the stage until the next resize */}
      <Canvas resize={{ offsetSize: true }} dpr={lowPower() ? 1 : [1, quality.dpr()]} gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }} camera={{ position: [0, EYE, R + BACK], fov: FOV, near: 0.1, far: 60 }}>
        {ready && <Scene key={lines[0]?.text + ':' + lines.length} lines={lines} active={active} base={base} acc={acc} v2={v2} hot={hot} dust={dust} reduced={reduced} motion={settings.motion} glow={settings.glow} />}
      </Canvas>
    </div>
  )
}
