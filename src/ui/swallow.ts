import { makeVenom, type Piece } from './venom'

/**
 * How a notice leaves (the owner's notify reel): silver strings come out of the menu bubble and take hold of
 * it, the liquid silver runs down them, swallows them, closes over the notice and draws it in, and the
 * bubble gulps. The same two steps as the menu's Q (qGrip.ts), and the same metal (venom.ts). The bubble is the top bar's menu button: every notice drops
 * out of that bar and rests right under it, so the pull is short and never crosses the lyrics (the Q tab
 * in the bottom corner would drag it over the whole song).
 */
const STRINGS = 190 // the strings come out and take hold
const REACH = 390 // and the liquid has run down them
const HOLD = 60
const PULL = 360
export const SWALLOW_MS = REACH + HOLD + PULL

const clamp = (t: number) => Math.min(1, Math.max(0, t))
const out = (t: number) => 1 - (1 - clamp(t)) ** 3
const into = (t: number) => clamp(t) ** 2.4
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

type P = readonly [number, number]
/**
 * One strand as a closed shape: from `a` towards `b`, bowed sideways by `bow`, grown to `t` of its
 * length. Thick at the root, thin along the way, with a small pad at the tip.
 */
export function strand(a: P, b: P, bow: number, t: number, w = 1): string {
  const N = 9
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const len = Math.hypot(dx, dy) || 1
  const [nx, ny] = [-dy / len, dx / len]
  const left: string[] = [], right: string[] = []
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * t
    const side = Math.sin(u * Math.PI) * bow
    const [x, y] = [a[0] + dx * u + nx * side, a[1] + dy * u + ny * side]
    const r = w * (4.6 * (1 - i / N) ** 1.8 + 1.1 + 2.6 * clamp((i / N - 0.72) / 0.28) ** 2)
    left.push(`${(x + nx * r).toFixed(1)} ${(y + ny * r).toFixed(1)}`)
    right.unshift(`${(x - nx * r).toFixed(1)} ${(y - ny * r).toFixed(1)}`)
    if (i === N) left.push(`${(x + (dx / len) * r * 1.2).toFixed(1)} ${(y + (dy / len) * r * 1.2).toFixed(1)}`)
  }
  return `M${left.join('L')}L${right.join('L')}Z`
}

/** the canvas reaches this far each way from the bubble's mouth */
const AREA = 300
let venom: ReturnType<typeof makeVenom> | null = null // one for every notice: it only holds work space

