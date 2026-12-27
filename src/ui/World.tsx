import { useEffect, useRef, useState } from 'react'
import { clock } from '@/core/clock'
import { frameCap, limitFrames } from '@/core/frames'
import { lineAt } from '@/core/lyrics/lrc'
import type { Line, Lyrics, Track } from '@/core/lyrics/types'
import type { Palette } from '@/core/palette'
import { lowPower } from '@/core/screen'
import { showToast } from '@/state/toast'
import { closeWorld, useWorld, type Box } from '@/state/world'
import { playPause, seek, skip } from '@/ui/commands'
import { useRoom, walk } from '@/core/room'
import { walkerList, type Walk } from '@/core/walkers'
import { playIndex, usePlayer } from '@/ui/search/player'
import { usePlayback } from '@/state/playback'
import { isLiked, primaryArtist, toggleLike, useTaste } from '@/core/taste'
import { trackCredits } from '@/core/meta'
import { playerVolume } from '@/ui/playerShared'
import { beatLevel } from '@/styles/players/timing'
import './world.css'

/** what Vespera offers when it runs inside HibiQ (window.vespera, game-src/src/main.js) */
interface Game {
  on: ((cmd: 'next' | 'prev' | 'toggle' | 'exit' | 'pick' | 'line' | 'seek' | 'volume' | 'like' | 'open', n?: number) => void) | null
  /** the volume, 0 to 1 (null when HibiQ cannot change it), and whether the song is loved */
  player(d: { vol: number | null; liked: boolean }): void
  song(d: { title: string; artist: string; art?: string; pal: string[]; len: number }): void
  /** the player's Songs screen; `locked` says why picking one does nothing */
  songs(d: { list: { title: string; artist: string }[]; at: number; note: string; locked?: string }): void
  people(list: { id: string; name: string; p: Walk }[]): void
  me(): Walk
  esc(): void
  /** leaving for good: stop, close the sound, give the graphics card its memory back */
  end(): void
  lines(l: string[]): void
  tick(pos: number, line: number, part: number, playing: boolean, beat: boolean): void
}
type GameWindow = Window & { vespera?: Game }

/** how much of the line has been sung, 0..1, by its letters */
export function sung(line: Line | undefined, t: number): number {
  if (!line) return 1
  const all = line.words.reduce((n, w) => n + w.text.length, 0)
  if (!all) return Math.min(1, Math.max(0, (t - line.start) / Math.max(1, line.end - line.start)))
  let done = 0
  for (const w of line.words) done += w.text.length * Math.min(1, Math.max(0, (t - w.start) / Math.max(1, w.end - w.start)))
  return done / all
}

const ZOOM = { duration: 900, easing: 'cubic-bezier(.65,0,.2,1)', fill: 'both' } as const
/** the whole stage, laid over the player's little screen */
const over = (b: Box) => ({ transform: `translate(${b.x}px, ${b.y}px) scale(${b.w / innerWidth}, ${b.h / innerHeight})` })

/** the game's own title letters, wanted before the screen starts to grow */
let sail: Promise<unknown> | null = null
const loadSail = () => (sail ??= new FontFace('Sail', 'url(./vespera/fonts/sail-latin-400-normal.woff2)').load().then((f) => document.fonts.add(f), () => (sail = null)))

