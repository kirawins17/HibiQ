import { useEffect, useMemo, useRef } from 'react'
import type { Line, Lyrics, Track } from '@/core/lyrics/types'
import FilmCanvas from './FilmCanvas'
import { block, clamp, letters, lerp, out, rnd, smooth, setFace, type Face, type G, type Item } from './filmKit'
import { FADE, farWords, keyOf, lineOut, outOf, planFilm, wordsIn, type Cue, type Plan, type Take } from './dooronPlan'
import { CLIPS } from './dooronClips'
import { drawShot, flare, glow, motes, rest, warm, type View } from './dooronWorld'

/**
 * Dooron Dooron takes the whole window over with a film: clouds, a post the camera dives into, the title, then a man of
 * clay and someone made of light who never quite meet, and a last line that turns to light. The words are the ones the
 * app found; none are kept here.
 */
const LINE = 'Watching from afar, always.'
const SERIF = '"Instrument Serif", Georgia, serif'
const FACE: Face = {
  small: (px) => `300 ${px}px "Inter Film", "Segoe UI", sans-serif`,
  key: (px) => `italic 400 ${px}px ${SERIF}`,
  rest: (px) => `italic 400 ${px}px ${SERIF}`,
  track: 0.26, upperSmall: true, upper: false,
}

// ---------- glowing words, each drawn once and kept ----------

const SHEETS = new Map<string, { c: HTMLCanvasElement; pad: number }>()
const DUST = '#a5a8b1'
function word(g: G, it: Pick<Item, 'text' | 'x' | 'y' | 'size' | 'row'>, px: number, a: number, dust = false, alone = false) {
  if (a <= 0.004) return
  const size = Math.round(it.size * px)
  const id = `${it.text}|${it.row}|${size}|${dust}|${alone}`
  let s = SHEETS.get(id)
  if (!s) {
    if (SHEETS.size > 420) SHEETS.clear()
    const c = document.createElement('canvas')
    const d = c.getContext('2d')!
    setFace(d, FACE, it.row, size)
    const pad = Math.ceil(size * 0.55 + 14 * px)
    const m = d.measureText(it.text)
    c.width = Math.ceil(Math.max(m.width, m.actualBoundingBoxRight) + pad * 2)
    c.height = Math.ceil(size * 1.35 + pad * 2)
    setFace(d, FACE, it.row, size)
    const y = pad + size
    d.shadowColor = 'rgba(1,4,14,.95)'; d.shadowBlur = size * 0.22 + 8 * px; d.fillStyle = dust ? DUST : '#fff'
    if (!alone) { d.fillText(it.text, pad, y); d.fillText(it.text, pad, y) } // a letter's dark edge would fall on the one before it
    if (!dust) { d.shadowColor = 'rgba(120,176,255,.95)'; d.shadowBlur = size * 0.3; d.fillText(it.text, pad, y); d.shadowColor = 'rgba(224,238,255,.8)'; d.shadowBlur = size * 0.08 }
    else d.shadowBlur = 0
    d.fillText(it.text, pad, y)
    SHEETS.set(id, (s = { c, pad }))
  }
  const was = g.globalAlpha
  g.globalAlpha = was * a
  g.drawImage(s.c, it.x - s.pad / px, it.y - (s.pad + size) / px, s.c.width / px, s.c.height / px)
  g.globalAlpha = was
}
/** the letters of one word with their own places */
function split(g: G, it: Item): Item[] {
  setFace(g, FACE, it.row, it.size)
  let done = ''
  return letters(it.text).map((ch) => { const x = it.x + g.measureText(done).width; done += ch; return { ...it, text: ch, x } })
}

