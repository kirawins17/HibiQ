import { calm } from './calm'
import { quality } from './gpu'
import { useEffect, useState } from 'react'
import type { BorderSettings } from '@/state/settings'

export interface ScreenInfo {
  w: number
  h: number
  dpr: number
  fullscreen: boolean
  /** display fills the viewport: real fullscreen, kiosk, or a maximised PWA */
  edgeToEdge: boolean
  coarse: boolean
  safe: { top: number; right: number; bottom: number; left: number }
  /** changes when the window moves to a different monitor */
  monitor: string
}

function readSafe() {
  const probe = document.getElementById('safe-probe')
  if (!probe) return { top: 0, right: 0, bottom: 0, left: 0 }
  const cs = getComputedStyle(probe)
  return { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 }
}

function readScreen(): ScreenInfo {
  const w = window.innerWidth
  const h = window.innerHeight
  const fullscreen = !!document.fullscreenElement
  return {
    w,
    h,
    dpr: window.devicePixelRatio || 1,
    fullscreen,
    edgeToEdge: fullscreen || (Math.abs(w - screen.width) < 2 && Math.abs(h - screen.height) < 2),
    coarse: matchMedia('(pointer: coarse)').matches,
    safe: readSafe(),
    monitor: `${screen.width}x${screen.height}@${window.devicePixelRatio}`,
  }
}

/** Live screen info. Resize is coalesced into one update per frame so the border never tears. */
export function useScreen(): ScreenInfo {
  const [info, setInfo] = useState(readScreen)
  useEffect(() => {
    let raf = 0
    const update = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => setInfo(readScreen()))
    }
    let mq = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
    const onDpr = () => {
      update()
      mq.removeEventListener('change', onDpr)
      mq = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      mq.addEventListener('change', onDpr)
    }
    mq.addEventListener('change', onDpr)
    window.addEventListener('resize', update)
    document.addEventListener('fullscreenchange', update)
    const scr = screen as Screen & EventTarget
    scr.addEventListener?.('change', update) // Window Management API: monitor change
    return () => {
      cancelAnimationFrame(raf)
      mq.removeEventListener('change', onDpr)
      window.removeEventListener('resize', update)
      document.removeEventListener('fullscreenchange', update)
      scr.removeEventListener?.('change', update)
    }
  }, [])
  return info
}

/**
 * Corner radius in CSS px for the display's real shape.
 * - phone: big continuous corners (iPhone/Pixel ~ 40-55pt); safe-area insets hint at them
 * - laptop panel in fullscreen: small rounded panel corners
 * - a Windows 11 / macOS window: 8-10 px window corners
 * - TV/monitor: square
 */
export function cornerRadius(b: BorderSettings, s: ScreenInfo): number {
  switch (b.shape) {
    case 'square':
      return 0
    case 'window':
      return 8
    case 'laptop':
      return 12
    case 'phone':
      return Math.min(s.w, s.h) * 0.11
    case 'custom':
      return b.radius
    case 'auto':
    default:
      if (s.coarse && Math.min(s.w, s.h) < 600) return Math.max(36, s.safe.top > 30 ? 48 : 36)
      if (s.edgeToEdge) return s.w >= 2400 && s.dpr <= 1.25 ? 0 : 12 // big low-DPR panel: likely a TV/monitor
      return 8
  }
}

/** Rounded-rect path inset by `inset`, with an optional camera notch at the top centre. */
export function edgePath(w: number, h: number, r: number, inset: number, notch: boolean | { cx: number; w: number; h: number }): string {
  const x0 = inset, y0 = inset, x1 = w - inset, y1 = h - inset
  const rr = Math.max(0, Math.min(r - inset * 0.5, (x1 - x0) / 2, (y1 - y0) / 2))
  const parts = [`M ${x0 + rr} ${y0}`]
  if (notch) {
    // a detected notch gives its real centre, width and depth; `true` keeps the old drawn default
    const g = typeof notch === 'object' ? notch : { cx: w / 2, w: Math.min(220, w * 0.16), h: Math.min(32, h * 0.035) }
    const nw = Math.max(20, g.w), nd = Math.max(8, g.h), nr = Math.min(9, nd / 2.5, nw / 4)
    const cx = Math.max(x0 + rr + nw / 2 + nr, Math.min(x1 - rr - nw / 2 - nr, g.cx))
    const a = cx - nw / 2, b = cx + nw / 2
    parts.push(
      `L ${a - nr} ${y0}`,
      `Q ${a} ${y0} ${a} ${y0 + nr}`,
      `L ${a} ${y0 + nd - nr}`,
      `Q ${a} ${y0 + nd} ${a + nr} ${y0 + nd}`,
      `L ${b - nr} ${y0 + nd}`,
      `Q ${b} ${y0 + nd} ${b} ${y0 + nd - nr}`,
      `L ${b} ${y0 + nr}`,
      `Q ${b} ${y0} ${b + nr} ${y0}`,
    )
  }
  parts.push(
    `L ${x1 - rr} ${y0}`,
    `A ${rr} ${rr} 0 0 1 ${x1} ${y0 + rr}`,
    `L ${x1} ${y1 - rr}`,
    `A ${rr} ${rr} 0 0 1 ${x1 - rr} ${y1}`,
    `L ${x0 + rr} ${y1}`,
    `A ${rr} ${rr} 0 0 1 ${x0} ${y1 - rr}`,
    `L ${x0} ${y0 + rr}`,
    `A ${rr} ${rr} 0 0 1 ${x0 + rr} ${y0}`,
    'Z',
  )
  return parts.join(' ')
}

let lowPowerGuess: boolean | null = null
/** Heuristic weak-GPU check: software rendering, basic/integrated adapters or few CPU cores. */
export function detectLowPower(): boolean {
  if (lowPowerGuess !== null) return lowPowerGuess
  try {
    const gl = document.createElement('canvas').getContext('webgl')
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    const r = (ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '').toLowerCase()
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    lowPowerGuess = /swiftshader|llvmpipe|basic render|microsoft basic|mali-4|adreno \(tm\) 3/.test(r) || (navigator.hardwareConcurrency ?? 8) <= 2
  } catch {
    lowPowerGuess = false
  }
  return lowPowerGuess
}

/** low power mode is on, or this style has proved too heavy for this computer (gpu.ts) */
export const lowPower = (): boolean => calm() || quality.tier === 2
