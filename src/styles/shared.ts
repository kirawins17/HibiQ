import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { clock } from '@/core/clock'
import { lineAt } from '@/core/lyrics/lrc'
import type { Line, Lyrics, Track } from '@/core/lyrics/types'
import type { Palette } from '@/core/palette'
import { FONTS, type StyleSettings } from '@/state/settings'

export interface StyleProps {
  lyrics: Lyrics
  track: Track
  settings: StyleSettings
  palette: Palette
  reduced: boolean
}

/** Per-frame callback with lyric time. Never causes React renders by itself. */
export function useFrame(cb: (t: number) => void) {
  const ref = useRef(cb)
  ref.current = cb
  useEffect(() => {
    let raf = 0
    let told = false
    const loop = () => {
      raf = requestAnimationFrame(loop)
      // one bad frame must not stop the rest of the song; it is reported once
      try {
        ref.current(clock.now())
      } catch (e) {
        if (!told) reportError(e)
        told = true
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])
}

/** Shrink a line (its CSS multiplies the size by --fit) until it is no taller than its room. */
export function useFit(el: () => HTMLElement | null | undefined, room: (el: HTMLElement) => number, deps: unknown[]) {
  useLayoutEffect(() => {
    const p = el()
    if (!p) return
    p.style.setProperty('--fit', '1')
    const max = room(p)
    if (max <= 0) return
    let fit = 1
    for (let i = 0; i < 6 && p.offsetHeight > max; i++) {
      fit *= Math.max(0.3, Math.sqrt(max / p.offsetHeight)) * 0.98 // smaller words also need fewer rows
      p.style.setProperty('--fit', fit.toFixed(3))
    }
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
}

/** Active line index; re-renders only when it changes. */
export function useActiveIndex(lines: Line[]) {
  const [idx, setIdx] = useState(() => lineAt(lines, clock.now()))
  const cur = useRef(idx)
  useFrame((t) => {
    const i = lineAt(lines, t)
    if (i !== cur.current) {
      cur.current = i
      setIdx(i)
    }
  })
  return idx
}

/** True while t sits in a long instrumental gap after line `i` (shows a waiting indicator). */
export function inGap(lines: Line[], i: number, t: number) {
  if (i < 0) return lines.length > 0 && lines[0].start - t > 2500
  const l = lines[i]
  const next = lines[i + 1]
  return t > l.end + 400 && (!next || next.start - t > 1200) && (!next || next.start - l.end > 4000)
}

export const textColor = (s: StyleSettings, p: Palette) => (s.textColor === 'auto' ? p.text : s.textColor)
export const accentColor = (s: StyleSettings, p: Palette) => (s.accentSource === 'album' ? p.vivid : s.accent)

export function baseVars(s: StyleSettings, p: Palette): CSSProperties {
  return {
    '--gl-text': textColor(s, p),
    '--gl-dim': s.textColor === 'auto' ? p.dim : `color-mix(in oklab, ${s.textColor} 38%, transparent)`,
    '--gl-accent': accentColor(s, p),
    '--gl-accent2': p.vivid2,
    '--gl-glow': String(s.glow),
    '--gl-motion': String(1 / Math.max(0.25, s.motion)),
    '--gl-size': String(s.size),
    fontFamily: FONTS[s.font].stack,
    fontWeight: s.weight,
    textAlign: s.align,
  } as CSSProperties
}
