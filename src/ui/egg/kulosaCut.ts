/**
 * The night edit, drawn whole into one 2D canvas from the song time: panels of the clip and the stills,
 * the man cut out on top of them, and the four ways things arrive (wind, blade, chain, flash).
 */
import { BEAT, SRCS, beatOf, cropOf, cutBoxes, panelBox, shotAt, type Box, type Layer } from './kulosaPlan'

export type Pics = Partial<Record<string, CanvasImageSource>>
const INK = '#07080b'
const PAPER = '#eef3fe'
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x))

/** a diagonal cut sweeping across a box from the `dir` side, with a thin white edge while it runs */
function blade(ctx: CanvasRenderingContext2D, b: Box, age: number, dir: number) {
  const e = outExpo(clamp01(age / 0.16))
  const slant = b.h * 0.5
  const run = b.w + slant * 2
  const edge = dir > 0 ? b.x - slant + e * run : b.x + b.w + slant - e * run
  const back = dir > 0 ? b.x - slant : b.x + b.w + slant
  ctx.beginPath()
  ctx.moveTo(back, b.y)
  ctx.lineTo(edge + slant * dir, b.y)
  ctx.lineTo(edge, b.y + b.h)
  ctx.lineTo(back, b.y + b.h)
  ctx.closePath()
  ctx.clip()
  return e < 1 ? () => {
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(edge + slant * dir, b.y)
    ctx.lineTo(edge, b.y + b.h)
    ctx.stroke()
  } : null
}

function panel(ctx: CanvasRenderingContext2D, l: Layer, W: number, H: number, pics: Pics, age: number, grow: number) {
  const b = panelBox(l, W, H)
  // a hairline of ink between panels
  const g = 2
  const r = { x: b.x + (b.x > 1 ? g : 0), y: b.y + (b.y > 1 ? g : 0), w: b.w - (b.x > 1 ? g : 0) - (b.x + b.w < W - 1 ? g : 0), h: b.h - (b.y > 1 ? g : 0) - (b.y + b.h < H - 1 ? g : 0) }
  let edge: (() => void) | null = null
  if (l.move === 'blade') edge = blade(ctx, r, age, l.dir ?? 1)
  ctx.beginPath()
  ctx.rect(r.x, r.y, r.w, r.h)
  ctx.clip()
  if (l.src === 'ink' || l.src === 'paper') {
    ctx.fillStyle = l.src === 'ink' ? INK : PAPER
    ctx.fillRect(r.x, r.y, r.w, r.h)
  } else {
    const pic = pics[l.src]
    if (!pic) return
    const c = cropOf(l, b, grow)
    // the plan counts in the first cut's px; the files are bigger now
    const k = ((pic as HTMLVideoElement).videoWidth || (pic as HTMLImageElement).naturalWidth) / SRCS[l.src as keyof typeof SRCS][0]
    ctx.drawImage(pic, c.sx * k, c.sy * k, c.sw * k, c.sh * k, b.x, b.y, b.w, b.h)
    if (l.dim) {
      ctx.globalAlpha = l.dim
      ctx.fillStyle = INK
      ctx.fillRect(r.x, r.y, r.w, r.h)
      ctx.globalAlpha = 1
    }
  }
  if (l.move === 'flash') {
    ctx.fillStyle = `rgba(255,255,255,${1 - clamp01(age / 0.14)})`
    ctx.fillRect(r.x, r.y, r.w, r.h)
  }
  edge?.()
}

