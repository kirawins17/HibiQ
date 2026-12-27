import { clock } from '@/core/clock'
import { CLIPS } from './dooronClips'
import type { Shot, Take } from './dooronPlan'
import { clamp, lerp, rnd, smooth, type G } from './filmKit'
import { once } from './plates'

/**
 * The pictures of Dooron Dooron: finished clips (tools/dooron-film.py makes them), shown full size and in step with the
 * song. Like plates.ts, but a clip is let go as soon as its picture is over, so never more than three are in memory.
 */
const BASE = `${import.meta.env.BASE_URL}egg/film/dd-`
interface Reel { v: HTMLVideoElement; used: number; url?: string; failed?: number }
const reels = new Map<Take, Reel>()

function reel(name: Take): Reel {
  let r = reels.get(name)
  if (!r || (r.failed && performance.now() - r.failed > 3000)) {
    const v = document.createElement('video')
    v.muted = true; v.playsInline = true; v.preload = 'auto'
    const made: Reel = { v, used: 0 }
    reels.set(name, (r = made))
    // whole: the app's own file server cannot seek in a video
    fetch(`${BASE}${name}.mp4`).then((x) => (x.ok ? x.blob() : Promise.reject())).then((b) => {
      if (reels.get(name) === made) v.src = made.url = URL.createObjectURL(b)
    }).catch(() => { made.failed = performance.now() })
  }
  r.used = performance.now()
  return r
}
const seek = (v: HTMLVideoElement, to: number, slack: number) => { if (v.readyState >= 1 && !v.seeking && Math.abs(v.currentTime - to) > slack) v.currentTime = to }

/** where in its clip a picture is at `t`, in seconds */
export const placeOf = (s: Shot, t: number, still = false) => {
  const secs = CLIPS[s.take].secs
  const from = Number.isFinite(s.from) ? s.from : 0
  if (still) return s.skip / 1000 + (secs - s.skip / 1000) * 0.45 // one good moment of it, held
  return clamp(s.skip / 1000 + ((t - from) / 1000) * s.rate, 0, secs - 0.06)
}
/** get a picture ready before it comes */
export function warm(s: Shot, still: boolean) {
  const { v } = reel(s.take)
  if (!v.paused) v.pause()
  seek(v, placeOf(s, Number.isFinite(s.from) ? s.from : 0, still), 0.05)
}
/** pause what no picture asked for, and free it */
export function rest(all = false) {
  const now = performance.now()
  for (const [name, r] of reels) {
    if (!all && now - r.used < 250) continue
    r.v.pause(); r.v.removeAttribute('src'); r.v.load()
    if (r.url) URL.revokeObjectURL(r.url)
    reels.delete(name)
  }
}

const NAVY = 'rgb(3,11,64)'
export interface View { w: number; t: number; still: boolean; low: boolean }

/** a picture over the whole of a w x 1000 space, cut at the sides so that its people stay in */
export function drawShot(g: G, s: Shot, v: View, a = 1) {
  const { v: el } = reel(s.take)
  const at = placeOf(s, v.t, v.still)
  if (!v.still && clock.isPlaying() && at < CLIPS[s.take].secs - 0.07) {
    seek(el, at, 0.35)
    el.playbackRate = clamp(s.rate + (at - el.currentTime) * 0.3, 0.1, 2)
    if (el.paused) void el.play().catch(() => {})
  } else {
    if (!el.paused) el.pause()
    seek(el, at, 0.004) // exact, so the same second is the same picture
  }
  g.save()
  g.globalAlpha *= a
  if (el.readyState < 2) { // still loading: the empty night
    const q = g.createLinearGradient(0, 0, 0, 1000)
    q.addColorStop(0, '#020a3a'); q.addColorStop(0.6, '#07206e'); q.addColorStop(1, '#030b3c')
    g.fillStyle = q; g.fillRect(0, 0, v.w, 1000)
  } else {
    // a tall window: the whole width as a soft band, so the two stay together and the words have their own place
    const tall = smooth((1050 - v.w) / 350)
    const k = lerp(Math.max(v.w / 1600, 1000 / 900), (v.w * 1.2) / 1600, tall)
    const [w, h] = [1600 * k, 900 * k]
    const top = lerp(500, 410, tall) - h / 2
    g.imageSmoothingQuality = v.low ? 'low' : 'medium'
    if (tall) { g.fillStyle = NAVY; g.fillRect(0, 0, v.w, 1000) }
    g.drawImage(el, clamp(v.w / 2 - lerp(CLIPS[s.take].at, 0.5, tall) * w, v.w - w, 0), top, w, h)
    for (const [y0, y1] of top > 0 ? [[top - 2, top + h * 0.3], [top + h + 2, top + h * 0.7]] : []) {
      const q = g.createLinearGradient(0, y0, 0, y1)
      q.addColorStop(0, NAVY); q.addColorStop(1, 'rgba(3,11,64,0)')
      g.fillStyle = q; g.fillRect(0, Math.min(y0, y1), v.w, Math.abs(y1 - y0))
    }
  }
  g.restore()
}

