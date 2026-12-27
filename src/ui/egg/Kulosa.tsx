import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { clock } from '@/core/clock'
import { levels } from '@/core/audio'
import { frameCap } from '@/core/frames'
import { usePlayback } from '@/state/playback'
import type { Line, Lyrics } from '@/core/lyrics/types'
import { createSky, type Sky } from './kulosaSky'
import { drawCut, dropFinish, type Pics } from './kulosaCut'
import {
  BEAT, EDIT_IN, EDIT_OUT, NUDGE, OUT_LEN, OWN_WORDS, PIC, SHOTS, SRCS, beatOf, clipAt, gust, hookIndex, inOwnWords,
  isBacking, lineWindow, pendulum, phaseAt, rowsOf, shotAt, skyLayout, sway, windTravel, wordsBox, wordsSize, type Box, type Phase,
} from './kulosaPlan'
import './kulosa.css'

/**
 * Ku Lo Sa with Camila Cabello takes the whole song over: the man in the wind under a pale sky, the words
 * in the owner's own lyric edit style, and at 1:29.9 a night edit by ARXEZ recut whole-window on its own cuts.
 * One loop draws everything from the song clock, so pause, seek and the lyric offset all just work.
 */
const BASE = '/egg/kulosa/'
const SKY_STOPS: [number, string][] = [[0, '#fefefe'], [120, '#fafbfe'], [240, '#eef3fe'], [360, '#e3ebfd'], [480, '#d6e2fd'], [600, '#c1d5fd'], [720, '#adc6fb'], [848, '#aec7fc'], [852, '#2b2e38'], [855, '#e9dccf'], [941, '#e8dbcd']]
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => x * x * (3 - 2 * x)

const FONT = '"Playfair Display Variable"'
let meter: CanvasRenderingContext2D | null = null
/** px width of the widest row at 100px with the widest letter spacing the line reaches */
function widthAt100(rows: string[], ls: number) {
  meter ??= document.createElement('canvas').getContext('2d')
  if (!meter) return rows.reduce((m, r) => Math.max(m, r.length * 78), 0)
  meter.font = `italic 700 100px ${FONT}`
  return rows.reduce((m, r) => Math.max(m, meter!.measureText(r).width + r.length * ls * 100), 0)
}
/** each word sits a little higher or lower, as in the owner's edit */
const lift = (i: number) => [0, -0.04, 0.03, -0.02, 0.045, -0.03, 0.015][i % 7]

interface Shown { i: number; rows: { text: string; start: number; end: number }[][]; backing: boolean; hook: boolean; start: number; end: number; text: string }

function shownLine(lines: Line[], i: number, hook: number): Shown {
  const l = lines[i]
  const words = l.words.length ? l.words.map((w) => ({ text: w.text.trim(), start: w.start, end: w.end })).filter((w) => w.text) : (() => {
    const ws = l.text.split(/\s+/).filter(Boolean)
    const step = (l.end - l.start) / Math.max(1, ws.length)
    return ws.map((text, k) => ({ text, start: l.start + k * step, end: l.start + (k + 1) * step }))
  })()
  const rows = rowsOf(words.map((w) => w.text))
  let k = 0
  return { i, rows: rows.map((r) => r.map(() => words[k++])), backing: isBacking(l.text, l.kind), hook: i === hook, start: l.start, end: l.end, text: l.text }
}

function Stack({ line, title, size, copies }: { line: Shown | null; title: string; size: number; copies: number[] }) {
  const rows = line ? line.rows : [[{ text: title, start: 0, end: 0 }]]
  let n = 0
  const at = rows.map((r) => r.map(() => n++))
  const row = (copy: boolean) => rows.map((r, j) => (
    <span className="kl-row" key={j}>
      {r.map((w, k) => <span key={k} className={copy ? 'kl-c' : 'kl-w'} data-t={copy ? undefined : w.text} style={{ '--j': lift(at[j][k] + (line?.i ?? 0)) } as React.CSSProperties}>{w.text}</span>)}
    </span>
  ))
  return (
    <div className={`kl-stack${line?.backing ? ' backing' : ''}${line ? '' : ' title'}`} style={{ fontSize: size, '--rows': rows.length } as React.CSSProperties}>
      {!line?.backing && copies.filter((k) => k < 0).map((k) => <p key={k} className="kl-copy" style={{ '--k': k, '--m': -k } as React.CSSProperties} aria-hidden="true">{row(true)}</p>)}
      <p className="kl-main">{row(false)}</p>
      {!line?.backing && copies.filter((k) => k > 0).map((k) => <p key={k} className="kl-copy" style={{ '--k': k, '--m': k } as React.CSSProperties} aria-hidden="true">{row(true)}</p>)}
    </div>
  )
}

