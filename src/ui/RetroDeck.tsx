import { Popover, Slider } from 'radix-ui'
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DotsThree, ImageSquare, Pause, Play, Repeat, RepeatOnce, Shuffle, SkipBack, SkipForward, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react'
import { clock } from '@/core/clock'
import { sendCommand } from '@/core/bridge'
import { spectrum } from '@/core/audio'
import { trackCredits } from '@/core/meta'
import { coverFallback } from '@/core/palette'
import { inRoom, canControl, useRoom } from '@/core/room'
import { lowPower } from '@/core/screen'
import { usePlayback } from '@/state/playback'
import { fmtRemain, fmtTime } from '@/styles/players/timing'
import Recheck from '@/ui/Recheck'
import { playerActions, playerVolume, trackDuration, useMedia, useNarrow } from './playerShared'
import { BARS, drawEq, makeEq, stepEq, strokes } from './retro'
import { useArtCrop } from '@/core/artBox'
import './retro-deck.css'

/**
 * The retro deck: a hi-fi strip in black brushed aluminium. Piano keys that travel and latch, a display
 * with a segment clock and the deck's state, a bar level display, and a spun-metal volume knob. Same
 * jobs and data as the bar. The bars show the sound HibiQ really hears, and rest dark when it hears
 * none (YouTube and Spotify give no levels); nothing is drawn while they rest.
 */
