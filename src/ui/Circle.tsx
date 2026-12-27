import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowsClockwise, Check, Cloud, CloudFog, CloudLightning, CloudRain, CloudSlash, CloudSnow, CloudSun, Disc, Heart, ImageSquare, Minus, Moon, MusicNotes, Pause, Play, Plus, Rows, Shuffle, SkipBack, SkipForward, Sun, WarningCircle } from '@phosphor-icons/react'
import { useArtCrop } from '@/core/artBox'
import { clock } from '@/core/clock'
import { trackCredits } from '@/core/meta'
import { coverFallback } from '@/core/palette'
import { useMix } from '@/core/mixer'
import { inRoom, canControl, useRoom } from '@/core/room'
import { likedKeys, primaryArtist, songKey, toggleLike, useTaste } from '@/core/taste'
import { mark } from '@/state/actionFx'
import { usePlayback } from '@/state/playback'
import { useHistory } from '@/state/history'
import { useSettings } from '@/state/settings'
import { fmtTime } from '@/styles/players/timing'
import Bend from './Bend'
import { nudgeOffset } from './commands'
import { groovePath } from './groove'
import { gel } from './Liquid'
import { playerActions, trackDuration, useMedia } from './playerShared'
import { phaseFor, triggerRecheck, type RecheckPhase } from './Recheck'
import { makeRoom } from './search/tile'
import { playIndex, usePlayer } from './search/player'
import './circle.css'

/** the queue slides out when the pointer is this near the record's edge, and goes back past FAR (px) */
const NEAR = 18
const FAR = 330

/** Should the queue be out, with the pointer `d` from the record's middle and its radius `r`? */
const queueOut = (d: number, r: number, out: boolean) => d < r + (out ? FAR : NEAR)

/** how far Now Playing lies over the record, and its height (px); circle.css has the same two */
const OVER = 42, TALL = 68
/** the pieces along the record's edge lean with it by this much of their angle; circle.css has it too */
const LEAN = 0.28
/** the light on the glass's rims is followed this far from the pointer (px) */
const LIT = 460

/**
 * The circle player. At rest it is a small record in the bottom-left corner. Now Playing is a slab of glass
 * lying over the record's rim, with the song's own groove cut into it, and the buttons are drops of the same
 * glass beside it, all inside the strip every style keeps free for the player (--bar-safe), so it never
 * covers a lyric. When the pointer comes near, the keyboard reaches it, or on a tap, the record grows, the
 * drops roll onto its rim and what comes next slides out from under it. Pressing Now Playing fans more
 * controls out from behind the glass, in the queue's place. It is honest: the app's own queue when it has one (a
 * press plays the song), Automix's "up next", otherwise the songs heard this session (Spotify Free does
 * not expose its queue).
 */
