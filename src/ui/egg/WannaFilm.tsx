import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@/styles/shared'
import type { Line, Lyrics, Track } from '@/core/lyrics/types'
import '@fontsource-variable/archivo/wdth.css'
import FilmCanvas from './FilmCanvas'
import { block, clamp, letters, out, sungWords, setFace, type Face, type G, type Item, type Sung } from './filmKit'
import Wanna from './Wanna'
import { planWanna, type WCue } from './wannaPlan'
import { BEAT, wipe, WIPE_MS, WORLD, type Pen, type Spot, type WV } from './wannaWorld'

/**
 * Do I Wanna Know? takes the whole window over from its first second to its last. The choruses are the pictures
 * after hamza.isht's edit (Wanna.tsx) with their credit; every line round them has a picture of its own, drawn in
 * the same flat red and black with the same people.
 */
const RED = '#e3121f'
const INK = '#0b0b0c'
const DEEP = '#9c0b15'
const NAME = '"Archivo Variable", Impact, sans-serif'
const FACE: Face = { small: (px) => `800 condensed ${px}px ${NAME}`, key: (px) => `900 condensed ${px}px ${NAME}`, rest: (px) => `900 condensed ${px}px ${NAME}`, track: 0.06, upperSmall: true, upper: true, lead: 0.27 }
/** words that carry a line, before the plain rule of "the longest" */
const HEAVY = /^\W*(know|cheeks|fear|teeth|aces|deep|week|secrets|tune|repeat|drinks|flows|go|stay|baby|nights|tomorrow|guts|heart'?s?|time|simmer|cusp|kiss|same|together|wanted|fall|darlin'?|crawlin'?g?)\W*$/i
/** how the words of a picture come in; without a name here they pop up as they are sung */
type Way = 'pop' | 'slam' | 'rise' | 'echo' | 'drift' | 'sink' | 'beat'
const WAYS: Partial<Record<WCue['scene'], Way>> = { intro: 'slam', stuck: 'echo', teeth: 'slam', deep: 'sink', week: 'rise', secrets: 'drift', repeat: 'echo', spill: 'drift', leaving: 'drift', morning: 'rise', guts: 'slam', heart: 'beat', clock: 'beat', simmer: 'rise', kiss: 'drift', mirror: 'echo', together: 'rise', busy: 'beat', receiver: 'beat' }

function put(g: G, items: Item[], t: number, color: string, still: boolean, gone: number, way: Way, u: number, left: boolean) {
  const pulse = still ? 0 : Math.exp(-(((t / BEAT) % 1) * BEAT) / 170)
  let row = ''
  for (const it of items) {
    const at = t - it.start + 50
    const k = still ? (at >= 50 ? 1 : 0) : out(at / (way === 'drift' ? 520 : way === 'rise' ? 380 : 230))
    if (k <= 0) continue
    const key = it.row === 'key'
    if (it.row !== row) { setFace(g, FACE, it.row, it.size); row = it.row } // setting a font is slow
    g.fillStyle = color
    g.save(); g.translate(it.x + it.w / 2, it.y)
    let a = clamp(k * 1.6) * gone
    if (!still) {
      const mid = -it.size * 0.36 // letters grow from their middle, not from the line they stand on
      const grow = (z: number) => { g.translate(0, mid); g.scale(z, z); g.translate(0, -mid) }
      if (way === 'pop' || (way === 'echo' && !key)) { grow(0.72 + 0.28 * k + 0.09 * Math.sin(Math.PI * k)); g.transform(1, 0, -0.14 * (1 - k), 1, 0, 0) }
      else if (way === 'slam') { const side = left ? -it.w / 2 : 0; g.translate(side, 0); grow(1 + (key ? 0.5 : 0.25) * (1 - k)); g.translate(-side, 0) }
      else if (way === 'rise') { g.beginPath(); g.rect(-it.w, -it.size * 1.05, it.w * 2, it.size * 1.3); g.clip(); g.translate(0, it.size * 1.1 * (1 - k)); a = gone }
      else if (way === 'drift') g.translate(-70 * (1 - k) - 14 * u, 0)
      else if (way === 'sink') g.translate(0, -26 * (1 - k) + (key ? 16 : 6) * u)
      else if (way === 'beat') grow((0.8 + 0.2 * k) * (key ? 1 + 0.045 * pulse : 1))
    }
    if (way === 'echo' && key) { // the word leaves copies of itself behind
      g.fillStyle = DEEP
      for (let i = 7; i > 0; i--) { g.globalAlpha = a * (1 - i / 9); g.fillText(it.text, -it.w / 2 + i * it.size * 0.03 * (still ? 1 : k), i * it.size * 0.04 * (still ? 1 : k)) }
      g.fillStyle = color
    }
    g.globalAlpha = a
    g.fillText(it.text, -it.w / 2, 0)
    g.restore()
  }
  g.globalAlpha = 1
}

interface Laid { w: number; items: Item[] }
const laid = new WeakMap<WCue, Laid>()
/** the words of a picture, as large as its place allows; worked out once, measuring text is slow */
function layout(g: G, cue: WCue, w: number, ws: Sung[], key: number, spot: Spot, big: number): Item[] {
  const had = laid.get(cue)
  if (had && had.w === w) return had.items
  const make = (k: number) => {
    const items = block(g, ws, key, FACE, spot, spot.align, k)
    const [x0, x1] = [Math.min(...items.map((i) => i.x)), Math.max(...items.map((i) => i.x + i.w))], [y0, y1] = [Math.min(...items.map((i) => i.y - i.size * 0.75)), Math.max(...items.map((i) => i.y + i.size * 0.06))]
    return { items, y0, y1, fits: y1 - y0 <= spot.h && x1 - x0 <= spot.w * 1.02 }
  }
  let k = big, m = make(k)
  for (let n = 0; n < 9 && !m.fits; n++) m = make((k *= 0.9))
  const dy = spot.y - (m.y0 + m.y1) / 2 // by what is seen, so a short line sits in the middle too
  const items = m.items.map((i) => ({ ...i, y: i.y + dy }))
  if (document.fonts.check(FACE.key(100)) && document.fonts.check(FACE.small(40))) laid.set(cue, { w, items })
  return items
}

function drawWanna(g: G, W: number, H: number, now: number, lines: Line[], cues: WCue[], track: Track, o: { still: boolean }) {
  const px = H / 1000
  const w = W / px
  const found = cues.findIndex((c) => now < c.to)
  const at = found < 0 ? cues.length - 1 : found
  const cue = cues[at]
  if (cue.scene === 'chorus') return // Wanna.tsx is on top
  g.setTransform(px, 0, 0, px, 0, 0); g.globalAlpha = 1
  const into = now - cue.from
  const before = cues[at - 1]
  if (!o.still && before && into >= 0 && into < WIPE_MS) {
    if (before.scene === 'chorus') { g.fillStyle = INK; g.fillRect(0, 0, w, 1000); g.fillStyle = RED; g.beginPath(); g.moveTo(0, 614); g.lineTo(w * 0.74, 540); g.lineTo(w, 595); g.lineTo(w, 1000); g.lineTo(0, 1000); g.fill() } else show(before, Math.min(now, cue.from + 60))
    g.save(); wipe(g, w, cue.scene, into / WIPE_MS, cue.take % 4 >= 2); show(cue, now); g.restore()
  } else show(cue, now)

  function show(cue: WCue, t: number) {
    // a picture that comes back comes back inside out, then mirrored
    const c: Pen = cue.take % 2 ? { a: INK, b: RED, deep: DEEP } : { a: RED, b: INK, deep: DEEP }
    const from = Number.isFinite(cue.from) ? cue.from : 0
    const v: WV = { w, t, s: Math.max(0, t - from), u: clamp((t - from) / Math.max(1, cue.to - from)), still: o.still }
    if (o.still) { v.u = 0.6; v.t = 700; v.s = 2000 } // one good moment of it
    g.lineCap = 'butt'; g.lineJoin = 'miter'; g.fillStyle = c.b; g.fillRect(-10, -10, w + 20, 1020)
    const flip = cue.take % 4 >= 2
    g.save()
    const z = o.still ? 1 : 1 + 0.045 * v.u
    g.translate(w / 2, 500); g.scale(flip ? -z : z, z); g.translate(-w / 2, -500)
    let spot = (WORLD[cue.scene as Exclude<WCue['scene'], 'chorus'>])(g, v, c, cue.take)
    g.restore()
    if (flip) spot = { ...spot, x: w - spot.x, align: spot.align === 'center' ? 'center' : spot.align === 'left' ? 'right' : 'left' }
    // a tall window has no side to write on: the words go to the top, on a slab of the ground colour over the drawing
    const top = w < 900 && spot.align !== 'center'
    if (top) spot = { ...spot, x: w / 2, y: 190, w: w * 0.9, h: 300, align: 'center' }
    const color = top || spot.on === 'ink' ? c.a : c.b
    const slab = () => { if (top) { g.fillStyle = c.b; g.beginPath(); g.moveTo(-10, -10); g.lineTo(w + 10, -10); g.lineTo(w + 10, 366); g.lineTo(-10, 398); g.fill() } }
    const way = WAYS[cue.scene] ?? 'pop'
    if (cue.scene === 'intro') {
      const start = cue.to * 0.54
      if (t < start) return
      const words = track.title.replace(/\s*[([].*$/, '').split(/\s[-\u2013\u2014]\s/).pop()!.split(/\s+/).filter(Boolean).map((text, i) => ({ text, start: start + i * BEAT }))
      slab()
      if (words.length) put(g, layout(g, cue, w, words, words.length - 1, spot, 0.8), t, color, o.still, 1, way, v.u, false)
      return
    }
    const l = cue.line >= 0 ? lines[cue.line] : null
    if (!l) return
    const ws = sungWords(l).map((x) => ({ ...x, text: x.text.replace(/^\(|\)$/g, '') })).filter((x) => x.text)
    if (!ws.length) return
    const heavy = ws.map((x, i) => (HEAVY.test(x.text) ? i : -1)).filter((i) => i >= 0).pop()
    const key = heavy ?? ws.reduce((b, x, i) => (letters(x.text).length > letters(ws[b].text).length ? i : b), 0)
    slab()
    // the backing voice asks quietly, the lead fills the box
    put(g, layout(g, cue, w, ws, key, spot, l.text.startsWith('(') ? 0.42 : 0.6), t, color, o.still, 1, way, v.u, spot.align === 'left')
  }
}

export default function WannaFilm({ lyrics, track, reduced, lite }: { lyrics: Lyrics | null; track: Track; reduced: boolean; lite: boolean }) {
  const lines = useMemo(() => lyrics?.lines ?? [], [lyrics])
  const cues = useMemo(() => planWanna(lines, track.durationMs ?? 0), [lines, track.durationMs])
  const cuts = useMemo(() => cues.map((c) => c.from).filter(Number.isFinite), [cues])
  const [chorus, setChorus] = useState(false)
  const now = useRef(false)
  useFrame((t) => {
    const on = (cues.find((c) => t < c.to) ?? cues[cues.length - 1]).scene === 'chorus'
    if (on !== now.current) { now.current = on; setChorus(on) }
  })
  return (
    <>
      <FilmCanvas cuts={cuts} reduced={reduced} lite={lite} fade={reduced ? 200 : 0} fonts={[FACE.key(100), FACE.small(40)]} draw={(g, W, H, t, o) => drawWanna(g, W, H, t, lines, cues, track, o)} />
      {chorus && lyrics && <Wanna lyrics={lyrics} reduced={reduced} />}
    </>
  )
}