function cut(ctx: CanvasRenderingContext2D, l: Layer, W: number, H: number, pics: Pics, age0: number, grow: number, words: Box | null) {
  const pic = pics[l.src]
  if (!pic) return
  const dir = l.dir ?? 1
  cutBoxes(l, W, H, words).forEach((b, i) => {
    const age = age0 - i * 0.07
    if (age < 0) return
    ctx.save()
    const cx = b.x + b.w / 2
    const cy = b.y + b.h / 2
    let edge: (() => void) | null = null
    if (l.move === 'wind') {
      // blown in from the side, smeared, then still drifting with the wind
      const e = outExpo(clamp01(age / 0.34))
      const dx = (1 - e) * -dir * W * 0.6 + dir * W * 0.012 * age
      if (e < 0.97) {
        for (let k = 3; k >= 1; k--) {
          ctx.globalAlpha = 0.16
          ctx.drawImage(pic, b.x + dx - dir * k * W * 0.05 * (1 - e), b.y, b.w, b.h)
        }
        ctx.globalAlpha = 1
      }
      ctx.translate(cx + dx, cy)
      ctx.transform(1, 0, (1 - e) * dir * -0.3, 1, 0, 0)
    } else if (l.move === 'chain') {
      // swung up on the chain from below the window, a sway that dies away about a point over his head
      // (from below, so his cut-off bottom edge is never seen)
      const rise = (1 - outExpo(clamp01(age / 0.26))) * H * 0.8
      const a = dir * 0.09 * Math.exp(-3.4 * age) * Math.cos(8.5 * age)
      ctx.translate(cx, b.y - b.h * 0.3 + rise)
      ctx.rotate(a)
      ctx.translate(0, b.h * 0.8)
    } else {
      if (l.move === 'blade') edge = blade(ctx, b, age, dir)
      if (l.move === 'flash') ctx.filter = `brightness(${1 + 5 * (1 - clamp01(age / 0.1))})`
      ctx.translate(cx, cy)
    }
    ctx.scale(grow, grow)
    ctx.drawImage(pic, -b.w / 2, -b.h / 2, b.w, b.h)
    ctx.restore()
    edge?.()
  })
}

// ---------- the finish: camera, colour split, glow, grade, grain ----------

const sheet = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h })
let small: HTMLCanvasElement | null = null
let copy: HTMLCanvasElement | null = null
let grain: HTMLCanvasElement | null = null
function grainTile() {
  if (grain) return grain
  grain = sheet(256, 256)
  const g = grain.getContext('2d')!
  const d = g.createImageData(256, 256)
  for (let i = 0; i < d.data.length; i += 4) {
    d.data[i] = d.data[i + 1] = d.data[i + 2] = 128 + (Math.random() + Math.random() - 1) * 120
    d.data[i + 3] = 255
  }
  g.putImageData(d, 0, 0)
  return grain
}
/** gives the scratch pictures back when the scene leaves */
export function dropFinish() { small = copy = grain = null }

/** the camera at song second t: thrown in on a cut, a nudge on the beat, else still. Never past the frame's own edge. */
function camera(t: number, from: number, W: number) {
  const age = Math.max(0, t - from)
  const beat = beatOf(t)
  const hit = Math.exp(-age * 11)
  const z = 1 + 0.085 * hit + 0.012 * Math.exp(-(beat - Math.floor(beat)) * BEAT * 9)
  const room = ((z - 1) / 2) * W
  return { z, x: room * 0.8 * hit * Math.sin(age * 58 + from * 7), y: room * 0.4 * hit * Math.cos(age * 47 + from * 3), hit }
}