export default function Circle({ audioEl, onArt, reduced }: { audioEl: HTMLAudioElement | null; onArt: () => void; reduced: boolean }) {
  const { mode, playing, track, palette } = usePlayback()
  const history = useHistory((h) => h.list)
  const mix = useMix()
  const own = usePlayer((p) => (p.active ? p.queue : null))
  const ownAt = usePlayer((p) => p.index)
  const weatherCity = useSettings((s) => s.weatherCity)
  const lyrics = usePlayback((s) => s.lyrics)
  const events = useTaste((x) => x.events)
  const ring = useRef<SVGCircleElement>(null)
  const lit = useRef<SVGSVGElement>(null)
  const time = useRef<HTMLSpanElement>(null)
  const now = useRef<HTMLButtonElement>(null)
  const roomLive = useRoom(inRoom)
  useRoom((r) => r.role + String(r.open))
  const locked = roomLive && !canControl()

  const root = useRef<HTMLDivElement>(null)
  const disc = useRef<HTMLButtonElement>(null)
  // how many songs fit along the record's edge
  const shown = useMedia('(max-width: 700px), (max-height: 700px)') ? 3 : 4
  const [out, setOut] = useState(false)
  // held out by the keyboard or a tap: the pointer wandering off does not put it away
  const held = useRef(false)
  const shut = useRef(false)
  const back = useCallback(() => { held.current = false; setOut(false) }, [])
  // the controls behind Now Playing; while they are there the record stays out
  const [more, setMore] = useState(false)
  const byKey = useRef(false)
  const close = useCallback((refocus: boolean) => {
    setMore(false)
    if (!refocus) return
    shut.current = true // the glass takes the focus back without bringing the queue out again
    now.current?.focus({ preventScroll: true })
    shut.current = false
  }, [])
  const here = mode !== 'none' && !!track
  useEffect(() => {
    if (!here) return
    let raf = 0, leave = 0, at = { x: 0, y: 0 }
    const check = () => {
      raf = 0
      const b = disc.current?.getBoundingClientRect()
      if (!b) return
      // the light on every rim looks towards the pointer
      for (const el of root.current?.querySelectorAll<HTMLElement>('.cp-glass, .cp-sheen') ?? []) {
        const g = el.getBoundingClientRect(), x = at.x - g.left - g.width / 2, y = at.y - g.top - g.height / 2
        if (Math.hypot(x, y) < LIT) el.style.setProperty('--la', `${Math.round((Math.atan2(y, x) * 180) / Math.PI + 90)}deg`)
      }
      if (more) return
      const near = queueOut(Math.hypot(at.x - (b.left + b.width / 2), at.y - (b.top + b.height / 2)), b.width / 2, out)
      if (near || held.current) {
        clearTimeout(leave)
        leave = 0
        if (near && !out) setOut(true)
      } else if (out && !leave) leave = window.setTimeout(back, 320)
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.buttons) return
      at = { x: e.clientX, y: e.clientY }
      if (!raf) raf = requestAnimationFrame(check)
    }
    const away = (e: PointerEvent) => { if ((out || more) && !root.current?.contains(e.target as Node)) { setMore(false); back() } }
    addEventListener('pointermove', move, { passive: true })
    addEventListener('pointerdown', away)
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerdown', away); cancelAnimationFrame(raf); clearTimeout(leave) }
  }, [here, out, back, more])

  useEffect(() => {
    if (!more) return
    if (byKey.current) root.current?.querySelector<HTMLElement>('.cp-more button:not(:disabled)')?.focus({ preventScroll: true })
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation() // Esc in the app opens the menu
      close(true)
      back()
    }
    addEventListener('keydown', esc, true)
    // the video steps aside once they have fanned out
    const t = window.setTimeout(() => makeRoom(root.current?.querySelector('.cp-more')?.getBoundingClientRect() ?? null), 600)
    return () => { removeEventListener('keydown', esc, true); clearTimeout(t); makeRoom(null) }
  }, [more, close, back])
  useEffect(() => { if (!here) setMore(false) }, [here])

  // the ring, the groove and the time follow the song at 4 Hz, and rest while nobody can see them
  useEffect(() => {
    const tick = () => {
      if (document.hidden || root.current?.closest('.idle')) return
      const dur = trackDuration(audioEl), at = clock.position()
      const f = dur ? Math.min(1, at / dur) : 0
      ring.current?.style.setProperty('stroke-dashoffset', String(1 - f))
      lit.current?.parentElement?.style.setProperty('--f', f.toFixed(4))
      const says = fmtTime(at)
      if (time.current && time.current.textContent !== says) time.current.textContent = says
    }
    const iv = window.setInterval(tick, 250)
    return () => clearInterval(iv)
  }, [audioEl])

  // the record's two sizes, for the words that follow its rim
  const [size, setSize] = useState({ big: 0, small: 0 })
  useLayoutEffect(() => {
    const fit = () => setSize({ big: disc.current?.offsetWidth ?? 0, small: (root.current?.offsetWidth ?? 0) / 0.8 })
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [here])

  // another song: the record is put down, once
  const id = track?.id
  const was = useRef(id)
  useEffect(() => {
    if (was.current === id) return
    was.current = id
    if (!reduced) disc.current?.animate({ scale: ['.955', '1.012', '1'] }, { duration: 520, easing: 'cubic-bezier(.3, .7, .3, 1)' })
  }, [id, reduced])

  const length = trackDuration(audioEl)
  const words = lyrics.status === 'ready' ? lyrics.lyrics.lines : null
  const groove = useMemo(() => groovePath(words ?? [], length), [words, length])

  if (mode === 'none' || !track) return null
  const act = playerActions(audioEl)
  const art = track.artUrl ?? coverFallback(palette, track.id)

  type Item = { key: string; title: string; artist: string; art: string; play?: () => void }
  let label = 'Up next'
  let items: Item[] = (own?.slice(ownAt + 1, ownAt + 1 + shown) ?? []).map((q, i) => ({ key: `${q.videoId}-${ownAt + 1 + i}`, title: q.title, artist: q.artist, art: q.thumb || coverFallback(palette, q.videoId), play: () => playIndex(ownAt + 1 + i) }))
  if (!items.length && mix.on && mix.next) {
    const n = mix.next
    items = [{ key: n.key, title: n.title, artist: n.kind === 'original' ? n.artist : `${n.artist} · ${n.kind}`, art: coverFallback(palette, n.key) }]
  }
  if (!items.length) {
    items = history.filter((h) => h.id !== track.id).slice(0, shown).map((h) => ({ key: h.id, title: h.title, artist: h.artist, art: h.artUrl ?? coverFallback(palette, h.id) }))
    label = items.length ? 'Recently played' : 'Nothing queued yet'
  }

  // angles along the record's edge (degrees from the +x axis; negative is up)
  const small = shown === 3
  const A = small
    ? { button: [-106, -85, -64], now: -38, label: -19.8, item: (i: number) => -8.9 + i * 14.2, more: (i: number) => -14.5 + i * 15.4 }
    : { button: [-103, -87, -71], now: -50, label: -32, item: (i: number) => -21 + i * 14.5, more: (i: number) => -29 + i * 16 }
  const tuck = (a: number, i: number) => ({ '--a': `${a}deg`, '--wait': `${i * 45}ms`, '--back': `${(items.length - i) * 25}ms` }) as CSSProperties
  const credit = trackCredits(track)
  const by = primaryArtist(credit)
  const liked = likedKeys(events).has(songKey(track.title, by))
  // where the record's middle is, seen from the glass, for the words pressed along its edge: always on black vinyl, whatever the style is
  const lean = (-A.now * (1 - LEAN) * Math.PI) / 180
  const from = out || more
    ? { x: OVER - (size.big / 2) * Math.cos(lean), y: TALL / 2 + (size.big / 2) * Math.sin(lean), r: size.big / 2 - 11 }
    : { x: OVER - size.small / 2, y: TALL / 2 + size.small * 0.1, r: size.small / 2 - 15 }
  const mid = -Math.asin(Math.min(1, (from.y - TALL / 2) / (from.r || 1)))
  const on = (a: number) => `${(from.x + from.r * Math.cos(mid + a)).toFixed(1)} ${(from.y + from.r * Math.sin(mid + a)).toFixed(1)}`
  // a finger has no hover: its first tap brings the songs out, the next one opens the album
  const press = (e: React.MouseEvent) => {
    if ((e.nativeEvent as PointerEvent).pointerType === 'touch' && !out) { held.current = true; return setOut(true) }
    onArt()
  }

  return (
    <div
      ref={root}
      className={`circle-player ${playing ? 'spinning' : ''} ${reduced ? 'still' : ''} ${locked ? 'locked' : ''} ${out || more ? 'out' : ''} ${more ? 'more' : ''}`}
      style={{ '--btns': `${58 + 54 * (Number(act.canPrev) + Number(act.canNext))}px` } as CSSProperties}
      role="group"
      aria-label="Playback"
      onFocus={(e) => { if (!shut.current && e.target.matches(':focus-visible')) { held.current = true; setOut(true) } }}
      onBlur={(e) => { if (e.currentTarget.contains(e.relatedTarget)) return; if (more && e.relatedTarget) setMore(false); if (held.current) back() }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !out) return
        e.stopPropagation()
        shut.current = true // the record takes the focus back without bringing them out again
        disc.current?.focus()
        shut.current = false
        back()
      }}
    >
      <div className="cp-rec">
      <button ref={disc} className="cp-disc" onClick={press} aria-label="Show the album (V)" title="Show the album">
        <span className="cp-plate" aria-hidden="true">
          <Cover className="cp-label-art" src={art} />
          <span className="cp-press" />
        </span>
      </button>
      <span className="cp-sheen" aria-hidden="true" />
      <svg className="cp-ring" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="49" pathLength={1} className="cp-ring-track" />
        <circle ref={ring} cx="50" cy="50" r="49" pathLength={1} className="cp-ring-fill" />
      </svg>
      </div>

      <div className="cp-arc">
        <button
          ref={now} className="cp-at cp-now cp-glass lq" style={{ '--a': `${A.now}deg` } as CSSProperties} {...gel}
          aria-expanded={more} aria-haspopup="dialog" aria-label={`${playing ? 'Now playing' : 'Paused'}: ${track.title}${credit ? ` by ${credit}` : ''}. ${more ? 'Fewer' : 'More'} controls`} title={more ? 'Fewer controls' : 'More controls'}
          onClick={(e) => { byKey.current = e.detail === 0; setMore((m) => !m) }}
        >
          <Bend of=".cp-now" blur={9} rim={13} pull={22} dim={0.46} />
          {from.r > 20 && (
            <svg key={`${out || more}`} className="cp-rimword" aria-hidden="true">
              <path id="cp-rimline" d={`M${on(-0.9)} A${from.r} ${from.r} 0 0 1 ${on(0.9)}`} fill="none" />
              <text textAnchor="middle"><textPath href="#cp-rimline" startOffset="50%">{playing ? 'Now playing' : 'Paused'}</textPath></text>
            </svg>
          )}
          <span className="cp-song">
            <Title key={track.id} text={track.title} width={size.small + size.big} />
            {credit && <span className="cp-by" dir="auto">{credit}</span>}
            <span className="cp-groove">
              <span className="cp-cut">
                <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d={groove} /></svg>
                <svg ref={lit} className="lit" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d={groove} /></svg>
                <i />
              </span>
              <span ref={time} className="cp-time">{fmtTime(clock.position())}</span>
            </span>
          </span>
        </button>

        {more && <More at={A.more} from={A.now} liked={liked} song={{ title: track.title, artist: by, id: track.id }} onArt={() => { close(false); back(); onArt() }} mix={!locked && act.canShuffle ? { on: act.shuffled, run: act.shuffle } : null} />}

        <div className="cp-buttons" {...gel}>
          {act.canPrev && <Drop at={A.button[0]} spot={23} label="Previous (Shift+Left)" onClick={act.prev} disabled={locked}><SkipBack size={18} weight="fill" /></Drop>}
          <Drop main at={A.button[1]} spot={act.canPrev ? 83 : 29} label={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={act.toggle} disabled={locked}>
            {playing ? <Pause size={24} weight="fill" /> : <Play size={24} weight="fill" />}
          </Drop>
          {act.canNext && <Drop at={A.button[2]} spot={act.canPrev ? 139 : 85} label="Next (Shift+Right)" onClick={act.next} disabled={locked}><SkipForward size={18} weight="fill" /></Drop>}
        </div>

        <p className="cp-at cp-tuck cp-label" style={tuck(A.label, 0)}>{label}</p>
        {items.map((it, i) => {
          const inside = <><Cover src={it.art} /><span><b>{it.title}</b><i>{it.artist}</i></span></>
          return it.play
            ? <button key={it.key} className="cp-at cp-tuck cp-item" style={tuck(A.item(i), i + 1)} onClick={it.play} disabled={locked} aria-label={`Play ${it.title} by ${it.artist}`}>{inside}</button>
            : <div key={it.key} className="cp-at cp-tuck cp-item" style={tuck(A.item(i), i + 1)}>{inside}</div>
        })}
      </div>

      {weatherCity && <WeatherChip city={weatherCity} />}
    </div>
  )
}

