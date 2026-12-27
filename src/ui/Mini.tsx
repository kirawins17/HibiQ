import { useEffect, useRef, useState } from 'react'
import { ArrowsOut, Heart, Pause, Play, PushPin, PushPinSlash, SkipBack, SkipForward } from '@phosphor-icons/react'
import { clock } from '@/core/clock'
import { primaryArtist, toggleLike, useTaste, likedKeys, songKey } from '@/core/taste'
import { AnimatePresence, motion } from 'motion/react'
import { sendCommand } from '@/core/bridge'
import { togglePause } from '@/core/session'
import { useFrame } from '@/styles/shared'
import { usePlayback } from '@/state/playback'
import { toggleMain, useMainNow, type MiniNow } from '@/core/miniLink'
import { trackCredits } from '@/core/meta'
import { coverFallback } from '@/core/palette'
import { MINI_DEFAULT, useShellPrefs } from '@/core/shellPrefs'
import './mini.css'

type Lines = { s: number; t: string }[]
/** the song's own clock: the PC player's (this window's clock), or the main window's, run on from its last report */
type Time = { pos: () => number; lyric: () => number }
const pcTime: Time = { pos: () => clock.position(), lyric: () => clock.now() }
const ownTime = (o: MiniNow): Time => {
  const pos = () => (o.pos ?? 0) + (o.playing && o.at ? Date.now() - o.at : 0)
  return { pos, lyric: () => pos() - (o.off ?? 0) }
}
const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((Math.max(0, ms) / 1000) % 60)).padStart(2, '0')}`

/** the line being sung, and (large size) the one after it waiting underneath */
function Sung({ lines, time, reduced, fallback, ahead }: { lines: Lines; time: Time; reduced: boolean; fallback: string; ahead: boolean }) {
  const at = () => {
    const t = time.lyric()
    let i = -1
    for (let k = 0; k < lines.length && lines[k].s <= t; k++) i = k
    return i
  }
  const [i, setI] = useState(at)
  useFrame(() => {
    const n = at()
    if (n !== i) setI(n)
  })
  const text = lines[i]?.t || fallback
  const next = lines[i + 1]?.t
  return (
    <>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.p
          key={i}
          className="mini-line"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10, filter: 'blur(6px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10, filter: 'blur(6px)' }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          {text || ' '}
        </motion.p>
      </AnimatePresence>
      {ahead && <p className="mini-next" aria-hidden="true">{next ?? ' '}</p>}
    </>
  )
}

/**
 * The song's progress as a line of light running round the whole capsule, clockwise from the top
 * left, over a faint track. Drawn every frame straight on the SVG (no React renders). In desktop
 * mode the capsule's bottom edge is also a slider that seeks, and the arrow keys move it.
 */
function Ring({ duration, time, canSeek, size }: { duration: number; time: Time; canSeek: boolean; size: string }) {
  const box = useRef<HTMLDivElement>(null)
  const run = useRef<SVGRectElement>(null)
  const head = useRef<SVGCircleElement>(null)
  const clockTxt = useRef<HTMLSpanElement>(null)
  const [wh, setWh] = useState<[number, number]>([0, 0])
  const [, tick] = useState(0)
  useEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(() => setWh([el.clientWidth, el.clientHeight]))
    ro.observe(el)
    // the slider's spoken value only needs a refresh every few seconds
    const t = setInterval(() => tick((x) => x + 1), 5000)
    return () => { ro.disconnect(); clearInterval(t) }
  }, [])
  const [w, h] = wh
  const inset = 1.5
  const r = Math.max(0, h / 2 - inset)
  useFrame(() => {
    if (!duration || !run.current) return
    const f = Math.min(1, Math.max(0, time.pos() / duration))
    run.current.style.strokeDashoffset = String(1 - f)
    if (clockTxt.current) clockTxt.current.textContent = `${fmt(time.pos())} / ${fmt(duration)}`
    // the bright head: where the line has got to, found on the rect's own outline
    if (head.current && w > 0) {
      const p = run.current.getPointAtLength(f * run.current.getTotalLength())
      head.current.setAttribute('cx', p.x.toFixed(1))
      head.current.setAttribute('cy', p.y.toFixed(1))
      head.current.style.opacity = f > 0.002 && f < 0.998 ? '1' : '0'
    }
  })
  const seek = (ms: number) => void sendCommand({ cmd: 'seek', ms: Math.round(Math.min(duration, Math.max(0, ms))) })
  const pos = time.pos()
  return (
    <>
      <div ref={box} className="mini-ring" aria-hidden="true">
        {w > 0 && duration > 0 && (
          <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
            <rect className="mini-ring-track" x={inset} y={inset} width={w - inset * 2} height={h - inset * 2} rx={r} />
            {/* a rect's outline starts at the top left where its corner curve ends: the line starts there */}
            <rect ref={run} className="mini-ring-run" x={inset} y={inset} width={w - inset * 2} height={h - inset * 2} rx={r} pathLength={1} />
            <circle ref={head} className="mini-ring-head" r={size === 'small' ? 2.4 : 3} />
          </svg>
        )}
      </div>
      {size === 'large' && duration > 0 && <span ref={clockTxt} className="mini-time" aria-hidden="true" />}
      {duration > 0 && (
        <div
          className={`mini-scrub ${canSeek ? 'can' : ''}`}
          role={canSeek ? 'slider' : 'progressbar'}
          aria-label="Song position"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration / 1000)}
          aria-valuenow={Math.round(pos / 1000)}
          aria-valuetext={`${fmt(pos)} of ${fmt(duration)}`}
          tabIndex={canSeek ? 0 : undefined}
          onPointerDown={canSeek ? (e) => { const b = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - b.left) / b.width) * duration) } : undefined}
          onKeyDown={canSeek ? (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); seek(clock.position() + (e.key === 'ArrowRight' ? 5000 : -5000)) } } : undefined}
        />
      )}
    </>
  )
}

/**
 * The shell tells the capsule when the pointer is over its window: on Windows a drag region gets
 * no mouse events, so CSS :hover alone would never fire there.
 */
function useShellHover() {
  const [on, setOn] = useState(false)
  useEffect(() => window.hibiq?.onShell((m) => m.type === 'hover' && setOn(!!(m as { on?: boolean }).on)), [])
  return on
}

/** a glass button: the press gives like gel (skipped with motion turned off) */
function Glass({ className = '', reduced, onClick, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { reduced: boolean }) {
  return (
    <button
      type="button"
      className={`mini-btn ${className}`}
      onClick={(e) => {
        if (!reduced) e.currentTarget.animate({ scale: ['1 1', '1.08 .88', '.96 1.05', '1 1'] }, { duration: 380, easing: 'cubic-bezier(.3, .7, .3, 1)' })
        onClick?.(e)
      }}
      {...rest}
    >
      {children}
    </button>
  )
}

/**
 * Mini player: a draggable glass capsule, always on top (the window itself is frameless and
 * transparent). The song's progress runs round its edge. Each size adds to the one before:
 * small is the cover, the sung line and play; medium adds the song's name, skip (when the player
 * allows it) and like; large adds the next line waiting below and the time. Controls rise in on
 * hover; double-click or the expand button returns to the full view.
 */
export default function Mini({ reduced, audioEl }: { reduced: boolean; audioEl: HTMLAudioElement | null }) {
  const pc = usePlayback()
  // the app's own song (played in the main window) wins; otherwise the mini follows this PC
  const own = useMainNow()
  const { mode } = pc
  const track = own ? own.track : pc.track
  const playing = own ? own.playing : pc.playing
  const palette = own ? own.palette : pc.palette
  const time = own ? ownTime(own) : pcTime
  const lines: Lines | null = own
    ? own.lines ?? null
    : pc.lyrics.status === 'ready' ? pc.lyrics.lyrics.lines.filter((l) => l.text.trim()).map((l) => ({ s: l.start, t: l.text })) : null
  const [prefs] = useShellPrefs()
  const hover = useShellHover()
  const mini = prefs?.mini ?? MINI_DEFAULT
  const size = mini.size
  const toggle = () => (own ? toggleMain() : mode === 'desktop' ? void sendCommand({ cmd: 'toggle' }) : togglePause(audioEl ?? undefined))
  const media = own ? null : pc.media
  const skip = size !== 'small' && mode === 'desktop' && !own && !!(media?.controls?.next || media?.controls?.prev)
  const events = useTaste((s) => s.events)
  const liked = !!track && likedKeys(events).has(songKey(track.title, primaryArtist(trackCredits(track))))
  const [pinned, setPinned] = useState(true)
  useEffect(() => { if (prefs?.miniPinned !== undefined) setPinned(prefs.miniPinned) }, [prefs?.miniPinned])
  const pin = () => {
    window.hibiq?.pinMini?.(!pinned)
    setPinned(!pinned)
  }
  const duration = track?.durationMs || media?.durationMs || 0
  return (
    <div
      className={`mini glass size-${size} ${hover ? 'hover' : ''} ${playing ? 'playing' : ''}`}
      onDoubleClick={() => window.hibiq?.expand?.()}
      style={{ '--accent': palette.vivid, '--mini-alpha': mini.opacity } as React.CSSProperties}
    >
      <span className="mini-cover">
        {track ? <img className="mini-art" src={track.artUrl ?? coverFallback(palette, track.id)} alt="" /> : <div className="mini-art empty" />}
      </span>
      <div className="mini-text">
        {lines?.length
          ? <Sung lines={lines} time={time} reduced={reduced} fallback={track?.title ?? ''} ahead={size === 'large'} />
          : <p className="mini-line">{track?.title ?? 'Nothing playing'}</p>}
        {size !== 'small' && <p className="mini-meta">{track ? `${track.title} · ${trackCredits(track)}` : 'Play something to start'}</p>}
      </div>
      <div className="mini-controls">
        {skip && (
          <Glass reduced={reduced} className="ghost" aria-label="Previous" disabled={!media?.controls?.prev} onClick={() => void sendCommand({ cmd: 'prev' })}>
            <SkipBack size={15} weight="fill" />
          </Glass>
        )}
        <Glass reduced={reduced} className="main" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle} disabled={!track}>
          {playing ? <Pause size={18} weight="fill" /> : <Play size={18} weight="fill" />}
        </Glass>
        {skip && (
          <Glass reduced={reduced} className="ghost" aria-label="Next" disabled={!media?.controls?.next} onClick={() => void sendCommand({ cmd: 'next' })}>
            <SkipForward size={15} weight="fill" />
          </Glass>
        )}
        {size !== 'small' && (
          <Glass reduced={reduced} className="ghost" aria-label={liked ? 'Unlike' : 'Like'} aria-pressed={liked} disabled={!track} onClick={() => track && toggleLike({ title: track.title, artist: primaryArtist(trackCredits(track)), id: track.id })}>
            <Heart size={16} weight={liked ? 'fill' : 'bold'} />
          </Glass>
        )}
        <Glass reduced={reduced} className="ghost" aria-label={pinned ? 'Stop keeping on top' : 'Keep on top'} aria-pressed={pinned} onClick={pin}>
          {pinned ? <PushPin size={16} weight="fill" /> : <PushPinSlash size={16} weight="bold" />}
        </Glass>
        <Glass reduced={reduced} className="ghost" aria-label="Back to full view" onClick={() => window.hibiq?.expand?.()}>
          <ArrowsOut size={16} weight="bold" />
        </Glass>
      </div>
      {track && <Ring duration={duration} time={time} canSeek={mode === 'desktop' && !own && !!media?.controls?.seek} size={size} />}
    </div>
  )
}