/** Let the menu bubble take `el` in, then call `done`. Returns a stop function. A plain fade when the bar is not there to see. */
export function swallow(el: HTMLElement, reduced: boolean, done: () => void): () => void {
  el.style.pointerEvents = 'none'
  const app = el.closest<HTMLElement>('.app')
  const nav = app?.querySelector<HTMLElement>('.dock-nav')
  const bubble = app?.querySelector<HTMLElement>('#menu-btn')
  const box = el.getBoundingClientRect()
  const shown = bubble && nav && +getComputedStyle(nav).opacity > 0.6 && getComputedStyle(nav).visibility !== 'hidden'
  if (reduced || !shown || !box.width || document.hidden) {
    const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' })
    fade.onfinish = done
    return () => { fade.cancel(); el.style.pointerEvents = '' }
  }
  const to = bubble.getBoundingClientRect()
  const mouth: P = [to.left + to.width / 2, nav.getBoundingClientRect().bottom - 1]
  // the strings land on its face, spread out round the place nearest the bubble
  const near = Math.min(box.right - 26, Math.max(box.left + 26, mouth[0]))
  const wide = Math.min(Math.max(near - box.left, box.right - near), 200)
  const deep = Math.min(box.height, 64)
  const grips: P[] = [[-1, 0.34], [-0.52, 0.62], [0.04, 0.44], [0.55, 0.66], [1, 0.36]].map(([x, y]) => [Math.min(box.right - 12, Math.max(box.left + 12, near + x * wide)), box.top + y * deep])
  venom ??= makeVenom(AREA)
  const body = venom
  const dpr = Math.min(2, devicePixelRatio || 1)
  const cv = document.createElement('canvas')
  cv.className = 'swallow'
  cv.setAttribute('aria-hidden', 'true')
  cv.width = cv.height = AREA * 2 * dpr
  Object.assign(cv.style, { left: `${mouth[0] - AREA}px`, top: `${mouth[1] - AREA}px`, width: `${AREA * 2}px`, height: `${AREA * 2}px` })
  const g = cv.getContext('2d')!
  app!.append(cv)
  // it turns round the point the strings hold, so that is the part that goes in first
  el.style.transformOrigin = `${near - box.left}px 0px`
  const gulp = { duration: 520, easing: 'cubic-bezier(.3, 1.2, .5, 1)' }
  let raf = 0, t0 = 0
  const frame = (now: number) => {
    t0 ||= now
    const t = now - t0
    const tug = Math.sin(clamp((t - REACH) / HOLD) * Math.PI) * 3
    const p = into((t - REACH - HOLD) / PULL)
    const [dx, dy] = [(mouth[0] - near) * p, (mouth[1] - box.top) * p + tug]
    const [sx, sy] = [lerp(1, 0.06, p), lerp(1, 0.2, p ** 1.4)]
    el.style.translate = `${dx}px ${dy}px`
    el.style.scale = `${sx} ${sy}`
    el.style.opacity = String(1 - clamp((p - 0.8) / 0.2))

    // everything from here is in px from the mouth
    const swell = 13 * Math.sin(Math.min(1, t / 160) * Math.PI * 0.5) * (1 - 0.4 * p)
    const ran = out((t - STRINGS * 0.7) / (REACH - STRINGS * 0.7)) // how far down the strings the liquid is
    const left = 1 - 0.75 * p
    const held = grips.map((h): P => [near + dx + (h[0] - near) * sx - mouth[0], box.top + dy + (h[1] - box.top) * sy - mouth[1]])
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, AREA * 2, AREA * 2)
    g.translate(AREA, AREA)
    g.beginPath()
    g.rect(-AREA, 0, AREA * 2, AREA) // nothing shows above the bar's edge: it all comes out of there
    g.clip()
    g.lineJoin = 'round'
    g.strokeStyle = 'rgba(8, 9, 13, .75)'
    g.lineWidth = 1.2
    held.forEach((tip, i) => {
      const grown = out((t - i * 14) / STRINGS)
      const shape = new Path2D(strand([(i - 2) * 4.5, swell * 0.3], tip, (i - 2) * -6 * (1 - p) * (1 - 0.5 * ran) + Math.sin(t / 60 + i * 2) * 2 * (1 - grown), Math.max(0.04, grown), 0.72 - 0.2 * p))
      const m = g.createLinearGradient(tip[0] - 4, 0, tip[0] + 4, 2)
      for (const [at, c] of [[0, '#fff'], [0.3, '#d3d8e0'], [0.5, '#6d7582'], [0.68, '#e9ecf1'], [1, '#8f97a5']] as const) m.addColorStop(at, c)
      g.fillStyle = m
      g.stroke(shape)
      g.fill(shape)
    })
    const limbs: Piece[] = [{ ax: -13, ay: -5, ar: 3 + swell * 0.6, bx: 13, by: -5, br: 3 + swell * 0.6 }]
    if (ran > 0.02) {
      // three arms, the middle one first
      for (const [i, w, late] of [[2, 8.5, 0], [1, 6.5, 0.12], [3, 6.5, 0.16]]) {
        const k = clamp((ran - late) / (1 - late))
        const [x, y] = held[i]
        if (k > 0.03) limbs.push({ ax: (i - 2) * 5, ay: 0, ar: w * left, bx: x * k, by: y * k, br: w * (0.62 + 0.3 * k) * left })
      }
      // there it spreads along the notice, and as it pulls it closes over the whole face
      const spread = clamp((ran - 0.75) / 0.25)
      if (spread > 0.02) {
        const shut = clamp((t - REACH - HOLD * 0.5) / (PULL * 0.5))
        const face = (deep / 2) * sy // half of the notice's height, as it shrinks
        const mid = [held[2][0], box.top + dy - mouth[1] + face]
        const thick = lerp(6.5, face + 5, shut) * spread
        for (const end of [held[0], held[4]]) limbs.push({ ax: mid[0], ay: mid[1], ar: thick, bx: lerp(mid[0], end[0], spread), by: mid[1], br: thick * lerp(0.6, 0.95, shut) })
      }
    }
    body.draw(g, limbs, t, dpr)
    if (t < SWALLOW_MS) raf = requestAnimationFrame(frame)
    else {
      cv.remove()
      bubble.animate({ scale: ['1 1', '1.3 1.22', '.9 .94', '1.06 1.03', '1 1'] }, gulp)
      nav.animate({ transform: ['none', 'scale(1.03, 1.08)', 'scale(.985, .97)', 'none'] }, gulp)
      done()
    }
  }
  raf = requestAnimationFrame(frame)
  return () => {
    cancelAnimationFrame(raf)
    cv.remove()
    // taken back half way (the same notice is wanted again): it stands where it was
    Object.assign(el.style, { translate: '', scale: '', opacity: '', transformOrigin: '', pointerEvents: '' })
  }
}