/** A cover without the bars, padding or logo strip some players hand over with it. */
const Cover = ({ src, className }: { src: string; className?: string }) => <img className={className} src={src} alt="" draggable={false} style={useArtCrop(src)} />

/** One button of glass: beside the record at rest (`spot`, px along the row), on its rim (`at`, degrees) when it is out. */
function Drop({ at, spot, main, label, children, ...rest }: { at: number; spot: number; main?: boolean; label: string; children: React.ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button className={`cp-btn cp-glass ${main ? 'main' : 'lq'}`} style={{ '--a': `${at}deg`, '--s': `${spot}px` } as CSSProperties} aria-label={label} title={label.replace(/ \(.+\)$/, '')} {...rest}>
      <Bend of=".cp-btn" blur={main ? 5 : 2.5} rim={main ? 13 : 12} pull={main ? 16 : 15} dim={main ? 1 : 0.62} />
      {children}
    </button>
  )
}

/** The title. One that is too long travels along to its end and back once when the song starts, and again under the pointer. */
function Title({ text, width }: { text: string; width: number }) {
  const el = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const b = el.current
    if (!b) return
    const over = b.scrollWidth - b.clientWidth
    b.classList.toggle('long', over > 1)
    b.style.setProperty('--over', `${getComputedStyle(b).direction === 'rtl' ? over : -over}px`)
    b.style.setProperty('--ride', `${Math.round(2600 + over * 26)}ms`)
  }, [text, width])
  return <b ref={el} dir="auto"><span>{text}</span></b>
}

