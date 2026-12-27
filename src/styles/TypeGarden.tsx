import { useEffect, useMemo, useRef, useState } from 'react'
import { levels } from '@/core/audio'
import { lineAt } from '@/core/lyrics/lrc'
import { lowPower } from '@/core/screen'
import { quality } from '@/core/gpu'
import { canvasFamily } from '@/state/settings'
import { useFrame, type StyleProps } from './shared'
import ColourPicker from './ColourPicker'
import { CREDIT, GROUNDS, GROUND_KEY, readGround, type Ground } from './garden/grounds'
import { farthest, flow, INK_MS, inkPath } from './garden/ink'
import { hash, plantGarden, type Box, type Garden, type Source } from './garden/grow'
import { paintGarden, type Air } from './garden/paint'
import './typegarden.css'

/** the old garden starts to go this long before the next line, and is gone this long after it began */
const EARLY_MS = 190
const LEAVE_MS = 680

/**
 * Type Garden: the line is written large, letter by letter as it is sung, and a garden grows out of its
 * letters: vines that pass behind and in front of them, curls, leaves, and roses that open above and
 * below. When the next line starts the old garden draws back while the new one is written. One flat
 * colour ground, ten to pick from. After "Type Garden" by Akshat Agarwal (credited in the picker and in
 * the App menu); every shape and line of code here is our own.
 *
 * Each picture is a pure function of lyric time, plus a slow sway on the wall clock.
 */
export default function TypeGarden({ lyrics, track, settings, reduced }: StyleProps) {
  const { lines } = lyrics
  const canvas = useRef<HTMLCanvasElement>(null)
  const room = useRef<HTMLDivElement>(null)
  const [id, setId] = useState(readGround)
  const ground = GROUNDS.find((g) => g.id === id) ?? GROUNDS[0]
  // colours still spreading over the one before them; a quick second pick spreads over the first
  const inks = useRef<{ under: Ground; over: Ground; x: number; y: number; at: number }[]>([])
  const lean = lowPower() || quality.tier === 2
  const family = canvasFamily(settings.font)
  const font = (px: number) => `${settings.weight} ${px}px ${family}`

  // the gardens laid out so far, and the box they are laid out in
  const laid = useRef(new Map<number, Garden>())
  const box = useRef<Box | null>(null)
  useEffect(() => {
    laid.current.clear()
    let live = true
    void document.fonts?.load(font(40)).then(() => live && laid.current.clear())
    return () => void (live = false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, settings.weight, settings.size, family, lean])
  useEffect(() => {
    const el = room.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      box.current = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }
      laid.current.clear()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // a long intro grows the song's title first
  const opening = useMemo<Source | null>(() => {
    const first = lines[0]?.start ?? 0
    if (first < 2600 || !track.title) return null
    const words = track.title.split(/\s+/).filter(Boolean).slice(0, 8)
    return { start: 300, end: first - 200, words: words.map((text, i) => ({ text, start: 300 + i * 320, end: 620 + i * 320 })) }
  }, [lines, track.title])

  useFrame((t) => {
    const cv = canvas.current, g = cv?.getContext('2d'), b = box.current
    if (!cv || !g || !b || b.w < 40 || b.h < 40) return
    const w = cv.clientWidth, h = cv.clientHeight
    const dpr = Math.min(devicePixelRatio || 1, lean ? 1 : 2)
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)

    const garden = (i: number): Garden | null => {
      const l = i < 0 ? opening : lines[i]
      if (!l) return null
      let gd = laid.current.get(i)
      if (!gd) {
        const words = l.words.length ? l.words : [{ text: (l as { text?: string }).text ?? '', start: l.start, end: l.end }]
        gd = plantGarden({
          line: { start: l.start, end: l.end, words, text: (l as { text?: string }).text }, box: b, size: settings.size, lean, seed: hash(`${track.id}:${i}:${words.map((x) => x.text).join(' ')}`),
          measure: (text, px) => ((g.font = font(px)), g.measureText(text).width),
        })
        if (laid.current.size > 8) laid.current.clear()
        laid.current.set(i, gd)
      }
      return gd
    }
    const now = performance.now()
    const at = lineAt(lines, t)
    // the line on its way out: the one before while it draws back, or this one when the next is about to start
    const next = lines[at + 1]
    const out = next && t > next.start - EARLY_MS ? at : at - 1
    const fade = out + 1 < lines.length && out >= -1 ? (t - lines[out + 1].start + EARLY_MS) / LEAVE_MS : 1
    const scene = (colours: Ground) => {
      for (const i of out === at ? [at] : fade < 1 ? [out, at] : [at]) {
        const gd = garden(i)
        if (!gd) continue
        const air: Air = { t, now, reduced, font: font(gd.fs), ground: colours, beat: reduced ? 0 : levels.beat }
        paintGarden(g, gd, air, i === out ? Math.max(0, fade) : 0)
      }
    }
    inks.current = inks.current.filter((k) => now - k.at < INK_MS)
    if (!inks.current.length) return scene(ground)
    const page = (colours: Ground) => {
      g.fillStyle = colours.ground
      g.fillRect(0, 0, w, h)
      scene(colours)
    }
    page(inks.current[0].under)
    for (const ink of inks.current) {
      const k = flow(Math.max(0, now - ink.at) / INK_MS), far = farthest(ink.x, ink.y, w, h)
      // a wet rim in the new colour's rose runs just ahead of its ground
      g.fillStyle = ink.over.rose
      inkPath(g, ink.x, ink.y, Math.min(1, k * 1.05 + 0.006), far)
      g.fill()
      g.save()
      inkPath(g, ink.x, ink.y, k, far)
      g.clip()
      page(ink.over)
      g.restore()
    }
  })

  return (
    <div className="typegarden" style={{ background: ground.ground }}>
      <canvas ref={canvas} className="tg-canvas" role="img" aria-label="Lyrics with roses and vines growing through the letters" />
      <div ref={room} className="tg-room" aria-hidden="true" />
      <ColourPicker label="Garden colours" sets={SETS} id={id} pick={(v, from) => {
        const over = GROUNDS.find((x) => x.id === v), r = canvas.current?.getBoundingClientRect()
        if (over && over !== ground && r && !reduced) inks.current.push({ under: ground, over, x: from.x - r.left, y: from.y - r.top, at: performance.now() })
        setId(v)
        try {
          localStorage.setItem(GROUND_KEY, v)
        } catch {
          /* private mode: the choice lasts this session */
        }
      }}>
        <p>{CREDIT.what}<a href={CREDIT.href} target="_blank" rel="noreferrer">{CREDIT.who}</a></p>
      </ColourPicker>
    </div>
  )
}

const SETS = GROUNDS.map((g) => ({ id: g.id, name: g.name, swatch: `radial-gradient(circle at 50% 50%, ${g.rose} 0 34%, ${g.vine} 35% 52%, ${g.ground} 53%)` }))
