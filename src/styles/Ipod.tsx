import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import { clock } from '@/core/clock'
import { lineAt } from '@/core/lyrics/lrc'
import { hex, hslToRgb, parseHex, rgbToHsl } from '@/core/palette'
import { lowPower } from '@/core/screen'
import { canvasFamily } from '@/state/settings'
import { playerActions } from '@/ui/playerShared'
import { getPack, havePack, megabytes, usePacks } from '@/state/packs'
import { showToast } from '@/state/toast'
import { openWorld } from '@/state/world'
import { LiquidSeg } from '@/ui/Liquid'
import { accentColor, useActiveIndex, useFrame, type StyleProps } from './shared'
import { IpodScreen, type ScreenColors } from './players/ipodScreen'
import { approach, beatLevel } from './players/timing'
import { put } from './players/dom'
import './ipod.css'
import { save } from '@/state/save'

/** Album colour pushed into a range that carries white text on the screen's selection bar. */
function screenColors(vivid: string): ScreenColors {
  const [h, s] = rgbToHsl(parseHex(vivid))
  const sat = Math.max(0.55, Math.min(0.85, s))
  return { accent: hex(hslToRgb(h, sat, 0.42)), accentHi: hex(hslToRgb(h, sat, 0.62)) }
}

// earbud cable from the jack on the top edge, off over the desk (units are em of the device)
const CABLE = 'M10 -6 C10 -8.6 8 -9.4 4.5 -9.2 C-4 -8.8 -11 -4 -12 7 C-13 26 -10 50 -14 74 S-34 120 -80 150'
const FINISH_KEY = 'hibiq.ipod.finish'
const KNOWN_KEY = 'hibiq.ipod.menu-known'
const SEEK_PER_TURN = 20_000 // ms of song per full turn of the wheel
const audioEl = () => document.querySelector('audio') ?? undefined

/**
 * Retro iPod: a click-wheel pocket player (original design, no maker's marks) on a soft desk. The
 * colour screen shows Now Playing with the cover, a progress bar from the real position, and the
 * lyric well scrolling as the words are sung. The scroll ring lights on the beat, the centre button
 * presses on every new line, and turning the ring scrubs (the lyrics follow the scrub; release seeks).
 * It comes in silver or black. MENU opens Vespera; a small line says so until it has been used once.
 */
