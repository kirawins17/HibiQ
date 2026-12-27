/**
 * The Code style's "Zoom" camera: a film camera pointed at the editor window, not a zoom that pumps.
 *
 * It works in held shots, one per lyric line or so. Each shot has its own 3D angle and a close
 * framing (often 2.5x or more), with the caret pinned off centre and the rest of the window cropped
 * by the screen edges. Within a shot the zoom and the angles hold still; only a slow sideways track
 * follows the caret. Shots change on line boundaries with a whip pan (a short move with a one-axis
 * motion blur) or a hard cut, now and then pulling back to a wide, angled view of the whole window.
 *
 * The plan is a pure function of a seed and the lines, so it is unpredictable but the same every
 * time for one song, and never repeats a shot kind back to back.
 *
 * Geometry: one 4x4 matrix (scale, rotations and the perspective divide about the caret's screen
 * anchor) maps a point of the window to the screen. The CSS `matrix3d` and the tests use that same
 * matrix, so "the caret stays on screen" is checked against what is drawn.
 */

export type ShotKind = 'close' | 'dutch' | 'road' | 'side' | 'high' | 'wide'
export const KINDS: ShotKind[] = ['close', 'dutch', 'road', 'side', 'high', 'wide']

/** One shot in the plan: its kind and its seeded framing, in fractions and degrees */
export interface Shot {
  id: number // shots are numbered in order; a new id is a shot change
  kind: ShotKind
  enter: 'whip' | 'cut'
  ax: number; ay: number // where the caret sits, as a fraction of the safe area
  z: number; rx: number; ry: number; rz: number
  d: number // perspective distance (px) before the safety floor
  dof: number // depth-of-field blur (px) away from the typing line
}

/** The framing on screen, in pixels and degrees */
export interface Pose { ax: number; ay: number; z: number; rx: number; ry: number; rz: number; d: number }

/** The stage the camera films: its size, the safe insets (title bar, player bar) and the window's box */
export interface View {
  w: number; h: number
  top: number; bottom: number
  charW: number // width of one character of code, unscaled
  box: { x: number; y: number; w: number; h: number } // the editor window, unscaled, in stage px
}

type Pt = { x: number; y: number }

// ---------- seeded picks ----------

