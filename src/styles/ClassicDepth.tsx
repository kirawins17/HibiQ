import './text3d'
import { Canvas, useFrame as useR3fFrame, useThree } from '@react-three/fiber'
import { Sparkles, Text } from '@react-three/drei'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { clock } from '@/core/clock'
import { wordProgress } from '@/core/lyrics/lrc'
import type { Line } from '@/core/lyrics/types'
import { levels } from '@/core/audio'
import { accentColor, textColor, useActiveIndex, type StyleProps } from './shared'
import { canvasFamily, type FontId } from '@/state/settings'
import { emWidth, isRtl } from './textWidth'
import { lowPower } from '@/core/screen'
import { quality } from '@/core/gpu'

const FONT = '/fonts/bricolage-grotesque-latin-700-normal.woff'

/** Fraction of characters sung, for the 3D karaoke clip. */
function sungFraction(l: Line, t: number) {
  let done = 0
  let total = 0
  for (const w of l.words) {
    const n = w.text.length + 1
    total += n
    done += n * wordProgress(w, t)
  }
  return total ? done / total : 0
}

/**
 * The 3D text engine lays letters out one by one, which spells Hindi and Arabic wrongly (the vowel signs
 * land on the wrong side). Those lines are drawn by the browser's own text engine onto a texture instead.
 */
function ShapedLine({ line, size: most, room, active, slot, base, hot, font }: { line: Line; size: number; room: number; font: FontId; active: boolean; slot: number; base: string; hot: THREE.Color }) {
  const fill = useRef<THREE.Mesh>(null)
  const { dim, sung, w, h } = useMemo(() => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!
    const px = 96, f = `700 ${px}px ${canvasFamily(font)}`
    g.font = f
    c.width = Math.min(4096, Math.ceil(g.measureText(line.text).width) + 24)
    c.height = Math.round(px * 1.8)
    g.font = f
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(line.text, c.width / 2, c.height / 2, c.width - 24)
    const dim = new THREE.CanvasTexture(c), sung = new THREE.CanvasTexture(c)
    return { dim, sung, w: c.width / px, h: c.height / px }
  }, [line.text, font])
  const size = Math.min(most, room / w)
  useEffect(() => () => { dim.dispose(); sung.dispose() }, [dim, sung])
  useR3fFrame(() => {
    const m = fill.current
    if (!m) return
    // the sung part is the first share of the same picture
    const f = Math.max(0.0001, active ? sungFraction(line, clock.now()) : slot < 0 ? 1 : 0)
    const rtl = isRtl(line.text)
    sung.repeat.x = f
    sung.offset.x = rtl ? 1 - f : 0
    m.scale.x = f
    m.position.x = ((rtl ? 1 : -1) * w * size * (1 - f)) / 2
  })
  return (
    <>
      <mesh><planeGeometry args={[w * size, h * size]} /><meshBasicMaterial map={dim} color={base} transparent depthWrite={false} opacity={active ? 0.32 : 0.16} /></mesh>
      <mesh ref={fill} position={[0, 0, 0.002]}><planeGeometry args={[w * size, h * size]} /><meshBasicMaterial map={sung} color={hot} toneMapped={false} transparent depthWrite={false} opacity={active ? 1 : slot < 0 ? 0.28 : 0} /></mesh>
    </>
  )
}

interface TroikaMesh extends THREE.Mesh {
  textRenderInfo?: { blockBounds: [number, number, number, number] }
  clipRect: [number, number, number, number] | null
  sync(): void
}

