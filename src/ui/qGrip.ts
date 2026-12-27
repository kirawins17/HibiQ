import { GAP, TAIL } from './qPlace'
import { strand } from './swallow'
import { makeVenom, stretched, type Piece } from './venom'

/**
 * The menu's Q: a red metal Q on a black face, in a rim of liquid metal, with the Venom on it: a thick
 * body of the same silver that clings to the rim (venom.ts). It crawls round to the side a pointer comes
 * from and throws silver strings at it; one heavy arm runs along them, swallows them and draws the pointer
 * in. Pulled away, the arm thins, tears, hangs by a few strands and snaps back. Open, the words hang on the
 * strings and the body pours out round the one being aimed at. Dragged, it trails behind the Q.
 * Everything is in px from the Q's middle, y down.
 *
 * The metal is the liquid metal button's own shader, played back from a sheet of frames
 * (tools/bake-metal.mjs), so no WebGL context stays open for it.
 * One canvas, drawn only while something moves. Left alone there is no frame loop, also with the menu open.
 */
export const GRAB = 150
/** the canvas is a square this far each way from the Q */
export const AREA = 320
/** the strings are out and have hold of it */
const STRINGS_MS = 150
/** and the liquid has run up them: now it pulls */
const REACH_MS = 330
/** the body lies still again this long after the last touch */
const CALM_MS = 1800
/** where the coat lies on the rim when nothing is near (degrees) */
const REST = 118
/** the coat: how far each lump lies from its middle (degrees) and how big it is */
const COAT = [[-74, 3.2], [-52, 5], [-28, 7.2], [0, 8.4], [27, 7], [50, 5.6], [70, 3.6]] as const
/** a torn arm hangs by its strands this long */
const TEAR_MS = 190
/** the Q's radius, and in narrow windows */
export const R0 = 31
export const R_SMALL = 23
const SHEET = { url: `${import.meta.env.BASE_URL}brand/metal.webp`, n: 48, cols: 8, px: 96, loop: 1000 / 0.3 }

type P = readonly [number, number]
/** a damped spring: x chases `to` */
class Spring {
  v = 0
  x: number
  to: number
  private k: number
  private c: number
  constructor(x: number, to: number, k: number, c: number) { this.x = x; this.to = to; this.k = k; this.c = c }
  step(dt: number) {
    this.v += ((this.to - this.x) * this.k - this.v * this.c) * dt
    this.x += this.v * dt
    return Math.abs(this.v) > 0.02 || Math.abs(this.to - this.x) > 0.002
  }
  rest(to = this.to) { this.x = this.to = to; this.v = 0 }
}
const rad = (d: number) => (d * Math.PI) / 180
const clamp = (t: number) => Math.min(1, Math.max(0, t))
/** The Q's tail points down right (45 degrees) when it rests; this turn points it along `deg`. */
const turnTo = (deg: number) => deg - 45

/* a hand with one finger out, its tip at 0,0 and the wrist at 3,28: drawn for this, not a system cursor */
const HAND = 'M-2.6 2.6A2.6 2.6 0 0 1 2.6 2.6V11.2C3.2 9.4 6.4 9.6 6.8 11.6C7.6 10.2 10.4 10.6 10.8 12.8C11.8 11.8 14.2 12.4 14.2 14.8V19.5C14.2 24.6 11.6 28.4 6.6 28.4H3.4C.2 28.4-1.8 26.4-3.6 23.4L-8.3 16.6C-9.6 14.4-6.9 12.2-5 14L-2.6 16.5Z'
const KNUCKLES = 'M2.6 11.4V17M6.8 12V17.2M10.8 13.2V17.4'
let hand: { body: Path2D; lines: Path2D } | null = null

export interface Grip {
  /** where the words stand: their angles, how long each is and how tall, and the Q's own size */
  lay(angles: number[], lens: number[], tall: number, small: boolean): void
  /** the Q is being carried, this fast in px a second; null when it is put down */
  carry(v: P | null): void
  open(on: boolean, hop?: boolean): void
  aim(i: number): void
  /** the pointer, or null when it is gone or is busy with something else */
  pointer(at: P | null): void
  grabbed(): boolean
  still(on: boolean): void
  resize(): void
  stop(): void
}