/** FNV-1a: a stable seed from a song's id or title */
export function seedOf(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/** mulberry32: small, fast, good enough for camera picks */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const WEIGHT: Record<ShotKind, number> = { close: 3, dutch: 2, road: 2, side: 2, high: 1.5, wide: 0.6 }

/** Seeded framing for each kind: [min, max] ranges, signs picked at random where a side is free */
function frame(kind: ShotKind, r: () => number): Omit<Shot, 'id' | 'kind' | 'enter'> {
  const u = (a: number, b: number) => a + (b - a) * r()
  const sgn = () => (r() < 0.5 ? -1 : 1)
  switch (kind) {
    case 'close': // tight on the caret, a little off axis
      return { ax: u(0.56, 0.68), ay: u(0.42, 0.58), z: u(3.2, 4.2), rx: u(-8, 8), ry: u(-14, 14), rz: u(-4, 4), d: u(1100, 1500), dof: 3 }
    case 'dutch': // a strong roll
      return { ax: u(0.52, 0.64), ay: u(0.44, 0.6), z: u(2.9, 3.6), rx: u(-5, 5), ry: sgn() * u(6, 12), rz: sgn() * u(7, 12), d: u(1100, 1400), dof: 3 }
    case 'road': // low, looking up the column of lines like a road into the distance
      return { ax: u(0.42, 0.56), ay: u(0.66, 0.76), z: u(2.8, 3.4), rx: u(44, 56), ry: u(-10, 10), rz: u(-3, 3), d: u(800, 1000), dof: 4 }
    case 'side': // along the line being typed
      return { ax: u(0.6, 0.7), ay: u(0.44, 0.58), z: u(2.8, 3.4), rx: u(-6, 6), ry: u(28, 38), rz: u(-3, 3), d: u(1000, 1300), dof: 4 }
    case 'high': // from above, the lines before it leaning toward the lens
      return { ax: u(0.5, 0.64), ay: u(0.36, 0.48), z: u(2.8, 3.4), rx: -u(24, 34), ry: u(-8, 8), rz: u(-4, 4), d: u(1000, 1300), dof: 3 }
    case 'wide': // pulled back: the whole file at an angle
      return { ax: u(0.42, 0.56), ay: u(0.5, 0.62), z: u(1.3, 1.6), rx: u(10, 18), ry: sgn() * u(16, 26), rz: u(-3, 3), d: u(1400, 1800), dof: 1.5 }
  }
}

function pickKind(r: () => number, not: ShotKind[], preferWide: boolean): ShotKind {
  if (preferWide && !not.includes('wide') && r() < 0.45) return 'wide'
  const pool = KINDS.filter((k) => !not.includes(k))
  const total = pool.reduce((a, k) => a + WEIGHT[k], 0)
  let x = r() * total
  for (const k of pool) { x -= WEIGHT[k]; if (x < 0) return k }
  return pool[pool.length - 1]
}

/**
 * What the plan needs to know about a line, in ms from the line start: a section start, its word
 * starts, when its last word ends (`dur`) and how long it stays on screen before the next line
 * (`span`, the gap included)
 */
export interface PlanLine { section: boolean; words: number[]; dur: number; span?: number }
/** The shots of one line, each from `at` ms after the line starts */
export type LineShots = { at: number; shot: Shot }[]

export const MIN_GAP = 1300 // ms between shot changes inside a line, at the least
const MAX_GAP = 2300
const TAIL = 700 // no change this close to the next line: it brings its own

/**
 * The shots for every line of a song. Each line opens on a new shot, and long lines change angle
 * again every 1.3 to 2.3 seconds, on a word start while it is sung (the reference cuts that often).
 * Once the last word is typed the shot holds until the next line: an angle change with nothing being
 * typed reads as an effect, and the reference has none. The kind is never the same twice in a row; a section start leans toward the wide pull-back, which only
 * ever comes at a line start. Pure: the same seed and lines give the same plan.
 */
export function planShots(seed: number, lines: PlanLine[]): LineShots[] {
  const r = rng(seed)
  let cur = null as Shot | null
  const next = (section: boolean, midLine: boolean): Shot => {
    const prev = cur
    // never the same kind twice; the wide pull-back only at a line start
    const not: ShotKind[] = prev ? [prev.kind] : []
    if (midLine) not.push('wide')
    const kind = pickKind(r, not, section && !midLine)
    // a pull back reads best as a cut; other changes whip two times in three
    const enter: Shot['enter'] = !prev ? 'cut' : kind === 'wide' || prev.kind === 'wide' ? (r() < 0.7 ? 'cut' : 'whip') : r() < 0.66 ? 'whip' : 'cut'
    cur = { id: (prev?.id ?? -1) + 1, kind, enter, ...frame(kind, r) }
    return cur
  }
  return lines.map((l, i) => {
    const out: LineShots = [{ at: 0, shot: next(i > 0 && l.section, false) }]
    let last = 0
    const span = Math.max(l.dur, l.span ?? l.dur)
    for (;;) {
      const want = last + MIN_GAP + (MAX_GAP - MIN_GAP) * r()
      const at = l.words.find((w) => w >= want)
      if (at === undefined || at > span - TAIL) break
      out.push({ at, shot: next(false, true) })
      last = at
    }
    return out
  })
}

/** The shot `ms` after the line started */
export function shotAt(line: LineShots, ms: number): Shot {
  let s = line[0].shot
  for (const x of line) if (x.at <= ms) s = x.shot
  return s
}

// ---------- geometry ----------

type M4 = number[] // column-major, like CSS matrix3d
const mul = (a: M4, b: M4): M4 => {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return o
}
const T = (x: number, y: number, z = 0): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]
const S = (s: number): M4 => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]
const rad = (deg: number) => (deg * Math.PI) / 180
// the CSS rotate functions (y down, z toward the viewer)
const RX = (deg: number): M4 => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1] }
const RY = (deg: number): M4 => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1] }
const RZ = (deg: number): M4 => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }
const P = (d: number): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1 / d, 0, 0, 0, 1]

/**
 * Stage px to screen px: the point `focus` (the caret, or the spring following it) lands on the
 * anchor; everything else is scaled and turned about it, then seen in perspective from in front of
 * the anchor.
 */
function cameraMatrix(pose: Pose, focus: Pt): M4 {
  const persp = mul(T(pose.ax, pose.ay), mul(P(pose.d), T(-pose.ax, -pose.ay)))
  const body = mul(T(pose.ax, pose.ay), mul(RX(pose.rx), mul(RY(pose.ry), mul(RZ(pose.rz), mul(S(pose.z), T(-focus.x, -focus.y))))))
  return mul(persp, body)
}