export default function Kulosa({ lyrics, reduced, lite = false }: { lyrics: Lyrics | null; reduced: boolean; lite?: boolean }) {
  const still = reduced || lite
  const root = useRef<HTMLDivElement>(null)
  const holder = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const cutCv = useRef<HTMLCanvasElement>(null)
  const pics = useRef<Pics>({})
  const [size, setSize] = useState({ W: innerWidth, H: innerHeight })
  const [gl, setGl] = useState(false)
  const [lineI, setLineI] = useState(-1)
  const [phase, setPhase] = useState<Phase>('sky')
  const [shotI, setShotI] = useState(-1)
  const [fontOk, setFontOk] = useState(false)
  const [quiet, setQuiet] = useState(false)
  const title = usePlayback((s) => s.track?.title.replace(/\s*[([].*$/, '') ?? 'Ku Lo Sa')
  const lines = useMemo(() => lyrics?.lines ?? [], [lyrics])
  const hook = useMemo(() => hookIndex(lines), [lines])
  const line = useMemo(() => (lineI >= 0 && lines[lineI] ? shownLine(lines, lineI, hook) : null), [lines, lineI, hook])
  const lay = useMemo(() => skyLayout(size.W, size.H), [size])
  const spot = SHOTS[shotI]?.words ?? null
  const night = useMemo(() => (spot ? wordsBox(spot, size.W, size.H) : null), [spot, size])
  /** the main line on screen, for the specks to keep off */
  const mainBox = useRef<Box | null>(null)
  const live = useRef({ lines, lay, size, line, phase, still, gl, night })
  live.current = { lines, lay, size, line, phase, still, gl, night }

  useEffect(() => {
    let on = true
    document.fonts.load(`italic 600 100px ${FONT}`).then(() => on && setFontOk(true), () => {})
    return () => { on = false }
  }, [])

  useEffect(() => {
    const el = root.current!
    const ro = new ResizeObserver(() => setSize({ W: el.clientWidth || innerWidth, H: el.clientHeight || innerHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // the sky: a fresh canvas each time (a lost context cannot come back on the same element)
  const sky = useRef<Sky | null>(null)
  /** ask the loop for one more drawing (a resized canvas comes back empty) */
  const redraw = useRef(() => {})
  useEffect(() => {
    if (still) return
    const cv = document.createElement('canvas')
    cv.className = 'kl-sky'
    holder.current!.append(cv)
    let alive = true
    createSky(cv).then((s) => {
      if (!alive) return s?.dispose()
      sky.current = s
      setGl(!!s)
    }, () => {})
    return () => {
      alive = false
      sky.current?.dispose()
      sky.current = null
      cv.remove()
      setGl(false)
    }
  }, [still])

  // every still decoded up front, so a card never cuts in empty
  useEffect(() => {
    if (still) return
    const ims = Object.keys(SRCS).filter((n) => n !== 'v').map((n) => {
      const im = new Image()
      im.src = `${BASE}${n}.webp`
      void im.decode().then(() => { pics.current[n] = im }, () => {})
      return im
    })
    return () => { ims.forEach((im) => im.removeAttribute('src')); pics.current = {} }
  }, [still])

  // the clip, fetched whole as soon as the scene starts so seeking never waits on the network
  useEffect(() => {
    if (still) return
    const v = video.current!
    let url = ''
    let alive = true
    fetch(`${BASE}night.mp4`, { priority: 'high' }).then((r) => (r.ok ? r.blob() : Promise.reject())).then((b) => {
      if (!alive) return
      url = URL.createObjectURL(b)
      v.src = url
      v.load()
    }, () => {})
    return () => {
      alive = false
      v.pause()
      v.removeAttribute('src')
      v.load()
      if (url) URL.revokeObjectURL(url)
    }
  }, [still])

  useEffect(() => {
    const el = root.current!
    const v = video.current ?? document.createElement('video')
    const cctx = cutCv.current?.getContext('2d', { alpha: false, willReadFrequently: false }) ?? null
    let raf = 0
    let timer = 0
    let lastSong = NaN
    let lastW = 0
    let resync = true
    let loaded = false
    let wasPlaying = false
    // what the clip really put on screen, for the sync check and to hide it until it is right
    const onFrame = (_: number, m: { mediaTime: number }) => {
      const want = clipAt(clock.position() / 1000 + NUDGE)
      el.dataset.sync = String(Math.round((m.mediaTime - want) * 1000))
      if (alive) (v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: typeof onFrame) => number }).requestVideoFrameCallback?.(onFrame)
    }
    let alive = true
    ;(v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: typeof onFrame) => number }).requestVideoFrameCallback?.(onFrame)

    const tick = () => {
      const L = live.current
      const playing = clock.isPlaying()
      const song = clock.position() / 1000 + NUDGE
      const lyr = clock.now()
      const ph = phaseAt(song)
      if (ph !== L.phase) setPhase(ph)
      if (playing !== wasPlaying) { resync = true; wasPlaying = playing }
      if (Math.abs(song - lastSong) > 0.5) resync = true
      const changed = song !== lastSong || L.size.W !== lastW
      lastSong = song
      lastW = L.size.W
      el.dataset.phase = ph
      el.dataset.song = song.toFixed(2)

      // ---------- the words ----------
      let i = -1
      for (let k = L.lines.length - 1; k >= 0; k--) if (L.lines[k].start - 120 <= lyr) { i = k; break }
      if (i >= 0 && (lyr >= lineWindow(L.lines, i).outAt || inOwnWords(L.lines[i].start))) i = -1
      if (i !== (L.line?.i ?? -1)) setLineI(i)
      const own = song >= OWN_WORDS[0] && song < OWN_WORDS[1]
      if (own !== quietRef.current) { quietRef.current = own; setQuiet(own) }
      const stack = el.querySelector<HTMLElement>('.kl-stack')
      if (stack && L.line && L.line.i === i) {
        const w = lineWindow(L.lines, i)
        const arrive = L.still ? 1 : smooth(clamp01((lyr - w.inAt) / 520))
        const wipe = L.still ? (lyr >= w.wipeAt ? 1 : 0) : clamp01((lyr - w.wipeAt) / 340)
        stack.style.setProperty('--a', arrive.toFixed(3))
        stack.style.setProperty('--wipe', `${(wipe * 135 - 30).toFixed(1)}%`)
        stack.style.setProperty('--ls', `${(0.005 + 0.045 * clamp01((lyr - L.line.start) / Math.max(1500, L.line.end - L.line.start + 800))).toFixed(3)}em`)
        const words = stack.querySelectorAll<HTMLElement>('.kl-main .kl-w')
        let n = 0
        for (const r of L.line.rows) for (const wd of r) {
          const p = clamp01((lyr - wd.start) / Math.max(90, Math.min(wd.end - wd.start, 700)))
          words[n++]?.style.setProperty('--p', `${(p * 100).toFixed(1)}%`)
        }
      }

      // ---------- the edit ----------
      if (!L.still) {
        const want = clipAt(song)
        const near = song > EDIT_IN - 1.6 && song < EDIT_OUT + 0.2
        if (near && v.readyState >= 1) {
          if (!playing) {
            if (!v.paused) v.pause()
            if (Math.abs(v.currentTime - Math.max(0, want)) > 0.04 && !v.seeking) v.currentTime = Math.max(0, want)
          } else if (want < 0) {
            if (!v.paused) v.pause()
            if (v.currentTime > 0.05) v.currentTime = 0
          } else {
            const err = v.currentTime - want
            if ((resync || Math.abs(err) > 0.25) && !v.seeking) { v.currentTime = want + (v.paused ? 0.03 : 0); v.playbackRate = 1.1; resync = false }
            else v.playbackRate = Math.min(1.15, Math.max(1.05, 1.1 - err * 1.2))
            if (v.paused) void v.play().catch(() => {})
          }
        } else if (!v.paused) v.pause()
        // once it has a frame it keeps showing the last one while it seeks
        if (v.readyState >= 2) loaded = true
        const ok = loaded && Math.abs(v.currentTime - Math.max(0, want)) < 0.3
        el.dataset.clip = ok ? 'on' : 'off'
        const ed = el.querySelector<HTMLElement>('.kl-edit')
        if (ed) {
          const age = song - EDIT_IN
          const hit = !reducedRef.current && age >= 0 && age < 0.05
          ed.style.setProperty('--hit', hit ? '1' : '0')
          ed.style.setProperty('--push', String(1 + 0.06 * Math.exp(-Math.max(0, age) * 10)))
          // the way out: bars close in to a slit of light, the white bursts open onto the sky
          const k = (song - EDIT_OUT) / OUT_LEN
          const bars = k < 0 ? 0 : smooth(clamp01(k / 0.4)) * 50
          ed.style.setProperty('--bars', `${bars.toFixed(2)}%`)
          ed.style.setProperty('--slit', k < 0.36 ? '0' : k < 0.58 ? `${(Math.pow(clamp01((k - 0.36) / 0.2), 2.2) * 100).toFixed(1)}%` : '100%')
          ed.style.setProperty('--white', k < 0.36 ? '0' : k < 0.58 ? '1' : (1 - smooth(clamp01((k - 0.58) / 0.42))).toFixed(3))
          ed.dataset.clip = ok ? 'on' : 'off'
          ed.dataset.open = k >= 0.58 ? '1' : '0'
        }
        const sh = ph === 'sky' ? -1 : SHOTS.indexOf(shotAt(song)!)
        if (sh !== shotRef.current) { shotRef.current = sh; setShotI(sh) }
        el.dataset.shot = String(sh)
        if (cctx && ph !== 'sky') {
          const cv = cctx.canvas
          const dpr = cv.width / Math.max(1, L.size.W)
          cctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          if (ok) pics.current.v = v
          else delete pics.current.v
          drawCut(cctx, song, L.size.W, L.size.H, pics.current, L.night, !frameCap() && !reducedRef.current)
        }
      }

      // ---------- the sky ----------
      const s = sky.current
      const k = (song - EDIT_OUT) / OUT_LEN
      const covered = ph === 'edit' || (ph === 'out' && k < 0.4)
      if (s && !covered && (changed || playing)) {
        const settle = ph === 'out' ? 1 - smooth(clamp01((k - 0.4) / 0.6)) : 0
        const beat = beatOf(song)
        const pulse = Math.exp(-(beat - Math.floor(beat)) * BEAT * 7) * 0.004 + Math.min(levels.beat, 1) * 0.003
        const zoom = (1.012 + 0.012 * Math.sin(song / 23) + pulse) * (1 + 0.08 * settle)
        const { s: sc, ox, oy } = L.lay
        const cx = L.size.W * 0.5
        const cy = L.size.H * 0.62
        const S = sc * zoom
        s.draw({
          t: song,
          s: S,
          ox: cx - (cx - ox) * zoom + Math.sin(song / 17) * L.size.W * 0.006,
          oy: cy - (cy - oy) * zoom + Math.sin(song / 29) * L.size.H * 0.004,
          gust: gust(song),
          sway: sway(song),
          pend: pendulum(song),
          travel: windTravel(song),
          burst: settle,
          light: 1,
          avoid: mainBox.current,
        })
      }
    }
    const quietRef = { current: false }
    const shotRef = { current: -1 }
    const reducedRef = { current: live.current.still }
    const frame = () => {
      raf = 0
      timer = 0
      tick()
      if (document.hidden) return
      if (clock.isPlaying()) raf = requestAnimationFrame(frame)
      else timer = window.setTimeout(frame, 200)
    }
    const wake = () => { if (!raf && !timer && !document.hidden) frame() }
    redraw.current = () => { lastW = -1; clearTimeout(timer); timer = 0; wake() }
    document.addEventListener('visibilitychange', wake)
    frame()
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
      dropFinish()
    }
  }, [])

  // sizes for the canvases
  useEffect(() => {
    const cv = holder.current?.querySelector('canvas')
    const dpr = frameCap() ? 1 : Math.min(devicePixelRatio || 1, 1.5)
    if (cv && sky.current) sky.current.resize(size.W, size.H, dpr)
    const c = cutCv.current
    if (c) {
      // sharp: the screen's own px, up to a 1440p frame (the clip is 1440 wide)
      const sharp = frameCap() ? 1 : Math.max(1, Math.min(devicePixelRatio || 1, 2, 2560 / Math.max(1, size.W)))
      c.width = Math.round(size.W * sharp)
      c.height = Math.round(size.H * sharp)
    }
    redraw.current()
  }, [size, gl])

  const editOn = !still && phase !== 'sky'
  const box = editOn ? night : lay.words
  const texts = line ? line.rows.map((r) => r.map((w) => w.text).join(' ')) : [title]
  const key = texts.join('|')
  const w100 = useMemo(() => widthAt100(texts, editOn ? 0.015 : 0.05), [key, editOn, fontOk]) // eslint-disable-line react-hooks/exhaustive-deps
  const nRows = texts.length
  let fs = 14
  if (box) {
    const cap = editOn ? wordsSize(size.H) : size.H * (line?.hook ? 0.15 : 0.105) * (line?.backing ? 0.62 : 1)
    fs = Math.max(14, Math.min(cap, (box.w * (editOn ? 0.98 : 0.94) * 100) / w100, editOn ? cap : (box.h * 0.4) / (nRows * 1.08)))
  }
  // the pale copies: two above and two below, less any that would cross him (on a tall window he stands under the words)
  const copies = useMemo(() => {
    if (editOn || !box) return []
    const figTop = lay.oy + PIC.head * lay.s * 1.03 - 10
    const cy = box.y + box.h / 2
    return [-2, -1, 1, 2].filter((k) => cy + k * (nRows * 1.08 + 0.12) * fs * (1 + 0.06 * Math.abs(k)) + (nRows * 1.08 * fs) / 2 < figTop || !lay.tall)
  }, [editOn, box, lay, nRows, fs])
  // where the main line is, so the specks keep off it
  useLayoutEffect(() => {
    const el = root.current?.querySelector('.kl-main')
    const r = el?.getBoundingClientRect()
    const o = root.current!.getBoundingClientRect()
    mainBox.current = r && !editOn ? { x: r.x - o.x, y: r.y - o.y, w: r.width, h: r.height } : null
  }, [key, fs, size, editOn])
  const stillPic = { left: lay.ox, top: lay.oy, width: 1672 * lay.s, height: 941 * lay.s }
  const grad = `linear-gradient(to bottom, ${SKY_STOPS.map(([y, c]) => `${c} ${(lay.oy + y * lay.s).toFixed(1)}px`).join(', ')})`
  const align = editOn && !lay.tall ? spot?.align ?? 'l' : 'c'

  return (
    <div ref={root} className={`kulosa${still ? ' still' : ''}`} data-phase="sky" role="img" aria-label={line ? line.text : title}>
      <div className="kl-fallback" style={{ background: grad }} hidden={gl}>
        <img src={`${BASE}still.webp`} alt="" style={stillPic} />
      </div>
      <div ref={holder} className="kl-holder" />
      {!still && (
        <div className={`kl-edit${phase === 'sky' ? ' off' : ''}`}>
          <video ref={video} className="kl-vid" muted playsInline preload="auto" disablePictureInPicture />
          <canvas ref={cutCv} className="kl-cut" />
          <div className="kl-bar top" />
          <div className="kl-bar bottom" />
          <div className="kl-slit" />
          <div className="kl-hitwhite" />
          {phase === 'edit' && <p className="kl-credit">Night edit: ARXEZ</p>}
        </div>
      )}
      {box && !(editOn && quiet) && phase !== 'out' && (
        <div className={`kl-words${editOn ? ' night' : ''}`} data-align={align} style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
          {(line || !lyrics) && <Stack key={line?.i ?? 'title'} line={line} title={title} size={fs} copies={copies} />}
        </div>
      )}
    </div>
  )
}