/** a soft point of light */
export function glow(g: G, x: number, y: number, r: number, a: number) {
  if (a <= 0.004 || r <= 0) return
  const c = once('dd-glow', 128, 128, (d) => {
    const q = d.createRadialGradient(64, 64, 0, 64, 64, 64)
    q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.14, 'rgba(232,243,255,.85)'); q.addColorStop(0.35, 'rgba(140,190,255,.32)'); q.addColorStop(0.7, 'rgba(60,120,255,.08)'); q.addColorStop(1, 'rgba(40,90,255,0)')
    d.fillStyle = q; d.fillRect(0, 0, 128, 128)
  })
  const was = g.globalAlpha
  g.globalAlpha = was * Math.min(1, a)
  g.drawImage(c, x - r, y - r, r * 2, r * 2)
  g.globalAlpha = was
}
/** a small star with four thin rays */
export function flare(g: G, x: number, y: number, r: number, a: number) {
  if (a <= 0.004) return
  const c = once('dd-flare', 160, 160, (d) => {
    for (const turn of [0, Math.PI / 2]) {
      d.save(); d.translate(80, 80); d.rotate(turn); d.scale(1, 0.035)
      const q = d.createRadialGradient(0, 0, 0, 0, 0, 80)
      q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.3, 'rgba(210,230,255,.6)'); q.addColorStop(1, 'rgba(120,170,255,0)')
      d.fillStyle = q; d.beginPath(); d.arc(0, 0, 80, 0, 7); d.fill(); d.restore()
    }
  })
  glow(g, x, y, r * 0.5, a)
  const was = g.globalAlpha
  g.globalAlpha = was * Math.min(1, a)
  g.drawImage(c, x - r, y - r, r * 2, r * 2)
  g.globalAlpha = was
}
/** a few lit specks that drift through the air, near and far */
export function motes(g: G, v: View) {
  const n = v.low ? 9 : 22
  g.save()
  g.globalCompositeOperation = 'screen' // light only ever adds
  for (let i = 0; i < n; i++) {
    const near = rnd(i * 5 + 2)
    const s = v.still ? 0 : v.t / 1000
    const x = ((((rnd(i) * 1.2 + s * (0.004 + 0.007 * near) * (i % 3 ? 1 : -1)) % 1.2) + 1.2) % 1.2) * v.w - v.w * 0.1 + Math.sin(s * 0.3 + i) * 18
    const y = (((rnd(i * 3 + 1) * 1100 - s * (5 + 11 * near)) % 1100) + 1100) % 1100 - 50
    glow(g, x, y, 5 + 13 * near * near, (0.16 + 0.34 * rnd(i * 7)) * (v.still ? 0.8 : 0.6 + 0.4 * Math.sin(s * (0.5 + rnd(i * 9)) + i * 2)))
  }
  g.restore()
}