const LOOK: Record<RecheckPhase, [string, typeof Check]> = { idle: ['', ArrowsClockwise], busy: ['Checking', ArrowsClockwise], ok: ['Updated', Check], partial: ['Updated', Check], fail: ['None found', WarningCircle] }

/** The controls behind Now Playing: three strips of glass that fan out from under it along the rim, in the queue's place. */
function More({ at, from, liked, song, onArt, mix }: { mix: { on: boolean; run: () => void } | null; at: (i: number) => number; from: number; liked: boolean; song: { title: string; artist: string; id: string }; onArt: () => void }) {
  const [state, setState] = useState<{ lyrics: RecheckPhase; art: RecheckPhase }>({ lyrics: 'idle', art: 'idle' })
  const offset = useSettings((s) => s.offsets[song.id] ?? 0)
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => void (live.current = false) }, [])
  useEffect(() => setState({ lyrics: 'idle', art: 'idle' }), [song.id])
  const demo = song.id.startsWith('demo:') // nothing to look up again
  const look = async (what: 'lyrics' | 'art') => {
    if (state[what] === 'busy') return
    setState((s) => ({ ...s, [what]: 'busy' }))
    const r = await triggerRecheck(what)
    if (live.current) setState((s) => ({ ...s, [what]: phaseFor(r, what) }))
  }
  const again = (what: 'lyrics' | 'art', label: string, Icon: typeof Check) => {
    const [says, Mark] = LOOK[state[what]]
    const I = says ? Mark : Icon
    return (
      <button type="button" className={`is-${state[what]}`} onClick={() => void look(what)} disabled={demo} aria-busy={state[what] === 'busy'} aria-label={says ? `${label}: ${says}` : label} title={demo ? 'The demo has nothing to look up' : label}>
        <I size={18} weight="bold" aria-hidden="true" /><span>{says || label}</span>
      </button>
    )
  }
  const strip = (i: number) => ({ '--a': `${at(i)}deg`, '--from': `${from}deg`, '--wait': `${i * 40}ms` }) as CSSProperties
  const lens = <Bend of=".cp-strip" blur={7} rim={11} pull={16} dim={0.46} wait={620} />
  return (
    <div className="cp-more" role="dialog" aria-label="More controls">
      <div className="cp-at cp-strip cp-glass lq" style={strip(0)} {...gel}>
        {lens}
        {again('lyrics', 'Refresh lyrics', MusicNotes)}
        {again('art', 'Refresh cover', ImageSquare)}
      </div>
      <div className="cp-at cp-strip cp-glass lq" style={strip(1)} {...gel}>
        {lens}
        <button type="button" onClick={onArt}><Disc size={18} weight="bold" aria-hidden="true" /><span>Show the cover</span></button>
        <button type="button" className={liked ? 'on' : ''} aria-pressed={liked} aria-label="Like this song" onClick={() => { toggleLike(song); mark(liked ? 'Unliked' : 'Liked', liked ? 'heart-off' : 'heart') }}>
          <Heart size={18} weight={liked ? 'fill' : 'bold'} aria-hidden="true" /><span>{liked ? 'Liked' : 'Like'}</span>
        </button>
        {mix && <button type="button" className={mix.on ? 'on' : ''} aria-pressed={mix.on} aria-label="Shuffle" title="Shuffle" onClick={mix.run}><Shuffle size={18} weight="bold" aria-hidden="true" /></button>}
      </div>
      <div className="cp-at cp-strip cp-glass lq" style={strip(2)} {...gel}>
        {lens}
        <span className="cp-nudge" role="group" aria-label="Lyric timing">
          <button type="button" onClick={() => nudgeOffset(-250)} aria-label="Lyrics earlier by a quarter second" title="Lyrics earlier"><Minus size={16} weight="bold" aria-hidden="true" /></button>
          <span role="status">{offset ? `${offset > 0 ? '+' : ''}${(offset / 1000).toFixed(2)} s` : 'In time'}</span>
          <button type="button" onClick={() => nudgeOffset(250)} aria-label="Lyrics later by a quarter second" title="Lyrics later"><Plus size={16} weight="bold" aria-hidden="true" /></button>
        </span>
        <button type="button" onClick={() => useSettings.getState().setGlobal({ player: 'bar' })} title="Switch to the bar player"><Rows size={18} weight="bold" aria-hidden="true" /><span>Bar player</span></button>
      </div>
      <span className="sr-only" role="status">{[LOOK[state.lyrics][0] && `Lyrics: ${LOOK[state.lyrics][0]}`, LOOK[state.art][0] && `Cover: ${LOOK[state.art][0]}`].filter(Boolean).join('. ')}</span>
    </div>
  )
}