interface Opts {
  cv: HTMLCanvasElement
  count: number
  /** tells a line how far out its word is: 0 in the Q, 1 in its place */
  grow: (i: number, g: number) => void
  /** the hand has been drawn in */
  caught: () => void
  /** the drawn hand stands in for the real pointer while it is held */
  hold: (on: boolean) => void
}

export function makeGrip({ cv, count, grow, caught, hold }: Opts): Grip {
  const g = cv.getContext('2d')!
  let raf = 0, last = 0, now = 0, dpr = 1
  let opened = false, aimed = 0, calm = false
  const turn = new Spring(0, 0, 130, 13)
  const out = new Spring(0, 0, 210, 17) // 1 while the words are out
  const lagX = new Spring(0, 0, 190, 11) // what is left behind while it is carried
  const lagY = new Spring(0, 0, 190, 11)
  const hop = new Spring(0, 0, 320, 13)
  const venom = makeVenom(AREA)
  const coat = COAT.map((_, i) => new Spring(REST, REST, 90 - i * 7, 11 - i * 0.5)) // the lumps crawl one after another
  // the arm: its end is light, its middle is heavy and comes after
  const tipX = new Spring(0, 0, 420, 24), tipY = new Spring(0, 0, 420, 24)
  const midX = new Spring(0, 0, 170, 10), midY = new Spring(0, 0, 170, 10)
  let arm = false // it is out of the Q
  let torn: { t0: number; from: P; to: P } | null = null
  let touched = 0
  const bulge = new Spring(0, 0, 240, 15)
  let angles = Array.from({ length: count }, () => 0), lens = angles.map(() => 100), tall = 34
  let base = R0
  const words = angles.map(() => new Spring(0, 0, 230, 19))
  const heavy = angles.map(() => new Spring(0, 0, 150, 17))
  let openedAt = 0
  // the catch
  let ptr: P | null = null
  let grip: { phase: 'reach' | 'pull' | 'free'; t0: number; held: boolean; seed: number; from: P } | null = null
  const pull = new Spring(0, 0, 60, 13)
  let armed = true
  let carried = false
  let flow = 0 // the metal's own clock: it runs only while something else moves
  const sheet = new Image()
  sheet.onload = () => paint()
  sheet.src = SHEET.url
  // the Q is cut out of the metal here
  const cut = document.createElement('canvas')
  const cg = cut.getContext('2d')!

  const resize = () => {
    dpr = Math.min(2, devicePixelRatio || 1)
    cv.width = cv.height = AREA * 2 * dpr
    cut.width = cut.height = 64 * dpr
    paint()
  }
  const wake = () => { if (!raf && !calm) { last = 0; raf = requestAnimationFrame(frame) } }

  const drop = () => {
    if (grip?.held) hold(false)
    grip = null
    bulge.to = 0
    pull.rest(0)
  }
  function frame(t: number) {
    raf = 0
    const dt = Math.min(0.034, last ? (t - last) / 1000 : 0.016)
    last = now = t
    flow += dt * 1000
    let busy = carried || (opened && t - touched < CALM_MS)
    // two half steps: stiff springs stay steady at 30 fps too
    for (let s = 0; s < 2; s++) {
      for (const q of [turn, out, hop, bulge, pull, lagX, lagY, tipX, tipY, midX, midY, ...coat, ...heavy]) busy = q.step(dt / 2) || busy
      words.forEach((w, i) => {
        w.to = opened && t - openedAt > i * 38 ? 1 : 0
        if (opened && !w.to) busy = true
        busy = w.step(dt / 2) || busy
      })
    }
    words.forEach((w, i) => grow(i, Math.max(0, w.x)))
    if (grip) { busy = true; catching(t) }
    if (torn && t - torn.t0 > TEAR_MS) torn = null
    if (torn) busy = true
    steer()
    if (!busy) settle()
    paint()
    if (busy) raf = requestAnimationFrame(frame)
  }
  function settle() {
    for (const q of [turn, out, hop, bulge, lagX, lagY, tipX, tipY, midX, midY, ...coat, ...words, ...heavy]) q.rest()
    arm = false
    words.forEach((w, i) => grow(i, w.x))
  }

  /** tell the body where to go: to the pointer, to the word, or back to where it sleeps */
  function steer() {
    let to = REST
    const at = grip ? handAt() : null
    if (at) to = deg(at)
    else if (opened) to = angles[aimed]
    else if (Math.hypot(lagX.to, lagY.to) > 4) to = deg([lagX.to, lagY.to])
    for (const q of coat) q.to = q.x + ((((to - q.x) % 360) + 540) % 360) - 180 // the short way round
    const held = !!grip && (grip.phase === 'pull' || (grip.phase === 'reach' && now - grip.t0 > STRINGS_MS))
    if (held && !arm) {
      arm = true
      const a = rad(to)
      for (const [q, k] of [[tipX, Math.cos(a)], [midX, Math.cos(a)], [tipY, Math.sin(a)], [midY, Math.sin(a)]] as const) q.rest(k * (base - 4))
    }
    if (!arm) return
    const home = rad(coat[3].x)
    // it takes the hand by the wrist, below the fingertip
    tipX.to = held ? at![0] + (grip!.held ? 3 : 0) : Math.cos(home) * (base - 6)
    tipY.to = held ? at![1] + (grip!.held ? 22 : 0) : Math.sin(home) * (base - 6)
    const len = Math.hypot(tipX.x, tipY.x)
    midX.to = tipX.x * 0.56
    midY.to = tipY.x * 0.56 + len * 0.11 // it hangs
  }
  const deg = (p: P) => (Math.atan2(p[1], p[0]) * 180) / Math.PI
  /** a point of the arm, 0 at the Q and 1 at its end */
  function along(u: number): P {
    const a = Math.atan2(midY.x, midX.x), v = 1 - u
    const [x0, y0] = [Math.cos(a) * (base + 3), Math.sin(a) * (base + 3)] // off the Q's face, so the Q stays to be seen
    return [v * v * x0 + 2 * u * v * midX.x + u * u * tipX.x, v * v * y0 + 2 * u * v * midY.x + u * u * tipY.x]
  }
  function catching(t: number) {
    const c = grip!
    const age = t - c.t0
    if (c.phase === 'reach') {
      if (!ptr) return let_go(t)
      if (age > REACH_MS) {
        c.phase = 'pull'
        c.t0 = t
        c.held = true
        hold(true)
        pull.to = 1
      }
    } else if (c.phase === 'pull') {
      if (!ptr) return let_go(t)
      // the nearer the pointer already is, the less there is to pull
      if (pull.x > 0.8 || age > 620) { let_go(t); armed = false; caught() }
    } else if (age > 190) drop()
  }
  function let_go(t: number) {
    if (!grip) return
    // stretched far enough it tears: the far piece stays with the hand, the rest snaps home
    if (grip.held && Math.hypot(tipX.x, tipY.x) > base + 34) {
      torn = { t0: t, from: along(0.62), to: [tipX.x, tipY.x] }
      const [x, y] = along(0.44)
      tipX.x = x; tipY.x = y
      tipX.v *= 0.2; tipY.v *= 0.2
    }
    grip.from = handAt()
    grip.phase = 'free'
    grip.t0 = t
    bulge.to = 0
  }
  /** where the drawn hand is: on the pointer, then closer and closer to the Q */
  function handAt(): P {
    const c = grip!
    if (c.phase === 'free') {
      const k = clamp((now - c.t0) / 170) ** 0.6
      const to = ptr ?? c.from
      return [c.from[0] + (to[0] - c.from[0]) * k, c.from[1] + (to[1] - c.from[1]) * k]
    }
    const p = ptr ?? c.from
    const d = Math.hypot(...p) || 1
    const keep = Math.min(1, (base + 8) / d) // it stops at the drop's skin
    const k = 1 - (1 - keep) * clamp(pull.x)
    c.from = [p[0] * k, p[1] * k]
    return c.from
  }

  // ---- paint
  /** polished metal: light, dark horizon, light again, across the way from a to b */
  const metal = (x0: number, y0: number, x1: number, y1: number) => {
    const m = g.createLinearGradient(x0, y0, x1, y1)
    for (const [at, c] of [[0, '#ffffff'], [0.22, '#d9dde5'], [0.46, '#7d8592'], [0.56, '#4f5662'], [0.64, '#c6ccd6'], [0.82, '#f3f5f9'], [1, '#8f97a5']] as const) m.addColorStop(at, c)
    return m
  }
  /** one silver string */
  function line(a: P, b: P, bow: number, t: number, w: number) {
    const shape = new Path2D(strand(a, b, bow, t, w))
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const len = Math.hypot(dx, dy) || 1
    const [nx, ny] = [(-dy / len) * 5 * w, (dx / len) * 5 * w]
    g.strokeStyle = 'rgba(8, 9, 13, .72)'
    g.lineWidth = 1.6
    g.stroke(shape)
    g.fillStyle = metal(a[0] - nx, a[1] - ny, a[0] + nx, a[1] + ny)
    g.fill(shape)
  }
  /** the strings, under the liquid: they go first, and what it has run over is inside it */
  function strings(at: P | null, R: number) {
    words.forEach((w, i) => {
      if (w.x < 0.04) return
      const a = rad(angles[i])
      const far = (GAP - 5) * Math.max(w.x, Math.min(1, w.x * 1.7))
      const bare = 1 - clamp(heavy[i].x * 1.6)
      if (far > R - 4 && bare > 0.02) line([Math.cos(a) * (R - 8), Math.sin(a) * (R - 8) + hop.x], [Math.cos(a) * far, Math.sin(a) * far + hop.x], (w.v * 1.1 + heavy[i].v * 0.9) * (i % 2 ? 1 : -1), 1, 0.5 * bare)
    })
    if (!grip || !at) return
    const c = grip
    const age = now - c.t0
    const grown = c.phase === 'reach' ? 1 - (1 - clamp(age / STRINGS_MS)) ** 2 : c.phase === 'pull' ? 1 : 1 - clamp(age / 170)
    const d = Math.hypot(...at) || 1
    const aim = Math.atan2(at[1], at[0])
    // how much of the way the liquid has come: it gathers them in as it goes
    const eaten = arm ? clamp((Math.hypot(tipX.x, tipY.x) - base) / Math.max(1, d - base)) : 0
    const tight = c.phase === 'reach' ? 1 - 0.45 * eaten : 0.55 - 0.3 * clamp(pull.x)
    const wrist: P = c.held ? [at[0] + 3, at[1] + 24] : at
    for (let i = 0; i < 8; i++) {
      const side = (i - 3.5) / 3.5
      const wild = Math.sin(now / 74 + i * 1.9 + c.seed)
      const root: P = [Math.cos(aim + side * 0.62) * (R - 7), Math.sin(aim + side * 0.62) * (R - 7) + hop.x]
      const tip: P = [wrist[0] + side * 13 * tight + wild * 1.5, wrist[1] + Math.cos(i * 2.3 + c.seed) * 10 * tight]
      const out = clamp(grown * (1.25 - Math.abs(side) * 0.3))
      if (out > 0.05) line(root, tip, (side * (12 + d * 0.19) + wild * 3) * tight, out, 0.32 + (i % 3) * 0.11)
    }
  }
  /** one moment of the liquid metal, stretched over a box */
  function flowing(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    if (!sheet.naturalWidth) {
      const m = c.createLinearGradient(x, y, x + w * 0.4, y + h)
      for (const [at, k] of [[0, '#fbfcfe'], [0.4, '#8d95a3'], [0.55, '#2c303a'], [0.7, '#d9dee6'], [1, '#757d8b']] as const) m.addColorStop(at, k)
      c.fillStyle = m
      return c.fillRect(x, y, w, h)
    }
    const at = ((flow / SHEET.loop) * SHEET.n) % SHEET.n
    const was = c.globalAlpha
    // two neighbours mixed: forty-eight pictures move like a film
    for (const [i, a] of [[Math.floor(at), 1], [(Math.floor(at) + 1) % SHEET.n, at % 1]]) {
      c.globalAlpha = was * a
      c.drawImage(sheet, (i % SHEET.cols) * SHEET.px + 1, Math.floor(i / SHEET.cols) * SHEET.px + 1, SHEET.px - 2, SHEET.px - 2, x, y, w, h)
    }
    c.globalAlpha = was
  }
  /** the same, side by side, each the mirror of the one before */
  function tiled(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, n: number) {
    for (let i = 0; i < n; i++) {
      c.save()
      c.translate(x + (i + (i % 2)) * w, 0)
      if (i % 2) c.scale(-1, 1)
      flowing(c, 0, y, w + 0.5, h)
      c.restore()
    }
  }
  /** every piece of the body, for this moment */
  function body(): Piece[] {
    const out: Piece[] = []
    const limb = (p: P[], r: number[]) => { for (let i = 1; i < p.length; i++) out.push({ ax: p[i - 1][0], ay: p[i - 1][1], ar: r[i - 1], bx: p[i][0], by: p[i][1], br: r[i] }) }
    const dot = (x: number, y: number, r: number) => { if (r > 0.6) out.push({ ax: x, ay: y, ar: r, bx: x, by: y, br: r }) }
    const ring = base + 1
    const lag = Math.hypot(lagX.x, lagY.x)

    // the coat on the rim; what went into the arm or round a word is missing here
    const given = Math.max(arm ? 0.3 : 0, 0.45 * Math.max(0, ...heavy.map((h, i) => clamp(h.x) * clamp(words[i].x))))
    const skin: P[] = [], fat: number[] = []
    COAT.forEach(([off, r], i) => {
      const a = rad(coat[i].x + off)
      const swell = 1 + 0.09 * Math.sin(now / 240 + i * 1.7)
      skin.push([Math.cos(a) * ring, Math.sin(a) * ring + hop.x])
      fat.push((r * swell * (1 - given * (1 - Math.abs(off) / 110)) * base) / R0)
    })
    limb(skin, fat)
    if (lag < 2 && !arm) dot(skin[4][0] * 1.17, skin[4][1] * 1.17, fat[4] * 0.42) // a drop that hangs off it

    // carried, it trails behind, thinner the further it is drawn
    if (lag > 2) {
      const [ux, uy] = [lagX.x / lag, lagY.x / lag]
      const far = base + lag * 2.4
      const r = stretched(13, base, far)
      limb([[ux * (base - 8), uy * (base - 8)], [ux * (base + far) * 0.5, uy * (base + far) * 0.5 + lag * 0.12], [ux * far, uy * far]], [13, r * 0.8, r * 0.62])
    }

    // the arm
    if (arm) {
      const len = Math.hypot(tipX.x, tipY.x) - base + 8
      const r = stretched(14, 46, len)
      const pts: P[] = [], rs: number[] = []
      const thin = clamp((len - 46) / 130) * 0.42
      for (let i = 0; i <= 7; i++) {
        const u = i / 7
        pts.push(along(u))
        rs.push(Math.max(1.5, r * (1 + 0.15 * (1 - u) ** 3 - thin * Math.sin(Math.PI * u)) + Math.sin(now / 130 - i * 1.1) * 0.5))
      }
      if (len > 4) limb(pts, rs)
      // holding: it closes round the wrist from both sides
      if (grip?.held && grip.phase === 'pull') {
        const a = Math.atan2(tipY.x, tipX.x), t = clamp(pull.x * 2.2 + 0.25)
        for (const side of [-1, 1]) {
          const p = (d: number, o: number): P => [tipX.x + Math.cos(a + side * o) * d, tipY.x + Math.sin(a + side * o) * d]
          limb([p(0, 0), p(12, 1.15), p(6 + 10 * t, 0.55 - 0.25 * t)], [r * 0.7, 4.6, 2.2])
        }
      }
    }
    if (torn) {
      const k = clamp((now - torn.t0) / TEAR_MS)
      const left = 1 - k
      if (left > 0.3) limb([torn.from, torn.to], [6 * left, 9 * left])
      // only here are there strands: three, each letting go at its own moment
      const [bx, by] = [tipX.x, tipY.x]
      for (const i of [-1, 0, 1]) {
        const s = 1 - k / (0.6 + 0.2 * Math.abs(i))
        if (s <= 0) continue
        const [x1, y1] = torn.from
        const l = Math.hypot(x1 - bx, y1 - by) || 1
        const [nx, ny] = [(-(y1 - by) / l) * i * 4.5, ((x1 - bx) / l) * i * 4.5]
        limb([[bx + nx, by + ny], [(bx + x1) / 2 + nx * 1.8, (by + y1) / 2 + ny * 1.8 + 5 * k], [x1 + nx, y1 + ny]], [1.7 * s, 0.5, 1.7 * s])
      }
    }

    words.forEach((w, i) => {
      if (w.x < 0.04) return
      const a = rad(angles[i])
      const on = (x: number, y = 0): P => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y + hop.x]
      const k = clamp(heavy[i].x) * clamp(w.x)
      // each word is carried out on a lump of it, which lets go when the word is in its place
      const going = (1 - clamp(heavy[i].x * 2)) * (opened ? clamp((0.97 - w.x) / 0.3) : clamp(w.x * 1.6))
      if (going > 0.04) {
        const far = base + (GAP - 16 - base) * w.x
        limb([on(base - 6), on((base + far) / 2), on(far)], [8 * going, 3.4 * going, 6.5 * going])
      }
      if (k < 0.03) return
      // round the chosen word: a neck, then the whole body, round at the end wherever it has got to
      const H = tall * 0.62 + 4, end = base + (GAP + lens[i] + TAIL - H * 0.6 - base) * k
      const pts: P[] = [], rs: number[] = []
      const N = 9
      for (let j = 0; j <= N; j++) {
        const x = base - 1 + ((end - base + 1) * j) / N
        const open = clamp((x - GAP + 34) / 44)
        const swell = Math.sin(x / 19 - now / 210 + i) * 1.3
        pts.push(on(x, Math.sin(x / 31 + now / 330) * 1.1))
        rs.push(7.5 + 6 * Math.exp(-((x - base + 1) / 12)) + (H - 10.5) * open * open * (3 - 2 * open) + swell * clamp((x - base) / 30))
      }
      limb(pts, rs)
    })
    return out
  }
  function paint() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, AREA * 2, AREA * 2)
    g.translate(AREA, AREA)
    g.lineJoin = 'round'
    const qx = 0, qy = hop.x
    const R = base + out.x * 1.5

    let at: P | null = null
    let aim = 0
    if (grip) {
      at = handAt()
      aim = Math.atan2(at[1] - qy, at[0] - qx)
      bulge.to = grip.phase === 'free' ? 0 : 1
    }

    // the drop, swelling towards what it holds
    const skin = new Path2D()
    for (let i = 0; i <= 72; i++) {
      const th = (i / 72) * Math.PI * 2
      let da = Math.abs(th - ((aim + Math.PI * 2) % (Math.PI * 2)))
      if (da > Math.PI) da = Math.PI * 2 - da
      // carried, it trails behind like something thick
      const lag = Math.hypot(lagX.x, lagY.x)
      const along = lag > 0.3 ? (Math.cos(th) * lagX.x + Math.sin(th) * lagY.x) / lag : 0
      const r = R + bulge.x * 3 * Math.exp(-((da / 0.5) ** 2)) + bulge.x * 0.5 * Math.sin(th * 5 + now / 90) + Math.abs(out.v) * 0.28 * Math.sin(th * 2)
        + lag * (0.3 * Math.max(0, along) ** 3 - 0.05 * (1 - along * along))
      const [x, y] = [qx + Math.cos(th) * r, qy + Math.sin(th) * r]
      if (i) skin.lineTo(x, y)
      else skin.moveTo(x, y)
    }
    skin.closePath()
    g.shadowColor = 'rgba(0, 0, 0, .55)'
    g.shadowBlur = 12 * dpr
    g.shadowOffsetY = 4 * dpr
    g.fillStyle = '#0b0c10'
    g.fill(skin)
    g.shadowColor = 'transparent'
    g.save()
    g.clip(skin)
    flowing(g, qx - R * 1.5, qy - R * 1.5, R * 3, R * 3)
    g.restore()
    // the metal ends in a hard dark line on both sides, so the rim reads on white styles too
    g.strokeStyle = 'rgba(8, 9, 13, .8)'
    g.lineWidth = 1
    g.stroke(skin)
    const face = R - Math.max(3.4, R * 0.15)
    const black = g.createLinearGradient(0, qy - face, 0, qy + face)
    black.addColorStop(0, '#1d1d20')
    black.addColorStop(1, '#030304')
    g.fillStyle = black
    g.beginPath()
    g.arc(qx - lagX.x * 0.12, qy - lagY.x * 0.12, face, 0, Math.PI * 2)
    g.fill()

    // the Q: the same metal, red, cut to its ring and its tail
    const big = R / 31
    cg.setTransform(dpr, 0, 0, dpr, 0, 0)
    cg.globalCompositeOperation = 'source-over'
    cg.clearRect(0, 0, 64, 64)
    tiled(cg, 4, 2, 28, 60, 2)
    cg.globalCompositeOperation = 'multiply'
    cg.fillStyle = '#ff4a4e'
    cg.fillRect(0, 0, 64, 64)
    cg.globalCompositeOperation = 'lighten' // never darker than this, or it would sink into the face
    cg.fillStyle = '#a80b16'
    cg.fillRect(0, 0, 64, 64)
    cg.globalCompositeOperation = 'destination-in'
    cg.translate(32, 32)
    cg.scale(big, big)
    cg.rotate(rad(turn.x))
    cg.lineCap = 'round'
    cg.lineWidth = 6.4
    const long = 3 * out.x // the needle comes out a little when it has something to point at
    cg.beginPath()
    cg.arc(0, 0, 12.6, 0, Math.PI * 2)
    cg.moveTo(6.6, 6.6)
    cg.lineTo(14.6 + long, 14.6 + long)
    cg.stroke()
    g.drawImage(cut, qx - 32 - lagX.x * 0.12, qy - 32 - lagY.x * 0.12, 64, 64)

    strings(at, R)
    venom.draw(g, body(), flow, dpr)

    // the hand
    if (grip?.held && at) {
      hand ??= { body: new Path2D(HAND), lines: new Path2D(KNUCKLES) }
      g.save()
      g.translate(at[0], at[1])
      g.rotate(0.1 * Math.sin(now / 60) * clamp(pull.x))
      g.shadowColor = 'rgba(0, 0, 0, .45)'
      g.shadowBlur = 7 * dpr
      g.shadowOffsetY = 3 * dpr
      g.fillStyle = metal(-8, 2, 13, 28)
      g.fill(hand.body)
      g.shadowColor = 'transparent'
      g.strokeStyle = '#0b0c11'
      g.lineWidth = 1.7
      g.stroke(hand.body)
      g.lineWidth = 1.1
      g.stroke(hand.lines)
      g.restore()
    }
  }

  const face = () => { turn.to = opened ? turnTo(angles[aimed]) - 360 : 0 } // a whole turn on its way out, and back on its way in
  resize()
  return {
    lay(a, l, t, small) {
      angles = a
      lens = l
      tall = t
      base = small ? R_SMALL : R0
      if (opened) face()
      if (!raf) paint()
    },
    carry(v) {
      carried = !!v
      // it leans back against the way it is going, and no further than its own size
      const k = v ? Math.min(0.022, 26 / (Math.hypot(...v) || 1)) : 0
      lagX.to = v ? -v[0] * k : 0
      lagY.to = v ? -v[1] * k : 0
      if (v) armed = false
      if (calm) paint()
      else wake()
    },
    open(on, jump) {
      if (jump) hop.v = -300
      if (on !== opened) {
        opened = on
        openedAt = touched = performance.now()
        out.to = on ? 1 : 0
        if (!on) armed = false
        face()
        heavy.forEach((h, i) => { h.to = on && i === aimed ? 1 : 0 })
      }
      if (calm) { out.rest(); turn.rest(opened ? turnTo(angles[aimed]) : 0); words.forEach((w, i) => { w.rest(on ? 1 : 0); grow(i, w.x) }); heavy.forEach((h) => h.rest()); paint() } else wake()
    },
    aim(i) {
      if (i === aimed || i < 0) return
      aimed = i
      touched = performance.now()
      face()
      heavy.forEach((h, k) => { h.to = opened && k === i ? 1 : 0 })
      if (calm) { turn.rest(opened ? turnTo(angles[i]) : 0); heavy.forEach((h) => h.rest()); paint() } else wake()
    },
    pointer(at) {
      const near = at && Math.hypot(...at) < GRAB + (grip ? 46 : 0)
      ptr = near || grip?.phase === 'free' ? at : null
      if (at && opened && !calm) { touched = performance.now(); wake() }
      if (!near) armed = true
      if (near && armed && !grip && !opened && !calm && !carried) {
        grip = { phase: 'reach', t0: performance.now(), held: false, seed: Math.random() * 6, from: at }
        pull.rest(0)
        wake()
      }
    },
    grabbed: () => !!grip?.held && grip.phase === 'pull',
    still(on) { calm = on; if (on) { cancelAnimationFrame(raf); raf = 0; drop(); settle(); paint() } },
    resize,
    stop() { cancelAnimationFrame(raf); raf = 0; sheet.onload = null; drop() },
  }
}