export default function Ipod({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const lines = lyrics.lines
  const active = useActiveIndex(lines)
  const cvRef = useRef<HTMLCanvasElement>(null)
  const screen = useRef<IpodScreen | null>(null)
  const swayRef = useRef<HTMLDivElement>(null)
  const sheenRef = useRef<HTMLDivElement>(null)
  const glowRef = useRef<HTMLDivElement>(null)
  const spotRef = useRef<HTMLDivElement>(null)
  const centerRef = useRef<HTMLButtonElement>(null)
  const wheelRef = useRef<HTMLDivElement>(null)
  const st = useRef({ size: '', baked: '', last: 0, drawn: 0, tx: 0, ty: 0, spot: 0, glow: 0 })
  const ptr = useRef({ x: 0, y: 0, at: -1e9 })
  const drag = useRef<{ id: number; a: number; turned: number; from: number; pos: number; on: boolean } | null>(null)
  const art = useRef<HTMLImageElement | null>(null)
  const low = lowPower()
  const accent = accentColor(settings, palette)
  const colors = useMemo(() => screenColors(accent), [accent])
  const family = canvasFamily(settings.font)

  // cover image for the screen; re-bake once it has loaded
  useEffect(() => {
    if (!track.artUrl) return void (art.current = null)
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => void (st.current.baked = '')
    img.src = track.artUrl
    art.current = img
    st.current.baked = ''
  }, [track.artUrl])

  // lay out once per track and font (and again once the font has really loaded)
  useEffect(() => {
    st.current.baked = ''
    st.current.size = ''
    let live = true
    void document.fonts?.load(`700 17px ${family}`).then(() => live && void (st.current.size = ''))
    return () => void (live = false)
  }, [lines, family, track.id])
  useEffect(() => void (st.current.baked = ''), [colors, track.title, track.artist, track.album])

  useEffect(() => {
    if (reduced) return
    const move = (e: PointerEvent) => void (ptr.current = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1, at: performance.now() })
    addEventListener('pointermove', move, { passive: true })
    return () => removeEventListener('pointermove', move)
  }, [reduced])

  // centre button presses itself on every new line
  useEffect(() => {
    if (reduced || active < 0) return
    centerRef.current?.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(0.94)', boxShadow: 'inset 0 0.25em 0.7em rgba(0,0,0,0.28), 0 0 0 rgba(0,0,0,0)', offset: 0.3 }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'cubic-bezier(.3,.7,.3,1)' },
    )
  }, [active, reduced])

  useFrame((t) => {
    const cv = cvRef.current
    const s = st.current
    if (!cv) return
    const now = performance.now()
    const dt = Math.min(0.1, (now - (s.last || now)) / 1000)
    s.last = now
    if (!screen.current) screen.current = new IpodScreen(cv)
    const sc = screen.current
    const cw = cv.clientWidth
    if (!cw) return
    const dpr = Math.min(devicePixelRatio || 1, low ? 1.5 : 3)
    const size = `${cw}@${dpr}`
    if (size !== s.size) {
      s.size = size
      sc.resize(cw, dpr)
      sc.layout(lines, family)
      s.baked = ''
    }
    if (!s.baked) {
      s.baked = 'y'
      sc.bake(track, art.current, colors)
    }

    // while the wheel turns, the screen previews the scrub position
    const d = drag.current
    const pos = d?.on ? d.pos : clock.position()
    const lt = d?.on ? d.pos - clock.offset : t
    const act = d?.on ? lineAt(lines, lt) : active
    // the low profile repaints the screen at about 30 Hz; the LCD itself never looked smoother
    if (!low || d?.on || now - s.drawn > 30) {
      sc.draw(lines, act, lt, pos, track.durationMs, lines.length, now, Math.min(0.1, (now - (s.drawn || now)) / 1000), !!d?.on, reduced)
      s.drawn = now
    }

    if (reduced) return
    const beat = beatLevel(lines[act], lt)
    s.glow = Math.max(beat, approach(s.glow, 0, dt, 7))
    put(glowRef.current, 'opacity', (0.08 + s.glow * 0.85).toFixed(2))
    // the touch spot circles slowly, kicking forward on each beat; while scrubbing it follows the finger
    s.spot = d?.on ? d.a : s.spot + dt * (14 + beat * 220)
    put(spotRef.current, 'transform', `rotate(${s.spot.toFixed(1)}deg)`)

    if (low) return // no 3D sway: it recomposites the whole device every frame
    const idle = now - ptr.current.at > 2500 || d?.on
    const tx = idle ? Math.sin(now / 2600) * 0.5 : ptr.current.x
    const ty = idle ? Math.cos(now / 3400) * 0.4 : ptr.current.y
    s.tx = approach(s.tx, tx, dt, 4)
    s.ty = approach(s.ty, ty, dt, 4)
    put(swayRef.current, 'transform', `rotateY(${(s.tx * 7).toFixed(2)}deg) rotateX(${(-s.ty * 5).toFixed(2)}deg)`)
    put(sheenRef.current, 'transform', `translate3d(${(-s.tx * 14).toFixed(1)}%, ${(-s.ty * 8).toFixed(1)}%, 0)`)
  })

  /* ---- click wheel: turn to scrub, tap the labels ---- */
  const angle = (e: { clientX: number; clientY: number }) => {
    const r = wheelRef.current!.getBoundingClientRect()
    return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI
  }
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.ipod-center')) return
    e.stopPropagation()
    drag.current = { id: e.pointerId, a: angle(e), turned: 0, from: clock.position(), pos: clock.position(), on: false }
  }
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const a = angle(e)
    let da = a - d.a
    if (da > 180) da -= 360
    if (da < -180) da += 360
    d.a = a
    d.turned += da
    if (!d.on && Math.abs(d.turned) > 8) {
      d.on = true
      wheelRef.current?.setPointerCapture(e.pointerId)
      wheelRef.current?.classList.add('turning')
    }
    if (d.on) d.pos = Math.min(track.durationMs, Math.max(0, d.from + (d.turned / 360) * SEEK_PER_TURN))
  }
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    wheelRef.current?.classList.remove('turning')
    if (d.on) {
      const act = playerActions(audioEl() ?? null)
      if (act.controls.seek !== false) act.seekTo(d.pos)
    }
  }
  const press = (what: 'toggle' | 'prev' | 'next') => {
    if (drag.current?.on) return
    const act = playerActions(audioEl() ?? null)
    if (what === 'toggle') act.toggle()
    else if (what === 'prev') act.prev()
    else act.next()
  }

  // the screen is the way into the valley (src/ui/World.tsx). This player leaves the page between songs, the valley does not
  const valley = usePacks((s) => s.all.vespera)
  const got = usePacks((s) => s.busy.vespera)
  const here = useRef(true)
  const [known, setKnown] = useState(() => localStorage.getItem(KNOWN_KEY) === '1') // MENU has been used: no more hint
  const [finish, setFinish] = useState<'silver' | 'black'>(() => (localStorage.getItem(FINISH_KEY) === 'black' ? 'black' : 'silver'))
  const paint = (to: 'silver' | 'black') => {
    save(FINISH_KEY, to)
    setFinish(to)
  }
  useEffect(() => { here.current = true; return () => void (here.current = false) }, [])
  const enter = () => {
    if (drag.current?.on) return
    // the valley is its own download; it opens by itself once it is in, if the player is still up
    if (!havePack('vespera')) {
      if (got === undefined) void getPack('vespera').then(() => here.current && enter(), (e) => showToast(`Vespera could not start: ${(e as Error).message}.`))
      return
    }
    save(KNOWN_KEY, '1')
    setKnown(true)
    openWorld(() => {
      const r = document.querySelector('.ipod-lcd')?.getBoundingClientRect() // the one on screen now: each song brings its own
      return r && r.width ? { x: r.left, y: r.top, w: r.width, h: r.height } : null
    })
  }

  return (
    <div className={`ipod-stage ${finish}${reduced ? ' still' : ''}`} style={{ '--ip-tint': accent, '--ip-a': palette.colors[0], '--ip-b': palette.colors[1] } as CSSProperties}>
      <div className="ipod-light" aria-hidden="true" />
      <LiquidSeg className="ipod-finish lq" role="group" aria-label="Player colour">
        {(['silver', 'black'] as const).map((f) => (
          <button key={f} type="button" className={f} aria-pressed={finish === f} onClick={() => paint(f)}><i aria-hidden="true" />{f === 'silver' ? 'Silver' : 'Black'}</button>
        ))}
      </LiquidSeg>
      <div className="ipod-float">
        <div className="ipod-shadow" aria-hidden="true" />
        <div className="ipod-sway" ref={swayRef}>
          <svg className="ipod-cable" viewBox="-150 -40 300 200" aria-hidden="true">
            <path className="c-shadow" d={CABLE} />
            <path className="c-edge" d={CABLE} />
            <path className="c-wire" d={CABLE} />
            <path className="c-hi" d={CABLE} />
            <rect className="c-boot" x="8.4" y="-6.4" width="3.2" height="3.6" rx="1" />
            <rect className="c-plug" x="8.9" y="-3" width="2.2" height="3.4" rx="0.5" />
          </svg>
          <div className="ipod">
            <div className="ipod-face">
              <div className="ipod-bezel">
                <canvas ref={cvRef} className="ipod-lcd" role="img" aria-label={`Now playing ${track.title}: ${lines[active]?.text ?? ''}`} />
                <div className="ipod-grid" aria-hidden="true" />
                <div className="ipod-glass" aria-hidden="true" />
              </div>
              {(got !== undefined || !known) && <p className="ipod-hint" role="status">{got !== undefined ? `Getting Vespera ${Math.round(got * 100)}%` : valley && !valley.have ? `MENU gets Vespera (${megabytes(valley.left)})` : 'MENU opens Vespera'}</p>}
              <div className="ipod-wheel" ref={wheelRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
                <div className="ipod-ring-glow" ref={glowRef} aria-hidden="true" />
                <div className="ipod-ring-spot" ref={spotRef} aria-hidden="true" />
                <button type="button" className="ipod-lbl ipod-menu" aria-label="Walk into Vespera, the valley inside the player" onClick={enter}>MENU</button>
                <button type="button" className="ipod-lbl ipod-prev" aria-label="Previous" onClick={() => press('prev')}>
                  <svg viewBox="0 0 24 12"><path d="M11 0v12L3 6zM21 0v12L13 6zM1 0h2v12H1z" /></svg>
                </button>
                <button type="button" className="ipod-lbl ipod-next" aria-label="Next" onClick={() => press('next')}>
                  <svg viewBox="0 0 24 12"><path d="M3 0v12l8-6zM13 0v12l8-6zM21 0h2v12h-2z" /></svg>
                </button>
                <button type="button" className="ipod-lbl ipod-play" aria-label="Play or pause" onClick={() => press('toggle')}>
                  <svg viewBox="0 0 24 12"><path d="M2 0v12l9-6zM15 0h3v12h-3zM20 0h3v12h-3z" /></svg>
                </button>
                <button type="button" ref={centerRef} className="ipod-center" aria-label="Select: play or pause" onClick={() => press('toggle')} />
              </div>
            </div>
            <div className="ipod-sheen" aria-hidden="true"><div ref={sheenRef} /></div>
          </div>
        </div>
      </div>
    </div>
  )
}