export default function RetroDeck({ audioEl, onArt, albumOpen, reduced }: { audioEl: HTMLAudioElement | null; onArt: () => void; albumOpen: boolean; reduced: boolean }) {
  const { mode, playing, media, track, palette, lyrics } = usePlayback()
  const crop = useArtCrop(track?.artUrl)
  const compact = useNarrow()
  const tiny = useMedia('(max-width: 600px)') // phones: the art and the knob move into the popover
  const [scrub, setScrub] = useState<number | null>(null)
  const [pos, setPos] = useState(0)
  const [, bump] = useState(0) // local audio volume lives on the element; re-render when it moves
  const root = useRef<HTMLDivElement | null>(null)
  const [appEl, setAppEl] = useState<HTMLElement | null>(null)
  const rootRef = useCallback((el: HTMLDivElement | null) => {
    root.current = el
    setAppEl(el?.closest<HTMLElement>('.app') ?? null)
  }, [])
  const posRef = useRef<HTMLSpanElement>(null)
  const remRef = useRef<HTMLSpanElement>(null)
  const eq = useRef<HTMLCanvasElement>(null)
  const titleBox = useRef<HTMLDivElement>(null)
  const titleText = useRef<HTMLSpanElement>(null)

  const roomLive = useRoom(inRoom)
  useRoom((r) => r.role + String(r.open)) // re-render when rights change
  const locked = roomLive && !canControl()

  // the clock and the level bars share one timer: quick while there is sound to show, slow otherwise
  useEffect(() => {
    const now = new Float32Array(BARS)
    const shown = makeEq()
    let lastSec = -1, iv = 0, rate = 0, lit = false, sized = ''
    const paint = () => {
      const cv = eq.current
      if (!cv) return
      const k = Math.min(2, devicePixelRatio || 1) * (parseFloat(getComputedStyle(root.current!).zoom) || 1)
      const size = `${Math.round(cv.clientWidth * k)}x${Math.round(cv.clientHeight * k)}`
      if (size !== sized) [cv.width, cv.height] = size.split('x').map(Number), (sized = size)
      drawEq(cv.getContext('2d')!, shown, cv.width, cv.height, getComputedStyle(cv).color)
    }
    const tick = () => {
      const p = clock.position()
      const sec = Math.floor(p / 1000)
      if (sec !== lastSec) {
        lastSec = sec
        const dur = trackDuration(audioEl)
        if (posRef.current) posRef.current.textContent = fmtTime(p)
        if (remRef.current) remRef.current.textContent = dur ? fmtRemain(p, dur) : '-0:00'
        setPos(sec * 1000)
      }
      const el = root.current
      const live = !!el && !!eq.current && clock.isPlaying() && !reduced && !document.hidden && !el.closest('.idle') && spectrum(now)
      if (!live) now.fill(0)
      if (live || lit) {
        lit = stepEq(shown, now, rate || 60)
        paint()
      }
      const want = live || lit ? (lowPower() ? 120 : 60) : 250
      if (rate !== want) {
        clearInterval(iv)
        rate = want
        iv = window.setInterval(tick, rate)
      }
    }
    paint()
    tick()
    const ro = new ResizeObserver(paint)
    if (eq.current) ro.observe(eq.current)
    return () => { clearInterval(iv); ro.disconnect() }
  }, [audioEl, reduced, tiny, palette])

  useEffect(() => {
    if (!audioEl) return
    const on = () => bump((n) => n + 1)
    audioEl.addEventListener('volumechange', on)
    return () => audioEl.removeEventListener('volumechange', on)
  }, [audioEl])

  // the readout scrolls a title that does not fit, there and back, while the deck plays
  const title = track ? `${track.title}  ·  ${trackCredits(track)}` : ''
  useLayoutEffect(() => {
    const box = titleBox.current
    const text = titleText.current
    if (!box || !text) return
    const fit = () => {
      const over = text.scrollWidth - box.clientWidth
      box.classList.toggle('scrolls', over > 4)
      box.style.setProperty('--dist', `${Math.max(0, over)}px`)
      box.style.setProperty('--dur', `${Math.max(7, 3 + over / 28).toFixed(1)}s`)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    return () => ro.disconnect()
  }, [title, compact])

  if (mode === 'none' || !track) return null

  const act = playerActions(audioEl)
  const c = act.controls
  const desktop = act.desktop
  const duration = trackDuration(audioEl)
  const vol = playerVolume(audioEl)
  const estimated = lyrics.status === 'ready' && lyrics.lyrics.timing === 'estimated'
  const still = reduced || lowPower()
  const art = track.artUrl ?? coverFallback(palette, track.id)
  const knob$ = vol.volume !== null && (
    <Knob
      value={vol.muted ? 0 : vol.volume}
      onChange={(v) => {
        vol.setVolume(v)
        if (vol.muted && v > 0) vol.setMuted(false)
        bump((n) => n + 1)
      }}
    />
  )

  const mute$ = vol.volume !== null && (
    <button className={`rd-push ${vol.muted ? 'on' : ''}`} aria-label={vol.muted ? 'Unmute (M)' : 'Mute (M)'} aria-pressed={vol.muted} onClick={() => vol.setMuted(!vol.muted)}>
      {vol.muted ? <SpeakerSlash size={15} weight="bold" /> : <SpeakerHigh size={15} weight="bold" />}
    </button>
  )
  const shuffle$ = act.canShuffle && (
    <button className={`rd-push ${act.shuffled ? 'on' : ''}`} aria-pressed={act.shuffled} aria-label="Shuffle" onClick={act.shuffle}>
      <Shuffle size={15} weight="bold" />
    </button>
  )
  const repeat$ = desktop && c.repeat && (
    <button
      className={`rd-push ${media?.repeat && media.repeat !== 'none' ? 'on' : ''}`}
      aria-label={`Repeat: ${media?.repeat ?? 'none'}`}
      onClick={() => void sendCommand({ cmd: 'repeat', mode: media?.repeat === 'none' ? 'list' : media?.repeat === 'list' ? 'track' : 'none' })}
    >
      {media?.repeat === 'track' ? <RepeatOnce size={15} weight="bold" /> : <Repeat size={15} weight="bold" />}
    </button>
  )

  return (
    <div
      ref={rootRef}
      className={`retro-deck ${compact ? 'compact' : ''} ${locked ? 'locked' : ''} ${playing ? 'playing' : ''} ${still ? 'still' : ''}`}
      role="group"
      aria-label="Playback"
      title={locked ? 'In a room: only admins can control playback. Volume is yours.' : undefined}
    >
      {!tiny && (
        <button className={`rd-art ${albumOpen ? 'on' : ''}`} onClick={onArt} aria-pressed={albumOpen} aria-label={albumOpen ? 'Back to lyrics (V)' : 'Show the album (V)'} title={albumOpen ? 'Back to lyrics' : 'Show the album'}>
          <img src={art} alt="" style={crop} draggable={false} />
        </button>
      )}

      <div className="rd-window">
        <div className="rd-clock">
          <span ref={posRef} className="rd-time sr">{fmtTime(pos)}</span>
          <Digits text={fmtTime(pos)} />
          <span className="rd-ann" aria-hidden="true">
            <b className={playing ? 'lit' : ''}>PLAY</b>
            <b className={!playing ? 'lit' : ''}>PAUSE</b>
            {locked && <b className="lit">LOCK</b>}
          </span>
        </div>
        <div className="rd-song">
          <div className="rd-line">
            <div ref={titleBox} className="rd-title" title={title}>
              <span ref={titleText}>{title}</span>
            </div>
            {estimated && <span className="rd-est" title="Lyric timing is estimated">EST</span>}
          </div>
          <div className="rd-line">
            <Slider.Root
              className="rd-seek"
              value={[scrub ?? Math.min(pos, duration || pos)]}
              max={Math.max(1, duration)}
              step={1000}
              disabled={!duration || locked || (desktop && !c.seek)}
              onValueChange={(v) => setScrub(v[0])}
              onValueCommit={(v) => {
                act.seekTo(v[0])
                setScrub(null)
              }}
              aria-label="Seek"
            >
              <Slider.Track className="rd-seek-track">
                <Slider.Range className="rd-seek-range" />
              </Slider.Track>
              <Slider.Thumb className="rd-seek-thumb" aria-label="Seek position" />
            </Slider.Root>
            <span ref={remRef} className="rd-time rem">{duration ? fmtRemain(pos, duration) : '-0:00'}</span>
          </div>
        </div>
      </div>

      {!tiny && (
        <div className="rd-levels" title="Levels of the sound HibiQ can hear. They rest when it hears none." aria-hidden="true">
          <canvas ref={eq} />
        </div>
      )}

      <div className="rd-keys">
        <button className="rd-key" aria-label="Previous track (Shift+Left)" onClick={act.prev} disabled={locked || !act.canPrev}>
          <SkipBack size={18} weight="fill" />
        </button>
        <button className="rd-key play" data-latched={playing || undefined} aria-label={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={act.toggle} disabled={locked || (desktop && !(playing ? c.pause : c.play))}>
          <span className="rd-led" aria-hidden="true" />
          {playing ? <Pause size={20} weight="fill" /> : <Play size={20} weight="fill" />}
        </button>
        <button className="rd-key" aria-label="Next track (Shift+Right)" onClick={act.next} disabled={locked || !act.canNext}>
          <SkipForward size={18} weight="fill" />
        </button>
      </div>

      {!tiny && knob$}

      {compact ? (
        <Popover.Root>
          <Popover.Trigger asChild>
            <button className="rd-push" aria-label="More controls" title="More controls">
              <DotsThree size={18} weight="bold" />
            </button>
          </Popover.Trigger>
          <Popover.Portal container={appEl}>
            <Popover.Content className="rd-pop" side="top" align="end" sideOffset={12} collisionPadding={10}>
              {tiny && knob$}
              {tiny && (
                <button className={`rd-push ${albumOpen ? 'on' : ''}`} onClick={onArt} aria-pressed={albumOpen} aria-label={albumOpen ? 'Back to lyrics (V)' : 'Show the album (V)'}>
                  <ImageSquare size={15} weight="bold" />
                </button>
              )}
              {mute$}
              {shuffle$}
              {repeat$}
              <Recheck className="rd-recheck" />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      ) : (
        <div className="rd-aux">
          {mute$}
          {shuffle$}
          {repeat$}
          <Recheck className="rd-recheck" />
        </div>
      )}
    </div>
  )
}

/* ---------------- segment clock ---------------- */

const SEG = ['M2 1h8l-1.6 2h-4.8z', 'M11 2v7l-2-1.4V3.6z', 'M11 11v7l-2-1.6v-4z', 'M2 19h8l-1.6-2h-4.8z', 'M1 11v7l2-1.6v-4z', 'M1 2v7l2-1.4V3.6z', 'M2 10l1.4-1h5.2l1.4 1-1.4 1H3.4z']
/** The elapsed time in seven-segment digits; unlit strokes stay faintly visible, like the real thing. */
const Digits = memo(function Digits({ text }: { text: string }) {
  let x = 0
  const parts = [...text.padStart(5, ' ')].map((ch, i) => {
    const at = x
    x += ch === ':' ? 6 : 14
    if (ch === ':') return <path key={i} transform={`translate(${at} 0)`} d="M1 5h3v3H1zM1 12h3v3H1z" />
    const on = strokes(ch)
    return <g key={i} transform={`translate(${at} 0)`}>{SEG.map((d, k) => <path key={k} d={d} className={on.includes(String(k)) ? '' : 'off'} />)}</g>
  })
  return <svg className="rd-digits" viewBox={`0 0 ${x - 2} 20`} aria-hidden="true">{parts}</svg>
})

/* ---------------- volume knob ---------------- */

function Knob({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; v: number } | null>(null)
  const cur = useRef(value)
  cur.current = value
  const set = useCallback((v: number) => onChange(Math.round(Math.min(1, Math.max(0, v)) * 50) / 50), [onChange])
  const setRef = useRef(set)
  setRef.current = set

  // wheel needs a non-passive listener to keep the page still
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      setRef.current(cur.current + (e.deltaY < 0 ? 0.04 : -0.04))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  return (
    <div
      ref={ref}
      className="rd-knob"
      role="slider"
      tabIndex={0}
      aria-label="Volume"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-valuetext={`${Math.round(value * 100)}%`}
      title="Volume: drag, scroll or use the arrow keys"
      style={{ '--v': value } as React.CSSProperties}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, y: e.clientY, v: value }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (d) set(d.v + (d.y - e.clientY + (e.clientX - d.x)) / 140)
      }}
      onPointerUp={() => void (drag.current = null)}
      onPointerCancel={() => void (drag.current = null)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 0.1 : 0.04
        const next = { ArrowUp: value + step, ArrowRight: value + step, ArrowDown: value - step, ArrowLeft: value - step, PageUp: value + 0.1, PageDown: value - 0.1, Home: 0, End: 1 }[e.key]
        if (next === undefined) return
        e.preventDefault()
        e.stopPropagation()
        set(next)
      }}
    >
      <span className="rd-knob-cap">
        <i className="rd-knob-mark" />
      </span>
    </div>
  )
}