/** the same picture as the game's loading screen (#start in its index.html), so there is one way in from the first moment */
function Cover() {
  const low = (() => { try { return localStorage.getItem('vespera.gfx') === 'low' } catch { return false } })()
  return (
    <div className={`world-cover${low ? ' low' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 1440 400" preserveAspectRatio="none">
        <path fill="#5a2c52" d="M0 210C150 120 260 190 390 150s220-110 360-40 210 20 330-20 250-40 360 60v250H0z"/>
        <path fill="#3a2046" d="M0 270c140-60 250 10 400-20s240-90 390-40 230 50 350 10 210-30 300 20v160H0z"/>
        <path fill="#1c1230" d="M0 330c180-50 320 10 520-10s300-50 480-10 300 30 440-10v100H0z"/>
      </svg>
      <div className="world-card">
        <p className="world-name">{[...'Vespera'].map((c, i) => <span key={i} style={{ animationDelay: `${i * 0.22}s` }}>{c}</span>)}</p>
        <p className="world-sub">a quiet forest that keeps the music for you</p>
        <p className="world-prog">Loading the world</p>
      </div>
    </div>
  )
}

/**
 * Vespera: the Click Wheel's screen grows until you stand in it, a valley to walk through where the
 * song playing in HibiQ floats line by line and shows on the player in your hand. It runs in its own
 * frame, so leaving drops all of it (its 3D context and pictures) in one go. While it is up the rest
 * of HibiQ is hidden and nearly idle; the YouTube window is the one thing that stays in view.
 */
export default function World({ style, track, lyrics, palette, audioEl, reduced }: { style: string; track: Track | null; lyrics: Lyrics | null; palette: Palette; audioEl: HTMLAudioElement | null; reduced: boolean }) {
  const from = useWorld((s) => s.from)
  const [up, setUp] = useState(false) // stays true while it shrinks back into the player
  const [load, setLoad] = useState(false) // the game loads once the zoom is done, or it would stutter
  const [shown, setShown] = useState(false) // the game's own loading screen can be seen: it has its letters
  const [cover, setCover] = useState(true)
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  // worked out once: HibiQ turning its own quality down later must not load the valley again
  const src = useRef('')
  if (load && !src.current) src.current = `./vespera/index.html?hibiq${lowPower() ? '&suggest=low' : ''}`
  const game = useRef<Game | null>(null)
  const now = useRef({ track, lyrics, palette, audioEl })
  now.current = { track, lyrics, palette, audioEl }

  const tellSong = () => {
    const { track: t, palette: p } = now.current
    game.current?.song({ title: t?.title ?? 'HibiQ', artist: t?.artist ?? '', art: t?.artUrl, len: (t?.durationMs ?? 0) / 1000, pal: [p.vivid, p.vivid2, p.colors[2]] })
  }
  // a member of a group sees the host's queue, and cannot pick from it
  const tellSongs = () => {
    const room = useRoom.getState()
    const { queue, index } = usePlayer.getState()
    const row = (q: { title: string; artist: string }) => ({ title: q.title, artist: q.artist })
    const note = 'No songs in the queue\nAdd some in HibiQ'
    if ((room.status === 'live' || room.status === 'reconnecting') && room.role !== 'owner') {
      const now = room.state?.track
      game.current?.songs({ list: [...(now ? [row(now)] : []), ...room.queue.map(row)], at: now ? 0 : -1, note, locked: 'The host picks the songs here' })
    } else game.current?.songs({ list: usePlayback.getState().mode === 'mix' ? queue.map(row) : [], at: index, note })
  }
  const tellPlayer = () => {
    const t = now.current.track
    game.current?.player({ vol: playerVolume(now.current.audioEl).volume, liked: !!t && isLiked(t.title, primaryArtist(trackCredits(t))) })
  }
  const tellLines = () => game.current?.lines((now.current.lyrics?.lines ?? []).map((l) => l.text))

  // the zoom, both ways
  useEffect(() => {
    if (from) return setUp(true)
    const el = box.current
    if (!up || !el) return
    document.querySelector('.app')?.classList.remove('in-world')
    const b = lastFrom.current?.()
    const a = el.animate(reduced || !b ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none', opacity: 1 }, { ...over(b), opacity: 1 }], reduced ? { duration: 160, fill: 'both' } : ZOOM)
    a.onfinish = () => {
      try {
        ;(frame.current?.contentWindow as GameWindow | null | undefined)?.vespera?.end() // also while it is still loading
      } finally {
        setUp(false)
      }
      window.setTimeout(() => window.hibiq?.tidy?.(), 400) // its frame is off the page by then
    }
    return () => a.cancel()
  }, [from]) // eslint-disable-line react-hooks/exhaustive-deps
  const lastFrom = useRef(from)
  if (from) lastFrom.current = from
  useEffect(() => {
    const el = box.current
    if (!up || !el) return
    const b = lastFrom.current?.()
    const a = el.animate(reduced || !b ? [{ opacity: 0 }, { opacity: 1 }] : [over(b), { transform: 'none' }], reduced ? { duration: 160 } : { duration: ZOOM.duration, easing: ZOOM.easing })
    const app = document.querySelector('.app')
    const was = frameCap()
    a.onfinish = () => {
      if (!useWorld.getState().from) return
      setLoad(true)
      app?.classList.add('in-world')
      limitFrames(10)
    }
    return () => {
      a.cancel()
      app?.classList.remove('in-world')
      limitFrames(was)
    }
  }, [up]) // eslint-disable-line react-hooks/exhaustive-deps
  // Esc leaves at any moment: once the game runs the key is its own, until then it lands here
  useEffect(() => {
    if (!from) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      // once you walk in it, leaving takes two, wherever the keys go
      if (game.current) game.current.esc()
      else closeWorld()
    }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  }, [from])
  // another style has no such player, so no world either. A song change is no reason to leave: between two
  // songs the player is off the page for a moment, and there may be no track at all
  useEffect(() => void (style === 'ipod' ? loadSail() : closeWorld()), [style])

  // hand the game the song, then the place in it on every one of its own frames
  const ready = () => {
    const w = frame.current?.contentWindow as GameWindow | null
    if (!w?.vespera) return void (showToast('The valley could not be opened'), closeWorld())
    const g = (game.current = w.vespera)
    // in the app the window's own buttons have the corner: the map goes below them
    const side = w.document.getElementById('side')
    if (side && document.querySelector('.shell')) side.style.top = '42px'
    g.on = (cmd, n = 0) => {
      if (cmd === 'exit') closeWorld()
      else if (cmd === 'open') window.hibiq?.tidy?.() // the valley stands: what loading it left behind can go
      else if (cmd === 'pick') playIndex(n)
      else if (cmd === 'seek') seek(n * 1000, now.current.audioEl, showToast)
      else if (cmd === 'line') seek(now.current.lyrics?.lines[n]?.start ?? 0, now.current.audioEl, showToast)
      else if (cmd === 'volume') playerVolume(now.current.audioEl).setVolume(n)
      else if (cmd === 'like') {
        const t = now.current.track
        if (t) toggleLike({ title: t.title, artist: primaryArtist(trackCredits(t)), id: t.id })
      } else if (cmd === 'toggle') playPause(now.current.audioEl, showToast)
      else skip(cmd === 'next' ? 1 : -1, now.current.audioEl, showToast)
    }
    tellSong()
    tellLines()
    tellSongs()
    tellPlayer()
    let high = false
    const step = () => {
      if (frame.current?.contentWindow !== w) return
      const t = clock.now()
      const lines = now.current.lyrics?.lines ?? []
      const i = lines.length ? lineAt(lines, t) : -1
      const level = beatLevel(lines[i], t)
      const beat = level > 0.6 && !high
      high = level > (high ? 0.35 : 0.6)
      g.tick(Math.max(0, clock.position()) / 1000, i, sung(lines[i], t), clock.isPlaying(), beat)
      w.requestAnimationFrame(step)
    }
    w.requestAnimationFrame(step)
    w.focus()
    const show = () => frame.current?.contentWindow === w && setShown(true)
    void w.document.fonts.load('400 40px Sail').then(show, show)
  }
  // the queue, and the people of the group who walk here too
  useEffect(() => {
    if (!load) return
    const off = [usePlayer.subscribe(tellPlayer), usePlayback.subscribe(tellPlayer), useTaste.subscribe(tellPlayer), usePlayer.subscribe((s, o) => (s.queue !== o.queue || s.index !== o.index) && tellSongs()), useRoom.subscribe((s, o) => (s.queue !== o.queue || s.state !== o.state || s.role !== o.role) && tellSongs())]
    const iv = window.setInterval(() => {
      const g = game.current
      if (!g) return
      const { me, members } = useRoom.getState()
      if (me) walk(g.me())
      g.people(me ? walkerList().flatMap(([id, p]) => { const m = id !== me && members.find((x) => x.id === id); return m ? [{ id, name: m.name, p }] : [] }) : [])
    }, 100)
    return () => {
      off.forEach((f) => f())
      clearInterval(iv)
      walk(null)
    }
  }, [load]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(tellSong, [track?.id, palette]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => void tellLines(), [lyrics])
  useEffect(() => {
    if (up) return
    game.current = null // let go already, just before its frame left the page
    setLoad(false)
    setShown(false)
    setCover(true)
    window.focus() // the keys were the game's: hand them back
  }, [up])

  if (!up) return null
  return (
    <div className="world" ref={box} role="dialog" aria-label="Vespera">
      {cover && <Cover />}
      {load && <iframe ref={frame} className={shown ? 'shown' : undefined} onTransitionEnd={() => setCover(false)} title="Vespera, the valley inside the player" src={src.current} allow="autoplay" onLoad={ready} />}
    </div>
  )
}