function finish(ctx: CanvasRenderingContext2D, t: number, W: number, H: number, hit: number) {
  const cv = ctx.canvas
  const w8 = Math.max(1, Math.round(W / 8))
  const h8 = Math.max(1, Math.round(H / 8))
  // the first frames of a cut: smeared along the throw, red and blue pulled apart
  if (hit > 0.12) {
    if (!copy || copy.width !== cv.width >> 1 || copy.height !== cv.height >> 1) copy = sheet(cv.width >> 1, cv.height >> 1)
    const c = copy.getContext('2d')!
    const off = hit * W * 0.012
    for (const [ink, side] of [['#f00', 1], ['#0af', -1]] as const) {
      c.globalCompositeOperation = 'copy'
      c.drawImage(cv, 0, 0, copy.width, copy.height)
      c.globalCompositeOperation = 'multiply'
      c.fillStyle = ink
      c.fillRect(0, 0, copy.width, copy.height)
      ctx.globalCompositeOperation = 'lighten'
      ctx.globalAlpha = 0.85 * Math.min(1, hit * 1.6)
      ctx.drawImage(copy, side * off, 0, W, H)
      ctx.globalAlpha = 0.3 * hit
      ctx.drawImage(copy, side * off * 2.4, 0, W, H)
    }
  }
  // light bleeding out of the moon and the whites
  if (!small || small.width !== w8 || small.height !== h8) small = sheet(w8, h8)
  const s = small.getContext('2d')!
  s.globalCompositeOperation = 'copy'
  s.filter = 'contrast(1.7) brightness(.62) blur(3px)'
  s.drawImage(cv, 0, 0, w8, h8)
  s.filter = 'none'
  ctx.imageSmoothingQuality = 'high'
  ctx.globalCompositeOperation = 'screen'
  ctx.globalAlpha = 0.3 + 0.25 * hit
  ctx.drawImage(small, 0, 0, W, H)
  // cold in the shadows, darker towards the corners
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'soft-light'
  const g = ctx.createLinearGradient(0, 0, W * 0.3, H)
  g.addColorStop(0, 'rgb(150 170 255 / .3)')
  g.addColorStop(1, 'rgb(10 12 40 / .42)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  ctx.globalCompositeOperation = 'multiply'
  const v = ctx.createRadialGradient(W / 2, H * 0.46, Math.min(W, H) * 0.42, W / 2, H * 0.5, Math.hypot(W, H) * 0.56)
  v.addColorStop(0, '#fff')
  v.addColorStop(1, '#6f7288')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, W, H)
  // film grain, a new piece of it 24 times a second of the song
  ctx.globalCompositeOperation = 'overlay'
  ctx.globalAlpha = 0.13
  const n = Math.floor(t * 24)
  const ox = (n * 97) % 256
  const oy = (n * 61) % 256
  ctx.translate(-ox, -oy)
  ctx.fillStyle = ctx.createPattern(grainTile(), 'repeat')!
  ctx.fillRect(ox, oy, W, H)
  ctx.translate(ox, oy)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

/** the whole frame at song second t (W x H css px; the context is already scaled for the screen); `rich` adds the finish */
export function drawCut(ctx: CanvasRenderingContext2D, t: number, W: number, H: number, pics: Pics, words: Box | null, rich = false) {
  const shot = shotAt(t)
  ctx.fillStyle = INK
  ctx.fillRect(0, 0, W, H)
  if (!shot) return
  ctx.imageSmoothingQuality = 'high'
  const cam = rich ? camera(t, shot.from, W) : null
  ctx.save()
  if (cam) {
    ctx.translate(W / 2 + cam.x, H / 2 + cam.y * (H / W))
    ctx.scale(cam.z, cam.z)
    ctx.translate(-W / 2, -H / 2)
  }
  for (const l of shot.layers) {
    const from = l.from ?? shot.from
    const to = l.to ?? shot.to
    if (t < from || t >= to) continue
    const age = t - from
    const grow = 1 + (l.push ?? 0) * clamp01(age / (to - from))
    ctx.save()
    if (l.box) panel(ctx, l, W, H, pics, age, grow)
    else cut(ctx, l, W, H, pics, age, grow, words)
    ctx.restore()
  }
  ctx.restore()
  if (cam) finish(ctx, t, W, H, cam.hit)
  if (shot.flash) {
    const a = 1 - clamp01((t - shot.from) / 0.12)
    if (a > 0) {
      ctx.fillStyle = `rgba(255,255,255,${a})`
      ctx.fillRect(0, 0, W, H)
    }
  }
}