interface Ctx { g: G; v: View; px: number; t: number }
/** pictures whose words stand in the light itself */
const LIT: Partial<Record<Take, number>> = { worthy: 1, alone: 1, window: 1, looks: 1, leaves: 1, palm: 0.8, lanes: 0.8, comes: 0.6 }
/** a soft dark cloud behind a block, so white reads over a bright moon */
function shade(g: G, items: Item[], a: number, w: number, deep = 0) {
  if (!items.length || w < 800) return // in a tall window the words stand below the picture
  const x0 = Math.min(...items.map((i) => i.x)); const x1 = Math.max(...items.map((i) => i.x + i.w))
  const y0 = Math.min(...items.map((i) => i.y - i.size)); const y1 = Math.max(...items.map((i) => i.y + i.size * 0.3))
  g.save(); g.translate((x0 + x1) / 2, (y0 + y1) / 2); g.scale((x1 - x0) * (0.5 + 0.22 * deep) + 150 + 230 * deep, (y1 - y0) * (0.5 + 0.22 * deep) + 100 + 200 * deep)
  const q = g.createRadialGradient(0, 0, 0, 0, 0, 1)
  // falls off like a haze, so it never shows as a disc
  const top = 0.66 + 0.24 * deep
  g.globalCompositeOperation = 'multiply' // a light under it turns blue, not grey
  for (const [at, k] of [[0, 1], [0.2, 0.94], [0.4, 0.74], [0.6, 0.42], [0.8, 0.13], [1, 0]]) q.addColorStop(at, `rgba(28,66,190,${top * k * a})`)
  g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore()
}

type Enter = 'rise' | 'slide' | 'scale'
function sing({ g, v, px, t }: Ctx, items: Item[], gone: number, enter: Enter) {
  for (const it of items) {
    if (it.row === 'key' && !v.still) {
      split(g, it).forEach((ch, i) => {
        const k = out((t - it.start - i * 55) / 520)
        word(g, { ...ch, y: ch.y + (1 - k) * (enter === 'rise' ? 46 : 12), x: ch.x + (enter === 'slide' ? (1 - k) * -50 : 0), size: ch.size }, px, k * gone, false, true)
      })
      continue
    }
    const k = v.still ? (t >= it.start ? 1 : 0) : out((t - it.start + 40) / 420)
    word(g, { ...it, x: it.x + (enter === 'slide' ? (1 - k) * -30 : 0), y: it.y + (enter === 'slide' ? 0 : (1 - k) * 18) }, px, k * gone)
  }
}

/** light as wide as a word, that comes out of it when it lets go */
function bloom(g: G, it: Item, a: number) {
  if (a <= 0.004) return
  g.save(); g.globalCompositeOperation = 'lighter'
  g.translate(it.x + it.w / 2, it.y - it.size * 0.35); g.scale(it.w * 0.75 + 110, it.size * 0.9 + 60)
  const q = g.createRadialGradient(0, 0, 0, 0, 0, 1)
  for (const [at, k] of [[0, 0.62], [0.2, 0.5], [0.4, 0.3], [0.6, 0.13], [0.8, 0.035], [1, 0]]) q.addColorStop(at, `rgba(96,160,255,${k * a})`)
  g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore()
}

/** the last words' own pixels, as points to let go of */
const POINTS = new Map<string, [number, number][]>()
function pointsOf(it: Item): [number, number][] {
  const id = `${it.text}|${Math.round(it.size)}`
  let p = POINTS.get(id)
  if (p) return p
  const c = document.createElement('canvas'); const k = 0.4
  c.width = Math.ceil(it.w * k + 30); c.height = Math.ceil(it.size * k * 1.5)
  const d = c.getContext('2d', { willReadFrequently: true })!
  setFace(d, FACE, it.row, it.size * k); d.fillStyle = '#fff'; d.fillText(it.text, 4, it.size * k)
  const a = d.getImageData(0, 0, c.width, c.height).data
  p = []
  for (let y = 0; y < c.height; y += 3) for (let x = 0; x < c.width; x += 3) if (a[(y * c.width + x) * 4 + 3] > 120) p.push([(x - 4) / k, y / k - it.size])
  if (POINTS.size > 8) POINTS.clear()
  POINTS.set(id, p)
  return p
}

/** scripts with marks above their letters need more air under the small row */
function roomy(items: Item[]): Item[] {
  const key = items.find((i) => i.row === 'key')
  return key && /[\u0900-\u0a7f]/.test(key.text) ? items.map((i) => (i.row === 'small' ? { ...i, y: i.y - key.size * 0.2 } : i)) : items
}

/** where along the bottom a line stands when the middle is taken by her light: always over the dark */
const LOW: Partial<Record<Take, number>> = { near: 0.25, brow: 0.78, speaks: 0.76, heart: 0.8, hold: 0.24, notice: 0.46 }

