import { useEffect, useRef, useState } from 'react'
import { SpeakerHigh, SpeakerLow, SpeakerSlash } from '@phosphor-icons/react'
import './vpill.css'

const clamp = (v: number) => Math.max(0, Math.min(1, v))
/** how far a drag has to go for the whole range, in px: the pill is about this long when full */
const DRAG_SPAN = 140

/**
 * The bar's volume (3.12): a bead of liquid glass that stretches as the volume rises. Its length is
 * the level, so there is no separate track to read. The round cap mutes; the body is the slider.
 *  - drag sideways anywhere on it (relative, so a pill that changes length under the pointer never
 *    jumps), or scroll over it (a native non-passive listener, so the page does not scroll too);
 *  - keys: arrows 2 %, Page Up and Down 10 %, Home and End, M or Enter on the cap to mute;
 *  - a change sloshes the liquid once; muted, it drains and the pill closes to a bead.
 * The body is role="slider" with a spoken value, and the cap is a real toggle button.
 */
export default function VolumePill({ volume, muted, setVolume, setMuted }: { volume: number; muted: boolean; setVolume: (v: number) => void; setMuted: (on: boolean) => void }) {
  const [v, setV] = useState(volume)
  const [drag, setDrag] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const live = useRef({ v, muted, setVolume, setMuted })
  live.current = { v, muted, setVolume, setMuted }
  // follow the player when someone else changes it (keys, the tray, the speaker)
  useEffect(() => { if (!drag) setV(volume) }, [volume, drag])
  const shown = muted ? 0 : v

  const slosh = () => {
    const el = wrap.current?.querySelector<HTMLElement>('.vpill-liquid')
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches || el.closest('.app.reduced')) return
    el.animate([{ transform: 'skewX(0)' }, { transform: 'skewX(-9deg)' }, { transform: 'skewX(5deg)' }, { transform: 'skewX(-2deg)' }, { transform: 'skewX(0)' }], { duration: 520, easing: 'ease-out' })
  }
  const set = (x: number, wobble = true) => {
    const n = Math.round(clamp(x) * 100) / 100
    setV(n)
    live.current.setVolume(n)
    if (live.current.muted && n > 0) live.current.setMuted(false)
    if (wobble) slosh()
  }

  // scroll: up or right is louder; the page must not scroll with it
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    let acc = 0
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      acc += -(Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : -e.deltaX)
      // one notch of a mouse wheel is about 100; a touchpad sends many small ones
      if (Math.abs(acc) < 40) return
      const step = Math.sign(acc) * 0.04
      acc = 0
      set((live.current.muted ? 0 : live.current.v) + step)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const x0 = e.clientX, v0 = shown
    let moved = false
    setDrag(true)
    const move = (m: PointerEvent) => {
      if (!moved && Math.abs(m.clientX - x0) < 3) return
      moved = true
      set(v0 + (m.clientX - x0) / DRAG_SPAN, false)
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      setDrag(false)
      if (moved) slosh()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }
  const key = (e: React.KeyboardEvent) => {
    const k = e.key
    const step = k === 'ArrowRight' || k === 'ArrowUp' ? 0.02 : k === 'ArrowLeft' || k === 'ArrowDown' ? -0.02 : k === 'PageUp' ? 0.1 : k === 'PageDown' ? -0.1 : null
    if (step !== null) set(shown + step)
    else if (k === 'Home') set(0)
    else if (k === 'End') set(1)
    else if (k === 'm' || k === 'M') setMuted(!muted)
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  const pct = Math.round(shown * 100)
  const Icon = shown === 0 ? SpeakerSlash : shown < 0.5 ? SpeakerLow : SpeakerHigh
  return (
    <div ref={wrap} className={`vpill ${drag ? 'dragging' : ''} ${shown === 0 ? 'empty' : ''}`} style={{ '--v': shown } as React.CSSProperties} title={`Volume ${pct}%. Drag or scroll to change`}>
      <span className="vpill-liquid" aria-hidden="true"><i /></span>
      <button className="vpill-cap" aria-label={muted ? 'Unmute (M)' : 'Mute (M)'} aria-pressed={muted} onClick={() => { setMuted(!muted); slosh() }}>
        <Icon size={17} weight="bold" />
      </button>
      <div
        ref={body}
        className="vpill-body"
        role="slider"
        tabIndex={0}
        aria-label="Volume"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={muted ? 'Muted' : `${pct} percent`}
        onPointerDown={down}
        onKeyDown={key}
      >
        <span className="vpill-num" aria-hidden="true">{pct}</span>
      </div>
    </div>
  )
}
