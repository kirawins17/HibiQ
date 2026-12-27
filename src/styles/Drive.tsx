import { useEffect, useMemo, useRef, useState } from 'react'
import { analyze } from '@/core/lyrics/analysis'
import type { Word } from '@/core/lyrics/types'
import { FILLER, impact, seeded } from './emphasis'
import { Engine as EngineIcon, MagnifyingGlass, MapPin, MoonStars, Radio, Shuffle, SpeakerHigh, SpeakerSlash, Sun, X } from '@phosphor-icons/react'
import { NIGHT } from '@/core/drive/night'
import { useOnline, useVisible } from '@/core/visible'
import { CARS, engineMoving, engineOff, engineOn, engineVolume } from '@/core/engineSound'
import { radioFollow, radioIsOn, radioOff, radioOn, useRadio } from '@/core/radio'
import { useSettings } from '@/state/settings'
import { justSwitchedTo } from '@/state/switch'
import { clock } from '@/core/clock'
import { loadYouTubeApi, type YTPlayer } from '@/core/youtube'
import CITIES from '@/core/drive/cities.json'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import { gel, LiquidSeg } from '@/ui/Liquid'
import './drive.css'
import { save as saveItem } from '@/state/save'

/**
 * Drive: first-person drives through real cities, with the song's lyrics as subtitles on top.
 *
 * The city list, drive videos and local radio stations come from Drive & Listen
 * (https://driveandlisten.app) by Erkam Şeker, used with the site owner's permission on the
 * condition that it is fully credited and opens with a 3-second credit card. Every video is a
 * YouTube upload by its own creator; the player shows the creator's name and stays visible, muted,
 * as YouTube's embed rules require. The song is the sound; local radio is an optional extra.
 */
interface City {
  c: string // city
  k: string // country
  v: string[] // YouTube ids
  s: number[] // start seconds
  a: string[] // video creators (YouTube channel names)
  r: { n: string; u: string }[] // local radio
}
const DAY = CITIES as City[]
// night mode: the cities that look best after dark, each with that city's local radio from the day list
const NIGHT_CITIES: City[] = NIGHT.map((n) => ({ ...n, r: DAY.find((d) => d.c === n.c)?.r ?? [] }))
const citiesFor = (night: boolean) => (night ? NIGHT_CITIES : DAY)
const KEY = 'hibiq.drive'
const INTRO_MS = 3000
// when the credit card started: a remount (the style's code finishing loading) continues the same
// card instead of restarting it, so it is always shown for exactly 3 seconds
let introAt = -Infinity
// when Drive & Listen was picked and the card is waiting for the menu to close (a stale wait is dropped)
let pickedAt = -Infinity

// the drive in progress. A new song takes the style off screen while its lyrics load; the drive then
// carries on in the same place with the engine still on. Forgotten when another style is picked.
let trip: { city: City; clip: number; at: number; engine: boolean } | null = null
useSettings.subscribe((s) => { if (s.style !== 'drive') trip = null })

interface Saved {
  city: string | null // null = random each time
  night: boolean
  car: string
  volume: number // engine, 0 to 1
}
const load = (): Saved => {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { city: j.city ?? null, night: !!j.night, car: CARS.some((c) => c.id === j.car) ? j.car : 'bmw', volume: typeof j.volume === 'number' ? Math.max(0, Math.min(1, j.volume)) : 0.5 }
  } catch {
    return { city: null, night: false, car: 'bmw', volume: 0.5 }
  }
}
const save = (s: Saved) => saveItem(KEY, JSON.stringify(s))
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

// a drive that has not started rolling this long after it was asked for (while the song plays and the
// window is visible) is skipped; after STALLS skips in a row the night-road scene stays instead
const STALL_MS = 8000
const STALLS = 3

/** coming back online, or Try again, starts the scene again with a fresh player */
export default function Drive(p: StyleProps) {
  const [attempt, setAttempt] = useState(0)
  return <DriveScene key={`${useOnline()}-${attempt}`} {...p} onRetry={() => setAttempt((n) => n + 1)} />
}