export function apply(m: M4, p: Pt): Pt & { w: number } {
  const x = m[0] * p.x + m[4] * p.y + m[12]
  const y = m[1] * p.x + m[5] * p.y + m[13]
  const w = m[3] * p.x + m[7] * p.y + m[15]
  return { x: x / w, y: y / w, w }
}

/** Where a stage point lands on screen */
export const project = (pose: Pose, focus: Pt, p: Pt) => apply(cameraMatrix(pose, focus), p)

/**
 * The CSS for the editor window: a `matrix3d` in the window's own coordinates (transform-origin 0 0),
 * built from the same matrix as `project`.
 */
export function cameraCss(pose: Pose, focus: Pt, box: { x: number; y: number }): string {
  const m = mul(T(-box.x, -box.y), mul(cameraMatrix(pose, focus), T(box.x, box.y)))
  return `matrix3d(${m.map((v) => (Math.abs(v) < 1e-9 ? 0 : +v.toPrecision(7))).join(',')})`
}

/** Room kept around the caret: this many characters of the word being typed to its left, and two to its right */
const WORD_CHARS = 8
const MARGIN = 16

/**
 * The shot's framing on this stage, in px. Fitted so the caret and the word being typed are on
 * screen and readable, with the perspective kept far enough back that no part of the window comes
 * past the lens. Depends on the stage and the caret at the shot's start only, so it holds for the
 * whole shot.
 */
export function poseFor(shot: Shot, view: View, caret: Pt): Pose {
  const safeH = Math.max(1, view.h - view.top - view.bottom)
  const pose: Pose = {
    ax: view.w * shot.ax,
    ay: view.top + safeH * shot.ay,
    z: shot.z, rx: shot.rx, ry: shot.ry, rz: shot.rz, d: shot.d,
  }
  // the anchor itself stays inside the safe area, whatever the stage
  pose.ax = clamp(pose.ax, MARGIN * 3, view.w - MARGIN * 3)
  pose.ay = clamp(pose.ay, view.top + MARGIN * 2, view.h - view.bottom - MARGIN * 2)
  // the lens stays in front of the nearest corner of the window (a corner past it would flip)
  const near = () => {
    let zmax = 0
    for (const c of corners(view.box)) {
      const v = cameraMatrix({ ...pose, d: 1e9 }, caret)
      // depth of the corner after the turn (with no perspective yet)
      const zc = v[2] * c.x + v[6] * c.y + v[14]
      zmax = Math.max(zmax, zc)
    }
    return zmax
  }
  // lean back the zoom until the word being typed (to the left) and two characters to the right fit
  for (let i = 0; i < 40; i++) {
    pose.d = Math.max(shot.d, near() * 1.6 + 200)
    if (fits(pose, view, caret)) break
    pose.z = Math.max(0.6, pose.z * 0.94)
  }
  // still too tight (a very narrow or short stage): ease the angles toward flat until it fits, so
  // there is always a framing that shows the caret and its word
  for (let i = 0; i < 12 && !fits(pose, view, caret); i++) {
    pose.rx *= 0.7; pose.ry *= 0.7; pose.rz *= 0.7
    pose.z = Math.max(0.6, pose.z * 0.94)
    pose.d = Math.max(shot.d, near() * 1.6 + 200)
  }
  return pose
}

/** How far the lens must stay back so no corner of the window comes past it, with `focus` on the anchor */
function lensFloor(pose: Pose, view: View, focus: Pt) {
  const v = cameraMatrix({ ...pose, d: 1e9 }, focus)
  let zmax = 0
  for (const c of corners(view.box)) zmax = Math.max(zmax, v[2] * c.x + v[6] * c.y + v[14])
  return zmax * 1.6 + 200
}

/**
 * The box readable text has to stay in: the stage minus the title bar and nav band (`top`), minus the
 * player bar (`bottom`), minus a margin. The runtime clamp and the tests both use it.
 */
export function safeBox(view: View, margin = MARGIN) {
  return { l: margin, r: view.w - margin, t: view.top + margin * 0.5, b: view.h - view.bottom - margin * 0.5 }
}

/**
 * The anchor shift that puts the caret and the word being typed inside the safe box. Moving the
 * anchor moves every projected point by exactly that much (the perspective is taken about the anchor),
 * so zoom and angles are untouched. When the word is wider than the box, the caret wins.
 */