function drawWords(ctx: Ctx, cue: Cue, line: Line) {
  const { g, v, px, t } = ctx
  const ws = wordsIn(line, cue)
  if (!ws.length) return
  const gone = lineOut(t, cue.to, outOf(cue))
  const wide = v.w > 1300
  // in a narrow window the people fill the middle: the words go below them
  const free = wide ? cue.free : 'low'
  const side = free === 'left' || free === 'right' ? free : null
  const at = CLIPS[cue.take].at
  const lay = (key: number) => roomy(block(g, ws, key, FACE, {
    x: side === 'left' ? v.w * 0.065 : side === 'right' ? v.w * 0.935 : v.w / 2,
    y: side === 'left' ? 430 : side === 'right' ? 300 : free === 'low' ? 800 : 150, // the video tile sits low on the right
    w: side ? v.w * clamp((side === 'left' ? at : 1 - at) - 0.265, 0.21, 0.4) : wide ? v.w * 0.42 : v.w * 0.86, h: side === 'left' ? 520 : side ? 430 : 230,
  }, side ?? 'center', ws.length <= 3 ? 0.56 : 0.44))

  if (cue.words === 'line') {
    g.save()
    let size = 66
    setFace(g, FACE, 'rest', size)
    const gap = () => size * 0.26
    const measure = () => ws.map((w) => g.measureText(w.text).width)
    let wd = measure(); let all = wd.reduce((a, b) => a + b, 0) + gap() * (ws.length - 1)
    if (all > v.w * 0.88) { size = Math.max(30, (size * v.w * 0.88) / all); setFace(g, FACE, 'rest', size); wd = measure(); all = wd.reduce((a, b) => a + b, 0) + gap() * (ws.length - 1) }
    const mid = (wide && LOW[cue.take]) || 0.5
    let x = clamp(v.w * mid - all / 2, v.w * 0.04, v.w * 0.96 - all)
    const items: Item[] = ws.map((w, i) => { const it: Item = { text: w.text, start: w.start, x, y: 930, size, w: wd[i], row: 'rest' }; x += wd[i] + gap(); return it })
    shade(g, items, gone * smooth((t - line.start + 300) / 500), v.w)
    sing(ctx, items, gone, 'rise')
    g.restore()
    return
  }

  if (cue.words === 'drift') {
    // the words pull apart letter by letter, as far as the two of them are
    const [first, n] = farWords(ws.map((w) => w.text))
    // beside someone who fills one half of the picture, the words keep to the other
    const end = (side === 'left' ? at : 1 - at) - 0.15
    const reach = side ? v.w * clamp((end - 0.05) / 2, 0.17, 0.24) : v.w * (wide ? 0.34 : 0.44)
    const [mid, half] = [side ? (side === 'right' ? v.w * 0.95 - reach : v.w * 0.05 + reach) : v.w / 2, reach]
    const size = Math.min(180, half * (side ? 0.3 : 0.25))
    const lift = size * (/[\u0900-\u0a7f]/.test(ws[first].text) ? 1.25 : 0.86) // of a small word above the row
    const y = Math.max(side === 'right' ? 290 : side ? 400 : free === 'low' ? 800 : 185, first ? lift + 70 : 0)
    const far = v.still ? 0.5 : smooth((t - line.start) / Math.max(1500, cue.to - line.start))
    setFace(g, FACE, 'key', size)
    const rows = ws.slice(first, first + n).map((w, i) => ({ w, i, wd: g.measureText(w.text).width }))
    const whole = rows.reduce((a, r) => a + r.wd, 0) + size * 0.4 * (n - 1)
    let x = mid - whole / 2
    const items: Item[] = rows.map((r) => { const it: Item = { text: r.w.text, start: r.w.start, x, y, size, w: r.wd, row: 'key' }; x += r.wd + size * 0.4; return it })
    shade(g, items, gone * lerp(0.7, 1, LIT[cue.take] ?? 0) * smooth((t - line.start + 300) / 500), v.w, LIT[cue.take])
    for (const [j, it] of items.entries()) split(g, it).forEach((ch, i, all) => {
      const k = out((t - it.start - i * 60) / 560)
      const from = (ch.x - mid) / (whole / 2)
      const room = Math.max(0, half - whole / 2)
      word(g, { ...ch, x: ch.x + from * room * far, y: ch.y + (1 - k) * 26 - Math.abs(from) * 34 * far + Math.sin(i * 1.7 + j) * 12 * far }, px, k * gone * (1 - 0.35 * far * Math.abs(from) * (i / all.length)), false, true)
    })
    const before = ws.slice(0, first).map((w) => w.text).join(' ')
    if (before) {
      setFace(g, FACE, 'rest', 44)
      word(g, { text: before, x: mid - half, y: y - lift, size: 44, row: 'rest' }, px, out((t - ws[0].start + 40) / 420) * gone)
    }
    const rest = ws.slice(first + n)
    setFace(g, FACE, 'rest', 58)
    let rx = mid - (rest.reduce((a, r) => a + g.measureText(r.text).width, 0) + 20 * (rest.length - 1)) / 2
    sing(ctx, rest.map((r) => { const rw = g.measureText(r.text).width; const it: Item = { ...r, x: rx, y: y + size * 0.3 + 62, size: 58, w: rw, row: 'rest' }; rx += rw + 20; return it }), gone, 'rise')
    return
  }

  if (cue.words === 'split' && ws.length > 1) {
    // earth on one side, light on the other
    const comma = ws.findIndex((w) => /[,،]$/.test(w.text))
    const cut = comma > 0 && comma < ws.length - 1 ? comma + 1 : Math.ceil(ws.length / 2)
    const [l, r] = [ws.slice(0, cut), ws.slice(cut)]
    const w = v.w * 0.3
    const [cx, cy, dx, dy] = wide ? [v.w * 0.2, 300, v.w * 0.82, 270] : [v.w / 2, 170, v.w / 2, 820]
    const a = block(g, l, 0, FACE, { x: cx, y: cy, w: wide ? w : v.w * 0.86, h: 300 }, 'center', 0.52)
    const b = block(g, r, r.length - 1, FACE, { x: dx, y: dy, w: wide ? w : v.w * 0.86, h: 330 }, 'center', 0.62)
    shade(g, [...a, ...b], gone * 0.6 * smooth((t - line.start + 300) / 500), v.w)
    for (const it of a) word(g, it, px, out((t - it.start) / 420) * gone, true)
    const dusty = a[0]
    const n = v.low ? 24 : 70
    for (let i = 0; i < n && !v.still; i++) { // dust falling off the earth word
      const k = ((t - dusty.start) / 2600 + rnd(i)) % 1
      if (t < dusty.start + rnd(i) * 900) continue
      g.fillStyle = `rgba(176,178,188,${0.6 * (1 - k) * gone})`
      g.beginPath(); g.arc(dusty.x + dusty.w * rnd(i * 3) + Math.sin(k * 5 + i) * 10, dusty.y - dusty.size * 0.45 * rnd(i * 5) + 120 * k * k, 1 + 2.4 * rnd(i * 7), 0, 7); g.fill()
    }
    sing(ctx, b, gone, 'scale')
    const lit = b.find((x) => x.row === 'key')!
    for (let i = 0; i < 9; i++) flare(g, lit.x + lit.w * (rnd(i * 3 + 1) * 1.2 - 0.1), lit.y - lit.size * (rnd(i * 5 + 2) * 1.1 - 0.12), 26 + 40 * rnd(i), gone * smooth((t - lit.start) / 600) * (v.still ? 0.8 : Math.max(0, Math.sin(t / 430 + i * 2.1))))
    return
  }

  // a block beside the people, the word that carries the thought large
  const items = lay(keyOf(ws.map((w) => w.text), cue.theme))
  const from = Math.max(ws[ws.length - 1].start + 1500, line.start + 1900, cue.to - 5400)
  const k = cue.words === 'light' ? clamp((t - from) / Math.max(1800, cue.to - from - 200)) : 0
  shade(g, items, gone * smooth((t - line.start + 300) / 500) * (1 - smooth(k * 2)), v.w, LIT[cue.take])
  if (cue.words !== 'light') return sing(ctx, items, gone, (['rise', 'slide', 'scale'] as const)[line.index % 3])

  // the last line: sung, held, then let go as light
  if (k <= 0 || v.still) return sing(ctx, items, k > 0 ? 1 - k : 1, 'rise')
  const n = items.length
  items.forEach((it, i) => {
    const mine = clamp(k * (1.25 + 0.25 * n) - 0.25 * i)
    word(g, it, px, 1 - smooth(mine * 1.7))
    const pts = pointsOf(it)
    const skip = Math.max(1, Math.ceil(pts.length / (v.low ? 160 : 620)))
    bloom(g, it, Math.sin(Math.PI * clamp(mine * 1.3)))
    for (let j = 0; j < pts.length; j += skip) {
      const p = clamp(mine * 1.5 - 0.5 * rnd(j + i))
      if (p <= 0 || p >= 1) continue
      const [x, y] = pts[j]
      glow(g, it.x + x + Math.sin(j + p * 5) * 46 * p + (rnd(j) - 0.4) * 190 * p, it.y + y - 420 * p * p - 60 * p * rnd(j * 3), 5 + 9 * rnd(j * 2), Math.sin(Math.PI * p) * 0.95)
    }
  })
}