function DriveScene({ lyrics, settings, palette, reduced, onRetry }: StyleProps & { onRetry: () => void }) {
  const lines = lyrics.lines
  const active = useActiveIndex(lines)
  const [saved, setSaved] = useState(load)
  const ALL = citiesFor(saved.night)
  const [city, setCity] = useState<City>(() => trip?.city ?? ALL.find((c) => c.c === saved.city) ?? pick(ALL))
  const [engine, setEngine] = useState(() => trip?.engine ?? false) // the car's exhaust note, off unless you turn it on
  useEffect(() => engineVolume(saved.volume), [saved.volume])
  useEffect(() => (engine ? engineOn(saved.car) : engineOff()), [engine, saved.car])
  useEffect(() => () => engineOff(), [])
  const [clip, setClip] = useState(() => trip?.clip ?? Math.floor(Math.random() * city.v.length))
  const now = useRef({ city, clip, engine })
  now.current = { city, clip, engine }
  // the credit card plays only when the listener has just picked Drive & Listen (never on launch, a
  // new song, a city change or a hover preview), and it starts after the control menu has closed so
  // nothing covers it. A remount while it plays continues the same card instead of restarting it.
  const [introLeft] = useState(() => {
    const now = performance.now()
    if (now - introAt > INTRO_MS + 5000) {
      if (justSwitchedTo('drive')) pickedAt = now // picked: wait for the menu to close, then start
      if (now - pickedAt > 60000) return 0
      return INTRO_MS
    }
    return Math.max(0, INTRO_MS - (now - introAt))
  })
  const [intro, setIntro] = useState(false)
  useEffect(() => {
    if (introLeft <= 0) return
    let t = 0
    const start = () => {
      if (performance.now() - introAt > INTRO_MS + 5000) introAt = performance.now()
      pickedAt = -Infinity
      setIntro(true)
      t = window.setTimeout(() => setIntro(false), Math.max(0, INTRO_MS - (performance.now() - introAt)))
    }
    // already running (a remount): carry on. Otherwise wait for the panel and menu to be gone.
    if (performance.now() - introAt <= INTRO_MS + 5000) { start(); return () => clearTimeout(t) }
    const wait = window.setInterval(() => {
      if (document.querySelector('.menu-reveal.open, .menu-reveal.closing')) return
      clearInterval(wait)
      start()
    }, 100)
    return () => { clearInterval(wait); clearTimeout(t) }
  }, [introLeft])
  const [picking, setPicking] = useState(false)
  const online = navigator.onLine
  const [failed, setFailed] = useState(!online)
  const [shown, setShown] = useState(false) // the video is actually playing
  // the loading road stays under the video until its fade-in has finished
  const [roadGone, setRoadGone] = useState(false)
  useEffect(() => {
    if (!shown) return setRoadGone(false)
    const t = window.setTimeout(() => setRoadGone(true), 1400)
    return () => clearTimeout(t)
  }, [shown])
  const [author, setAuthor] = useState('')
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const radioStatus = useRadio((r) => r.status)
  const radioOnNow = radioStatus !== 'off'
  const strikes = useRef(0)
  // when the current video was asked for and has not rolled yet (0 = rolling or nothing asked)
  const waiting = useRef(0)
  const stalls = useRef(0)
  const reveal = useRef(0)
  // bumped to throw away a wedged player (stuck loading an ad or a stream) and build a fresh one
  const [gen, setGen] = useState(0)
  const setYt = (s: number | string) => host.current?.closest('.drive')?.setAttribute('data-yt', String(s))

  useEffect(() => {
    if (!introLeft) return
    const t = window.setTimeout(() => setIntro(false), introLeft)
    return () => clearTimeout(t)
  }, [introLeft])

  // one player for the life of the style (or until it wedges); videos are swapped into it
  useEffect(() => {
    if (!navigator.onLine) return
    let alive = true
    let made: YTPlayer | null = null // destroyed on cleanup even if it never became ready
    const giveUp = window.setTimeout(() => alive && !player.current && setFailed(true), 10_000)
    loadYouTubeApi()
      .then(() => {
        if (!alive || !host.current) return
        const el = document.createElement('div')
        host.current.appendChild(el)
        const p = (made = new window.YT!.Player(el, {
          width: '100%',
          height: '100%',
          videoId: city.v[clip],
          playerVars: { autoplay: 1, mute: 1, controls: 0, disablekb: 1, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, fs: 0, start: Math.floor(trip?.at || (city.s[clip] ?? 30)), origin: location.origin },
          events: {
            onReady: () => {
              player.current = p
              waiting.current = performance.now()
              setYt('ready')
              p.mute()
              p.playVideo()
            },
            onStateChange: (e: { data: number }) => {
              engineMoving(e.data === 1) // rolling only while the drive plays (not paused or buffering)
              setYt(e.data)
              if (e.data === 1) {
                strikes.current = 0
                stalls.current = 0
                // the loading road stays 2.5 s at least, like every loading screen (LOADER_MIN in App.tsx)
                clearTimeout(reveal.current)
                reveal.current = window.setTimeout(() => setShown(true), waiting.current ? 2500 - (performance.now() - waiting.current) : 0)
                waiting.current = 0
                setAuthor(p.getVideoData?.().author ?? '')
              }
              if (e.data === 0) next() // the drive ended: carry on with the next one
            },
            onError: () => {
              // removed, private or not embeddable here: try another drive
              if (++strikes.current > 6) setFailed(true)
              else next()
            },
          },
        }))
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
      clearTimeout(giveUp)
      clearTimeout(reveal.current)
      const at = player.current?.getCurrentTime?.() || trip?.at || 0
      if (useSettings.getState().style === 'drive') trip = { ...now.current, at }
      ;(player.current ?? made)?.destroy()
      player.current = null
    }
  }, [gen]) // eslint-disable-line react-hooks/exhaustive-deps

  // swap the video when the city or clip changes
  const first = useRef(true)
  useEffect(() => {
    if (first.current) return void (first.current = false)
    const p = player.current
    if (!p) return
    clearTimeout(reveal.current)
    setShown(false)
    waiting.current = performance.now()
    p.loadVideoById({ videoId: city.v[clip], startSeconds: city.s[clip] ?? 30 })
    p.mute()
  }, [city, clip])

  // a drive that never starts (YouTube asking for a sign-in, a stuck stream) moves on to the next one;
  // time paused or hidden does not count, and a few in a row leave the night-road scene up
  useEffect(() => {
    const iv = window.setInterval(() => {
      if (!waiting.current) return
      const now = performance.now()
      if (!clock.isPlaying() || document.hidden) return void (waiting.current = now)
      if (now - waiting.current < STALL_MS) return
      if (++stalls.current >= STALLS) return void (waiting.current = 0, setFailed(true))
      host.current?.closest('.drive')?.setAttribute('data-stalls', String(stalls.current))
      waiting.current = now
      // a wedged player stays wedged whatever it is asked to load: build a new one for the next drive
      nextRef.current()
      setGen((g) => g + 1)
    }, 1000)
    return () => clearInterval(iv)
  }, [])

  const nextRef = useRef(() => {})
  nextRef.current = () => {
    if (city.v.length > 1) setClip((c) => (c + 1) % city.v.length)
    else {
      const c = pick(ALL.filter((x) => x !== city))
      setCity(c)
      setClip(Math.floor(Math.random() * c.v.length))
    }
  }
  function next() {
    nextRef.current()
  }

  // the drive pauses with the song, so a paused song is a parked car
  const was = useRef<boolean | null>(null)
  const visible = useVisible()
  const follow = (on: boolean) => {
    if (on === was.current) return
    was.current = on
    radioFollow(on)
    const p = player.current
    if (!p) return
    if (on) p.playVideo()
    else p.pauseVideo()
  }
  useFrame(() => follow(clock.isPlaying()))
  // no frames run while the window is hidden, so stop the stream from here
  useEffect(() => follow(visible && clock.isPlaying()), [visible]) // eslint-disable-line react-hooks/exhaustive-deps

  // local radio lives app-wide (src/core/radio.ts); this style only drives it. Leaving the style
  // turns it off, and a new city retunes it.
  useEffect(() => () => radioOff(), [])
  const firstCity = useRef(true)
  useEffect(() => {
    if (firstCity.current) return void (firstCity.current = false)
    if (radioIsOn()) {
      if (city.r.length) radioOn(`${city.c}, ${city.k}`, city.r)
      else radioOff()
    }
  }, [city])

  const choose = (c: City | null) => {
    const target = c ?? pick(ALL.filter((x) => x !== city))
    const s = { ...saved, city: c ? c.c : null }
    setSaved(s)
    save(s)
    setCity(target)
    setClip(Math.floor(Math.random() * target.v.length))
    setPicking(false)
  }
  const tune = (p: Partial<Saved>) => {
    const s = { ...saved, ...p }
    setSaved(s)
    save(s)
  }
  const toggleRadio = () => (radioOnNow ? radioOff() : radioOn(`${city.c}, ${city.k}`, city.r))
  // day or night: each has its own footage; switching keeps the city when it exists in both
  const setNight = (night: boolean) => {
    if (night === saved.night) return
    const list = citiesFor(night)
    const s = { ...saved, night }
    setSaved(s)
    save(s)
    const target = list.find((c) => c.c === city.c) ?? pick(list)
    setCity(target)
    setClip(Math.floor(Math.random() * target.v.length))
  }

  const cues = useMemo(() => analyze(lyrics), [lyrics])
  const cur = lines[active]
  const nxt = lines[active + 1]

  return (
    <div className={`drive ${shown ? 'rolling' : ''}`} style={baseVars(settings, palette)}>
      {/* the night road: under the video while it loads, and on its own when no drive will play */}
      {(failed || !roadGone) && (
        <div className={`drive-fallback ${failed ? '' : 'loading'}`}>
          <div className="df-lights" />
          <div className="df-road" />
          {failed ? (
            <div className="df-note" role="status">
              <p>{online ? 'The drives are not loading right now.' : 'Connect to the internet to load drives.'}</p>
              {online && <button className="df-retry" onClick={onRetry}>Try again</button>}
            </div>
          ) : (
            <p className="df-note df-wait" role="status">Finding a road in {city.c}</p>
          )}
        </div>
      )}
      {!failed && <div ref={host} className="drive-video" aria-hidden="true" />}
      <div className="drive-scrim" aria-hidden="true" />
      {/* frosted glass over the stage until the road is moving; then a drop opens in it and runs to the edges */}
      {!failed && <div className="drive-melt" aria-hidden="true"><i /></div>}

      <div className="drive-subs" aria-live="polite">
        {cur && <EditLine key={active} words={cur.words} index={active} hero={cues[active]?.hero ?? -1} chorus={!!cues[active]?.chorus} reduced={reduced} />}
        {nxt && <p className="ds-next">{nxt.text}</p>}
      </div>

      <div className="drive-chip lq" {...gel}>
        <button className="dc-city" onClick={() => setPicking(true)} title="Choose a city">
          <MapPin size={15} weight="fill" />
          <span>
            <b>{city.c}</b>
            <small>{city.k}{saved.city ? '' : ' · random'}</small>
          </span>
        </button>
        <LiquidSeg className="dc-seg" role="group" aria-label="Day or night">
          <button aria-pressed={!saved.night} onClick={() => setNight(false)} title="Daytime drives"><Sun size={15} weight={saved.night ? 'bold' : 'fill'} /></button>
          <button aria-pressed={saved.night} onClick={() => setNight(true)} title="Night drives: neon cities after dark"><MoonStars size={15} weight={saved.night ? 'fill' : 'bold'} /></button>
        </LiquidSeg>
        <div className="dc-engine">
        <button className="dc-radio lq-on" onClick={() => setEngine((v) => !v)} aria-pressed={engine} title={engine ? 'Turn the engine sound off' : 'Hear the car (a soft exhaust note under the music)'}>
          <EngineIcon size={15} weight={engine ? 'fill' : 'bold'} />
          <span>{engine ? 'Engine on' : 'Engine'}</span>
        </button>
          <div className="dc-pop">
            <div className="dc-card">
              <label className="dc-vol">
                {saved.volume > 0 ? <SpeakerHigh size={15} weight="fill" /> : <SpeakerSlash size={15} weight="fill" />}
                <input type="range" min={0} max={1} step={0.01} value={saved.volume} onChange={(e) => tune({ volume: Number(e.target.value) })} aria-label="Engine volume" />
                <output>{Math.round(saved.volume * 100)}</output>
              </label>
              <div role="group" aria-label="Engine">
                {CARS.map((c) => (
                  <button key={c.id} className={`dc-car ${saved.car === c.id ? 'on' : ''}`} aria-pressed={saved.car === c.id} onClick={() => { tune({ car: c.id }); setEngine(true) }}>
                    <b>{c.name}</b><small>{c.detail}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        {city.r.length > 0 && (
          <button className="dc-radio lq-on" onClick={toggleRadio} title={radioOnNow ? 'Turn local radio off' : 'Play local radio under the song'} aria-pressed={radioOnNow}>
            <Radio size={15} weight={radioOnNow ? 'fill' : 'bold'} />
            <span>{radioOnNow ? 'Radio on' : 'Local radio'}</span>
          </button>
        )}
      </div>

      <a className="drive-credit" href="https://driveandlisten.app" target="_blank" rel="noreferrer">
        Drives from <b>Drive &amp; Listen</b> by Erkam Şeker{author ? <> · footage by {author} on YouTube</> : null}
      </a>

      {picking && <CityPicker all={ALL} current={city} onPick={choose} onClose={() => setPicking(false)} />}

      {intro && (
        <div className={`drive-intro ${reduced ? 'still' : ''}`} role="presentation" style={{ '--di-skip': `${introLeft - INTRO_MS}ms` } as React.CSSProperties}>
          <div className="di-leak" aria-hidden="true" />
          <div className="di-card">
            <p className="di-kicker">City drives by</p>
            <p className="di-title" aria-label="Drive & Listen">
              {'Drive & Listen'.split('').map((ch, i) => (
                <span key={i} style={{ '--i': i } as React.CSSProperties}>{ch === ' ' ? '\u00a0' : ch}</span>
              ))}
            </p>
            <p className="di-sub">driveandlisten.app, made by Erkam Şeker</p>
            <p className="di-city">Now driving through {city.c}, {city.k}</p>
          </div>
        </div>
      )}
    </div>
  )
}

/** per-play seed: the same song gets different emphasis every time you play it */
const PLAY_SEED = Math.floor(Math.random() * 1e9)
const HUES = ['var(--gl-accent)', '#ffd84d', '#7df3ff', '#ff7ab6', '#9dff8a']

/**
 * A subtitle line cut like a fan edit: words land as they are sung, key words come up bigger and in
 * highlight colours, and now and then a keyword punches in with a zoom. Sizes and colours are seeded
 * per play, so they are random but steady while the line is on screen.
 */
function EditLine({ words, index, hero, chorus, reduced }: { words: Word[]; index: number; hero: number; chorus: boolean; reduced: boolean }) {
  const box = useRef<HTMLParagraphElement>(null)
  const look = useMemo(() => {
    const r = seeded(PLAY_SEED + index * 977)
    const zoomAt = r() < 0.35 ? hero : -1 // about a third of lines get a punch-zoom on their hero word
    return words.map((w, j) => {
      const bare = w.text.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '')
      const key = !FILLER.has(bare) && (j === hero || bare.length >= 6 || r() < 0.12)
      const size = Math.min(1.75, Math.max(0.78, impact(w.text, j, words.length, j === hero, chorus) * (0.85 + r() * 0.35)))
      return { size: key ? Math.max(size, 1.15) : Math.min(size, 1.05), color: key ? HUES[Math.floor(r() * HUES.length)] : '', zoom: j === zoomAt, tilt: key ? (r() - 0.5) * 6 : 0 }
    })
  }, [words, index, hero, chorus])
  useFrame((t) => {
    const el = box.current
    if (!el) return
    el.querySelectorAll<HTMLElement>('.dw').forEach((s, j) => s.classList.toggle('on', t >= (words[j]?.start ?? 0) - 40))
  })
  return (
    <p ref={box} dir="auto" className={`ds-line ${reduced ? '' : 'anim'}`}>
      {words.map((w, j) => (
        <span key={j} className={`dw ${look[j].color ? 'key' : ''} ${look[j].zoom && !reduced ? 'zoom' : ''}`} style={{ '--s': look[j].size, '--c': look[j].color || undefined, '--tilt': `${look[j].tilt}deg` } as React.CSSProperties}>
          {w.text}
          {w.sp === false ? '' : ' '}
        </span>
      ))}
    </p>
  )
}

function CityPicker({ all: ALL, current, onPick, onClose }: { all: City[]; current: City; onPick: (c: City | null) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const n = q.trim().toLowerCase()
    return n ? ALL.filter((c) => c.c.toLowerCase().includes(n) || c.k.toLowerCase().includes(n)) : ALL
  }, [q, ALL])
  // one listener for the picker's life; the latest onClose is read through a ref so key presses are never dropped
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close.current()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])
  return (
    <div className="drive-picker" role="dialog" aria-label="Choose a city" onClick={onClose}>
      <div className="dp-card" onClick={(e) => e.stopPropagation()}>
        <div className="dp-head">
          <label className="dp-search">
            <MagnifyingGlass size={16} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${ALL.length} cities`} aria-label="Search cities" />
          </label>
          <button className="dp-x" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <button className="dp-random" onClick={() => onPick(null)}>
          <Shuffle size={16} weight="bold" /> Random city every time
        </button>
        <ul className="dp-list">
          {list.map((c) => (
            <li key={c.c}>
              <button className={c === current ? 'on' : ''} onClick={() => onPick(c)}>
                <b>{c.c}</b>
                <small>{c.k}</small>
              </button>
            </li>
          ))}
          {!list.length && <li className="dp-empty">No city matches “{q}”.</li>}
        </ul>
        <p className="dp-foot">City list, drives and stations from Drive &amp; Listen by Erkam Şeker.</p>
      </div>
    </div>
  )
}