function boxShift(pose: Pose, view: View, caret: Pt, focus: Pt, inset = 0): Pt {
  const box = safeBox(view, MARGIN + inset)
  const pts = mustSee(view, caret).map((p) => project(pose, focus, p))
  const c = pts[0]
  const span = (lo: number, hi: number, a: number, b: number, keep: number) => {
    if (b - a > hi - lo) return keep < lo ? lo - keep : keep > hi ? hi - keep : 0
    return a < lo ? lo - a : b > hi ? hi - b : 0
  }
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y)
  return {
    x: span(box.l, box.r, Math.min(...xs), Math.max(...xs), c.x),
    y: span(box.t, box.b, Math.min(...ys), Math.max(...ys), c.y),
  }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const corners = (b: View['box']) => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x, y: b.y + b.h }, { x: b.x + b.w, y: b.y + b.h }]

/** The points the viewer has to be able to read: the caret, the word before it, a little after it */
export function mustSee(view: View, caret: Pt): Pt[] {
  return [caret, { x: caret.x - WORD_CHARS * view.charW, y: caret.y }, { x: caret.x + 2 * view.charW, y: caret.y }]
}

export function onScreen(p: Pt & { w?: number }, view: View, margin = MARGIN) {
  const b = safeBox(view, margin)
  return (p.w === undefined || p.w > 0) && p.x >= b.l - 1e-6 && p.x <= b.r + 1e-6 && p.y >= b.t - 1e-6 && p.y <= b.b + 1e-6
}

export function fits(pose: Pose, view: View, caret: Pt) {
  return mustSee(view, caret).every((p) => onScreen(project(pose, caret, p), view))
}

// ---------- the running camera ----------

export const WHIP_MS = 240
const SOFT = 28 // px inside the safe box where the anchor starts easing to keep the word in

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
const mix = (a: Pose, b: Pose, k: number): Pose => ({
  ax: a.ax + (b.ax - a.ax) * k, ay: a.ay + (b.ay - a.ay) * k, z: a.z + (b.z - a.z) * k,
  rx: a.rx + (b.rx - a.rx) * k, ry: a.ry + (b.ry - a.ry) * k, rz: a.rz + (b.rz - a.rz) * k, d: a.d + (b.d - a.d) * k,
})

export interface Frame {
  pose: Pose
  focus: Pt
  blur: { x: number; y: number } // motion blur during a whip, in px, along one axis
  shot: Shot
  settled: boolean // false while whipping
}

/**
 * The camera between frames. `update` takes the planned shot for the line being sung and the
 * caret's stage position, and returns what to draw. A new shot id starts a whip or a cut; within a
 * shot the pose is fixed, and the focus point follows the caret
 * on a critically damped spring so the track is smooth, never jumpy.
 */
export class Camera {
  private shot: Shot | null = null
  private pose: Pose | null = null
  private from: Pose | null = null
  private t0 = 0
  private at = 0
  private viewKey = ''
  focus: Pt = { x: 0, y: 0 }
  private fromFocus: Pt | null = null
  private v: Pt = { x: 0, y: 0 }
  // the eased anchor shift that keeps the caret's word in the safe box, and how far the lens has
  // had to step back this shot (both reset on a new shot)
  private nudge: Pt = { x: 0, y: 0 }
  private lens = 0
  private last: Pose | null = null