// ---------- the opening ----------

function names(track: Track): string {
  const feat = /[([](?:feat\.?|ft\.?|with)\s+([^)\]]+)/i.exec(track.title)?.[1]
  const list = [...(track.artists?.length ? track.artists : [track.artist]), ...(feat ? [feat] : [])]
  return list.filter((n, i) => list.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i).join('  /  ')
}

function opening(ctx: Ctx, p: Plan, track: Track) {
  const { g, v, px, t } = ctx
  const [sky, both] = p.shots
  if (t < p.dive) drawShot(g, sky, v)
  if (t < p.quiet) return
  // the post: the next picture inside a card, then the camera goes through it
  const inn = v.still ? 1 : out((t - p.quiet) / 900)
  const dive = v.still ? (t > p.post ? 1 : 0) : smooth((t - p.post) / Math.max(600, p.dive - p.post))
  const cw = Math.min(620, v.w * 0.8); const ph = cw * 0.86; const top = 500 - (ph + 236) / 2 + (1 - inn) * 90
  const cx = (v.w - cw) / 2
  const r = { x: lerp(cx, 0, dive), y: lerp(top + 82, 0, dive), w: lerp(cw, v.w, dive), h: lerp(ph, 1000, dive) }
  g.save()
  g.globalAlpha = inn
  g.fillStyle = `rgba(6,22,74,${0.62 * inn})`; g.fillRect(0, 0, v.w, 1000)
  const z = 1 + dive * 0.9
  g.save(); g.translate(v.w / 2, 500); g.scale(z, z); g.translate(-v.w / 2, -500); g.globalAlpha = inn * (1 - smooth(dive * 1.8))
  g.fillStyle = '#0a1733'; g.beginPath(); g.roundRect(cx, top, cw, ph + 236, 26); g.fill()
  g.strokeStyle = 'rgba(176,205,250,.28)'; g.lineWidth = 1.5; g.stroke()
  glow(g, cx + 46, top + 41, 42, 0.7); g.fillStyle = '#eaf3ff'; g.beginPath(); g.arc(cx + 46, top + 41, 21, 0, 7); g.fill()
  g.fillStyle = '#0a1733'; g.beginPath(); g.arc(cx + 53, top + 35, 17, 0, 7); g.fill() // a small moon for a face
  ;(g as G & { letterSpacing: string }).letterSpacing = '0px'
  g.font = '500 25px "Inter Film", "Segoe UI", sans-serif'; g.fillStyle = '#f2f7ff'; g.fillText('Watching from afar', cx + 82, top + 50)
  const by = top + 82 + ph
  const like = smooth((t - p.quiet - 1500) / 260); const pop = 1 + 0.35 * Math.sin(Math.PI * clamp((t - p.quiet - 1500) / 420))
  g.save(); g.translate(cx + 46, by + 40); g.scale(pop, pop); g.beginPath(); g.moveTo(0, 15); g.bezierCurveTo(-30, -6, -14, -24, 0, -9); g.bezierCurveTo(14, -24, 30, -6, 0, 15)
  g.strokeStyle = '#eaf3ff'; g.lineWidth = 2.6; g.stroke(); g.fillStyle = `rgba(234,243,255,${like})`; g.fill(); g.restore()
  g.strokeStyle = '#eaf3ff'; g.lineWidth = 2.6; g.beginPath(); g.arc(cx + 100, by + 38, 14, 0.9, 6.9); g.lineTo(cx + 116, by + 54); g.stroke()
  g.font = `italic 400 34px ${SERIF}`; g.fillStyle = '#fff'; g.fillText(LINE, cx + 28, by + 92, cw - 56)
  g.font = '400 20px "Inter Film", "Segoe UI", sans-serif'; g.fillStyle = '#a9c8f7'; g.fillText('#doorondooron', cx + 28, by + 128)
  g.restore()
  g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip()
  g.translate(r.x, r.y); g.scale(r.h / 1000, r.h / 1000)
  drawShot(g, both, { ...v, w: (r.w / r.h) * 1000 })
  g.restore()
  // the title
  const k = (t - p.dive + 200) / 900
  if (k <= 0) return
  const gone = lineOut(t, p.titleEnd)
  const ws = track.title.replace(/\s*[([].*$/, '').split(/\s[-–—]\s/)[0].split(/\s+/).filter(Boolean)
  const size = Math.min(200, v.w * 0.13)
  const mid = v.w / 2 // between the two worlds
  setFace(g, FACE, 'key', size)
  const text = ws.join(' ')
  const w = g.measureText(text).width
  const it: Item = { text, start: p.dive - 200, x: mid - w / 2, y: 235, size, w, row: 'key' }
  shade(g, [it], gone * smooth(k) * 0.7, v.w)
  sing(ctx, [it], gone, 'rise')
  const small = names(track).toUpperCase()
  const sp = Math.min(30, v.w * 0.028)
  setFace(g, FACE, 'small', sp)
  word(g, { text: small, x: mid - g.measureText(small).width / 2, y: 312, size: sp, row: 'small' }, px, smooth(k - 0.7) * gone)
}

/** the whole film at one moment */
function drawDooron(g: G, W: number, H: number, t: number, lines: Line[], plan: Plan, track: Track, { words, ...o }: { still: boolean; low: boolean; words: boolean }) {
  const px = H / 1000
  const v: View = { w: W / px, t, ...o }
  g.setTransform(px, 0, 0, px, 0, 0)
  g.globalAlpha = 1
  const ctx = { g, v, px, t }
  const i = Math.max(0, plan.shots.findIndex((s) => t < s.to))
  const shot = plan.shots[i]
  if (t < plan.titleEnd) opening(ctx, plan, track)
  else {
    // one picture melts into the next while both still move
    const k = i ? smooth((t - shot.from) / FADE) : 1
    if (k < 1) drawShot(g, plan.shots[i - 1], v)
    drawShot(g, shot, v, k)
  }
  motes(g, v)
  if (words) for (const c of plan.cues) if (t >= c.from && t < c.to && lines[c.line]) drawWords(ctx, c, lines[c.line])
  const next = plan.shots[i + 1]
  if (next && next.from - t < 2500) warm(next, v.still)
  rest()
}

const NO_CUTS: number[] = []
const FONTS = [`italic 100px ${SERIF}`, '300 40px "Inter Film"']

export default function Dooron({ lyrics, track, reduced, lite }: { lyrics: Lyrics | null; track: Track; reduced: boolean; lite: boolean }) {
  const lines = useMemo(() => lyrics?.lines ?? [], [lyrics])
  const plan = useMemo(() => planFilm(lines, track.durationMs ?? 0), [lines, track.durationMs])
  // a word drawn before its font is there would be kept in the wrong one
  const ready = useRef(false)
  useEffect(() => {
    let on = true
    void Promise.allSettled(FONTS.map((f) => document.fonts.load(f))).then(() => { if (on) { SHEETS.clear(); POINTS.clear(); ready.current = true } })
    return () => { on = false; rest(true); SHEETS.clear(); POINTS.clear() }
  }, [])
  return <FilmCanvas fade={0} cuts={NO_CUTS} reduced={reduced} lite={lite} fonts={FONTS} draw={(g, W, H, t, o) => drawDooron(g, W, H, t, lines, plan, track, { ...o, words: ready.current })} />
}