function LyricLine({ font, line, slot, active, base, hot, reduced, motion }: { font: FontId; line: Line; slot: number; active: boolean; base: string; hot: THREE.Color; reduced: boolean; motion: number }) {
  const group = useRef<THREE.Group>(null)
  const fill = useRef<TroikaMesh>(null)
  const { viewport } = useThree()
  const fontSize = Math.min(0.62, (viewport.width * 0.86) / Math.max(6, emWidth(line.text) * 0.9))
  const shaped = useMemo(() => /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]|\p{Extended_Pictographic}/u.test(line.text), [line.text]) // the 3D engine would fetch a font for these

  useR3fFrame((_, dt) => {
    const g = group.current
    if (!g) return
    // classic depth: slot 0 = active, past lines up and back, upcoming down and back
    const ty = -slot * (slot > 0 ? 1.15 : 1.0)
    const tz = -Math.abs(slot) * 1.6
    const k = reduced ? 1 : 1 - Math.exp(-dt * 6 / motion)
    g.position.x += (0 - g.position.x) * k
    g.position.y += (ty - g.position.y) * k
    g.position.z += (tz - g.position.z) * k
    g.rotation.y += (0 - g.rotation.y) * k
    g.rotation.x += ((slot * -0.08) - g.rotation.x) * k
    const m = fill.current
    if (m?.textRenderInfo) {
      const [x0, y0, x1, y1] = m.textRenderInfo.blockBounds
      const f = active ? sungFraction(line, clock.now()) : slot < 0 ? 1 : 0
      m.clipRect = [x0, y0 - 1, x0 + (x1 - x0) * f, y1 + 1]
    }
  })

  return (
    <group ref={group} position={[0, -slot * 1.1, -Math.abs(slot) * 1.6]}>
      {shaped ? <ShapedLine font={font} line={line} size={fontSize} room={viewport.width * 0.86} active={active} slot={slot} base={base} hot={hot} /> : <>
      <Text font={FONT} fontSize={fontSize} anchorX="center" anchorY="middle" color={base} fillOpacity={active ? 0.32 : 0.16} maxWidth={viewport.width * 0.95}>
        {line.text}
      </Text>
      <Text ref={fill as never} font={FONT} fontSize={fontSize} anchorX="center" anchorY="middle" maxWidth={viewport.width * 0.95} fillOpacity={active ? 1 : slot < 0 ? 0.28 : 0} position={[0, 0, 0.002]}>
        {line.text}
        <meshBasicMaterial color={hot} toneMapped={false} transparent />
      </Text>
      </>}
    </group>
  )
}

function Rig({ reduced }: { reduced: boolean }) {
  useR3fFrame(({ camera, clock: c }) => {
    if (reduced) return
    const t = c.elapsedTime
    camera.position.x = Math.sin(t * 0.13) * 0.35
    camera.position.y = Math.cos(t * 0.11) * 0.2
    camera.position.z = 5 - levels.beat * 0.15
    camera.lookAt(0, 0, -1)
  })
  return null
}

/** Three.js depth/bloom: lines float on z-layers; the sung part is emissive and blooms. */
export default function ClassicDepth({ lyrics, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const base = textColor(settings, palette)
  const hot = useMemo(() => new THREE.Color(accentColor(settings, palette)).lerp(new THREE.Color('#ffffff'), 0.55).multiplyScalar(1 + settings.glow * 1.4), [settings, palette])
  const span = Math.max(1, settings.lines)
  const shown = lines.slice(Math.max(0, active - span), Math.max(0, active) + span + 1)

  return (
    <div className="depth classic" aria-hidden="true">
      <Canvas resize={{ offsetSize: true }} dpr={lowPower() ? 1 : [1, quality.dpr()]} gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }} camera={{ position: [0, 0, 5], fov: 50 }}>
        <Rig reduced={reduced} />
        {/* dust of light drifting through the stack */}
        <Sparkles count={lowPower() ? 40 : 110} scale={[12, 7, 8]} position={[0, 0, -2]} size={2.2} speed={reduced ? 0 : 0.25} opacity={0.55} color={accentColor(settings, palette)} />
        {shown.map((l) => (
          <LyricLine key={l.index} font={settings.font} line={l} slot={l.index - Math.max(0, active)} active={l.index === active} base={base} hot={hot} reduced={reduced} motion={settings.motion} />
        ))}
        {settings.glow > 0.02 && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur intensity={0.6 + settings.glow * 1.6} luminanceThreshold={0.55} luminanceSmoothing={0.2} radius={0.75} />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  )
}