  update(now: number, shot: Shot, view: View, caret: Pt): Frame {
    const key = `${view.w}x${view.h}:${view.top}:${view.bottom}`
    const dt = Math.min(0.05, Math.max(0, (now - this.at) / 1000))
    this.at = now
    if (!this.shot || !this.pose) {
      // first frame: start on the shot, at rest
      this.shot = shot; this.pose = poseFor(shot, view, caret); this.from = null; this.t0 = now; this.viewKey = key
      this.focus = { ...caret }; this.v = { x: 0, y: 0 }
    } else if (shot.id !== this.shot.id) {
      // whip from what was on screen last frame, the box shift included
      const prev = this.last ?? this.current(now)
      this.nudge = { x: 0, y: 0 }; this.lens = 0
      this.shot = shot; this.pose = poseFor(shot, view, caret); this.t0 = now; this.viewKey = key
      this.from = shot.enter === 'whip' ? prev : null
      // a cut lands on the caret at once; a whip pans to it along with the angle change
      this.fromFocus = shot.enter === 'whip' ? { ...this.focus } : null
      this.v = { x: 0, y: 0 }
      if (shot.enter === 'cut') this.focus = { ...caret }
    } else if (key !== this.viewKey) {
      // the window was resized: re-fit the same shot, no transition
      this.pose = poseFor(shot, view, caret); this.from = null; this.viewKey = key
      this.nudge = { x: 0, y: 0 }; this.lens = 0
    }
    // the focus follows the caret: eased with the whip while one runs, then a critically damped
    // spring (no overshoot) so the sideways track is smooth
    const whipK = this.from ? Math.min(1, (now - this.t0) / WHIP_MS) : 1
    const ff = this.fromFocus
    if (ff && whipK < 1) {
      const e = ease(whipK)
      this.focus = { x: ff.x + (caret.x - ff.x) * e, y: ff.y + (caret.y - ff.y) * e }
    } else this.fromFocus = null
    const K = 26
    const n = this.fromFocus ? 0 : Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / Math.max(1, n)
    for (let i = 0; i < n; i++) {
      this.v.x += (K * (caret.x - this.focus.x) - 2 * Math.sqrt(K) * this.v.x) * h
      this.v.y += (K * (caret.y - this.focus.y) - 2 * Math.sqrt(K) * this.v.y) * h
      this.focus.x += this.v.x * h
      this.focus.y += this.v.y * h
    }
    const pose = this.keepInBox(this.current(now), view, caret, dt)
    this.last = pose
    let blur = { x: 0, y: 0 }
    const k = this.from ? (now - this.t0) / WHIP_MS : 1
    if (this.from && k < 1) {
      // a one-axis blur along the way the picture is travelling, strongest mid-whip
      const a = project(this.from, this.focus, { x: view.box.x + view.box.w / 2, y: view.box.y + view.box.h / 2 })
      const b = project(this.pose, this.focus, { x: view.box.x + view.box.w / 2, y: view.box.y + view.box.h / 2 })
      const amt = Math.sin(Math.PI * k) * Math.min(26, 6 + Math.hypot(b.x - a.x, b.y - a.y) * 0.03)
      blur = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? { x: amt, y: 0 } : { x: 0, y: amt }
    } else this.from = null
    return { pose, focus: { ...this.focus }, blur, shot: this.shot, settled: !this.from }
  }

  /**
   * Every frame, not only at the cut: the caret and the word being typed stay inside the safe box.
   * The anchor eases toward a framing a little inside the box (so reaching an edge reads as the
   * operator panning, not a bump), then is clamped hard to the box itself. If the focus has moved so
   * far along a long line that a corner of the window would come past the lens, the lens steps back.
   */
  private keepInBox(pose: Pose, view: View, caret: Pt, dt: number): Pose {
    const p = { ...pose }
    const floor = lensFloor(p, view, this.focus)
    if (floor > p.d) this.lens = Math.max(this.lens, floor)
    if (this.lens > p.d) p.d = this.lens
    const want = boxShift({ ...p, ax: p.ax + this.nudge.x, ay: p.ay + this.nudge.y }, view, caret, this.focus, SOFT)
    const k = 1 - Math.exp(-dt * 9)
    this.nudge = { x: this.nudge.x + want.x * k, y: this.nudge.y + want.y * k }
    // let the nudge relax back once the caret no longer needs it
    const free = boxShift({ ...p }, view, caret, this.focus, SOFT)
    if (free.x === 0) this.nudge.x *= 1 - k * 0.5
    if (free.y === 0) this.nudge.y *= 1 - k * 0.5
    p.ax += this.nudge.x; p.ay += this.nudge.y
    const hard = boxShift(p, view, caret, this.focus)
    p.ax += hard.x; p.ay += hard.y
    // a caret far from the focus (a jump on re-layout) can stretch the word wider than the box; then
    // the focus lands on the caret at once, where the shot's own fit holds
    if (!mustSee(view, caret).every((q) => onScreen(project(p, this.focus, q), view)) && !this.fromFocus) {
      this.focus = { ...caret }; this.v = { x: 0, y: 0 }
      const again = boxShift(p, view, caret, this.focus)
      p.ax += again.x; p.ay += again.y
    }
    return p
  }

  /** the pose now: the whip in progress, or the shot's own pose, held */
  private current(now: number): Pose {
    const base = this.pose!
    if (!this.from) return base
    const k = Math.min(1, (now - this.t0) / WHIP_MS)
    return mix(this.from, base, ease(k))
  }
}