/* ---------------- weather (Open-Meteo, free and keyless) ---------------- */

interface Wx { temp: number; code: number; day: boolean; place: string }
const WX_LABEL = (c: number) =>
  c === 0 ? 'Clear' : c <= 2 ? 'Partly cloudy' : c === 3 ? 'Overcast' : c <= 48 ? 'Fog' : c <= 67 || (c >= 80 && c <= 82) ? 'Rain' : c <= 77 || c === 85 || c === 86 ? 'Snow' : 'Storms'
function WxIcon({ code, day }: { code: number; day: boolean }) {
  const p = { size: 22, className: 'cp-sky', weight: 'duotone' as const, 'aria-hidden': true }
  if (code === 0) return day ? <Sun {...p} /> : <Moon {...p} />
  if (code <= 2) return <CloudSun {...p} />
  if (code === 3) return <Cloud {...p} />
  if (code <= 48) return <CloudFog {...p} />
  if (code <= 67 || (code >= 80 && code <= 82)) return <CloudRain {...p} />
  if (code <= 77 || code === 85 || code === 86) return <CloudSnow {...p} />
  return <CloudLightning {...p} />
}

function WeatherChip({ city }: { city: string }) {
  const [wx, setWx] = useState<Wx | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let alive = true
    const get = async () => {
      try {
        const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(city)}`)).json()
        const hit = g.results?.[0]
        if (!hit) throw new Error('no such place')
        const f = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,weather_code,is_day`)).json()
        if (alive) {
          setWx({ temp: Math.round(f.current.temperature_2m), code: f.current.weather_code, day: !!f.current.is_day, place: hit.name })
          setErr(false)
        }
      } catch {
        if (alive) setErr(true)
      }
    }
    void get()
    const iv = window.setInterval(get, 20 * 60_000)
    return () => {
      alive = false
      clearInterval(iv)
    }
  }, [city])
  if (!wx && !err) return null
  const sky = err || !wx ? 'none' : wx.code <= 2 ? (wx.day ? 'sun' : 'moon') : wx.code <= 48 ? 'cloud' : WX_LABEL(wx.code) === 'Snow' ? 'snow' : 'rain'
  return (
    <div className="cp-weather cp-glass lq" data-sky={sky} title={wx && !err ? `Weather in ${wx.place} (Open-Meteo)` : undefined}>
      <Bend of=".cp-weather" blur={7} rim={16} pull={22} dim={0.5} />
      {wx && !err ? (
        <>
          <WxIcon code={wx.code} day={wx.day} />
          <b>{wx.temp}°C</b>
          <span><span>{WX_LABEL(wx.code)}</span><span dir="auto">{wx.place}</span></span>
        </>
      ) : (
        <>
          <CloudSlash className="cp-sky" size={22} weight="duotone" aria-hidden="true" />
          <span><span>Weather unavailable</span><span dir="auto">{city}</span></span>
        </>
      )}
    </div>
  )
}
