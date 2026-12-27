/**
 * The car's engine for Drive & Listen. Real recordings of real pulls (public/drive/*-revs.webm, see
 * docs/credits.md) with the engine note measured every 20 ms (engineRevs.json). A small drivetrain
 * (speed, gears, throttle) decides the revs; the sound is built from short overlapping pieces of the
 * recording that were made at those revs. While the recording follows the car it plays straight on,
 * otherwise it jumps to another take at the same revs, lined up with the wave, so nothing loops. Each time
 * a car is picked its first piece comes from a random place in the recording, faded in.
 *
 * The drive videos are YouTube embeds, whose frames a page may not read, so the speed can't come from
 * the picture. The car drives while the video plays and idles while it is paused or buffering.
 */
import REVS from './engineRevs.json'

export interface Car {
  id: 'bmw' | 'svj' | '2jz' | 'lfa' | 's2k' | 'r34'
  name: string
  detail: string
  /** parked and top revs, as the recording's measured note in Hz */
  idle: number
  red: number
  /** note per km/h in each gear */
  gears: number[]
  /** seconds the throttle is shut for a shift */
  shift: number
  /** km/h per second flat out */
  pull: number
  /** how fast the revs move in neutral, per second */
  spin: number
  tone: [number, number] // low-pass, shut and wide open
  low: number // dB below 140 Hz
  high: number // dB above 2.2 kHz
  gain: number
  turbo?: boolean
  crackle?: boolean
}
const gearing = (red: number, tops: number[]) => tops.map((k) => red / k)
export const CARS: Car[] = [
  { id: 'bmw', name: 'BMW 330i', detail: 'Straight six, from the cabin', idle: 52, red: 195, gears: gearing(195, [55, 90, 130, 175]), shift: 0.34, pull: 9, spin: 2.2, tone: [900, 4200], low: 5, high: -5, gain: 1.05 },
  { id: 'svj', name: 'Aventador SVJ', detail: 'V12, crackles off the throttle', idle: 158, red: 330, gears: gearing(330, [38, 56, 80, 125]), shift: 0.1, pull: 17, spin: 5, tone: [2600, 12000], low: -5, high: 5, gain: 1.5, crackle: true },
  { id: '2jz', name: '2JZ', detail: 'Straight six, turbo added by HibiQ', idle: 76, red: 266, gears: gearing(266, [60, 100, 145, 190]), shift: 0.26, pull: 12, spin: 3, tone: [1300, 6500], low: 2, high: 0, gain: 1.2, turbo: true },
  { id: 'lfa', name: 'Lexus LFA', detail: 'V10, recorded trackside', idle: 138, red: 540, gears: gearing(540, [70, 105, 145, 190]), shift: 0.15, pull: 15, spin: 6, tone: [2400, 11000], low: -3, high: 3, gain: 1.7 },
  { id: 's2k', name: 'Honda S2000', detail: 'F20C four, from the engine bay', idle: 72, red: 256, gears: gearing(256, [50, 80, 115, 155]), shift: 0.3, pull: 10, spin: 4, tone: [1600, 9000], low: 0, high: 2, gain: 1.35 },
  { id: 'r34', name: 'Skyline GT-R R34', detail: 'RB26 twin turbo, Nürburgring', idle: 47, red: 143, gears: gearing(143, [55, 90, 130, 175]), shift: 0.22, pull: 13, spin: 3.5, tone: [1500, 8000], low: 2, high: 0, gain: 1.36 },
]
const carById = (id: string) => CARS.find((c) => c.id === id) ?? CARS[0]
const MAX_GAIN = 0.6
const HOP = 0.02 // seconds per note entry
const GRAIN = 0.16
const STEP = GRAIN / 2

/** squared, so the slider feels even to the ear */
export const engineGain = (k: number, vol: number) => MAX_GAIN * vol * vol * (0.5 + 0.5 * k)

/* ---- the drivetrain ---- */
export interface Drive {
  speed: number; gear: number; note: number; throttle: number; boost: number
  shifting: number; want: number; until: number; clock: number; rev: number; lift: boolean
}
export const newDrive = (car: Car): Drive => ({ speed: 0, gear: 0, note: car.idle, throttle: 0, boost: 0, shifting: 0, want: 0, until: 0, clock: 0, rev: 0, lift: false })

/** one step of the car; `rev` > 0 is a blip in neutral (seconds left) */
export function stepDrive(d: Drive, car: Car, dt: number, rolling: boolean, rnd = Math.random) {
  d.clock += dt
  d.lift = false
  const was = d.throttle
  if (rolling && d.clock > d.until) {
    const r = rnd()
    // cruise, a good pull, or off the throttle
    d.want = r < 0.45 ? 30 + rnd() * 35 : r < 0.8 ? 85 + rnd() * 45 : 12 + rnd() * 15
    d.until = d.clock + (r < 0.45 ? 4 + rnd() * 5 : r < 0.8 ? 5 + rnd() * 3 : 2.5 + rnd() * 2)
  }
  if (!rolling) d.want = 0
  const gap = d.want - d.speed
  let th = d.want <= 0 ? 0 : Math.max(0, Math.min(1, 0.22 + gap / 22))
  if (d.shifting > 0) { d.shifting -= dt; th = 0 }
  d.throttle += (th - d.throttle) * Math.min(1, dt * (th > d.throttle ? 9 : 16))
  d.speed = Math.max(0, d.speed + (car.pull * d.throttle * (1 - d.speed / 260) - (d.throttle < 0.1 ? (rolling ? 5 : 13) : 2) ) * dt)
  let target: number
  if (d.rev > 0 && d.speed < 3) {
    d.rev -= dt
    const open = d.rev > 0.9 || (d.rev > 0.3 && d.rev < 0.62) // two blips
    d.throttle += ((open ? 1 : 0) - d.throttle) * Math.min(1, dt * 14)
    target = open ? car.red * 0.93 : car.idle
    d.note += (target - d.note) * Math.min(1, dt * car.spin * (open ? 1 : 0.8))
  } else {
    const road = d.speed * car.gears[d.gear]
    const up = car.red * (0.6 + 0.37 * d.throttle)
    if (d.shifting <= 0 && road > up && d.gear < car.gears.length - 1) { d.gear++; d.shifting = car.shift }
    else if (d.shifting <= 0 && d.gear > 0 && road < car.red * (car.low < 0 ? 0.52 : 0.34 + 0.16 * d.throttle)) { d.gear--; d.shifting = car.shift * 0.6 }
    // a slipping clutch keeps the revs up as it moves off
    const wander = Math.sin(d.clock * 1.7) * 0.006 + Math.sin(d.clock * 4.3) * 0.004
    target = Math.max(car.idle * (1 + wander) + d.throttle * car.red * 0.22 * Math.max(0, 1 - d.speed / 20), d.speed * car.gears[d.gear])
    d.note += (target - d.note) * Math.min(1, dt * (d.shifting > 0 ? 12 : 9))
  }
  d.note = Math.max(car.idle * 0.97, Math.min(car.red, d.note))
  const load = d.throttle * Math.max(0, (d.note - car.red * 0.3) / (car.red * 0.5))
  d.boost += (Math.min(1, load) - d.boost) * Math.min(1, dt * (load > d.boost ? 1.8 : 7))
  if (was > 0.5 && d.throttle <= 0.5) d.lift = true
  return d
}

/* ---- picking pieces of the recording ---- */
export interface Bank { f: number[]; ends: number[]; seg: Int32Array; loud: Float32Array; slope: Float32Array }
export function makeBank(id: Car['id']): Bank {
  const { f, ends } = REVS[id]
  const seg = new Int32Array(f.length), slope = new Float32Array(f.length)
  let s = 0
  for (let i = 0; i < f.length; i++) {
    if (i >= ends[s]) s++
    seg[i] = s
    const a = Math.max(s ? ends[s - 1] : 0, i - 4), b = Math.min(ends[s] - 1, i + 4)
    slope[i] = Math.log(f[b] / f[a]) / Math.max(1, b - a)
  }
  return { f, ends, seg, slope, loud: new Float32Array(0) }
}
const NEED = Math.ceil((GRAIN * 1.3) / HOP)
const FRESH = 1 / HOP // a new start keeps a second away from the last ones
// where each car's recent first pieces came from (seconds), so the next pick starts somewhere else
const lastStarts = new Map<string, number[]>()

/** where in the recording (seconds) to take the next piece from: straight on if it fits, else another take */
export function pickPiece(b: Bank, note: number, slope: number, prev: number, recent: number[], rnd = Math.random): number {
  const fits = (i: number, tol: number) => i >= 0 && i + NEED < b.ends[b.seg[i]] && Math.abs(Math.log(b.f[i + (NEED >> 1)] / note)) < tol
  const on = prev / HOP
  const oi = Math.floor(on)
  if (prev >= 0 && oi < b.f.length && fits(oi, 0.055)) return prev
  if (prev < 0) {
    // the first piece after the car is picked: anywhere in the recording at these revs, and more than
    // a second away from where its last starts were (`recent`), so picking it again never sounds the same
    const away = (i: number) => recent.every((q) => Math.abs(q / HOP - i) > FRESH)
    for (const fresh of [true, false]) {
      for (const tol of [0.1, 0.2, 0.4, 9]) {
        const all: number[] = []
        for (let i = 0; i < b.f.length; i++) if (fits(i, tol) && (!fresh || away(i))) all.push(i)
        if (all.length) return all[Math.floor(rnd() * all.length)] * HOP
      }
    }
  }
  for (const tol of [0.035, 0.08, 0.18, 0.5, 9]) {
    let best = -1, score = -1e9, n = 0
    for (let i = 0; i < b.f.length; i++) {
      if (!fits(i, tol)) continue
      n++
      // prefer a take moving the same way, and not one just heard
      let v = rnd() * 1.2 - Math.min(2, Math.abs(b.slope[i] - slope) * 110)
      for (const q of recent) if (Math.abs(q / HOP - i) < 14) v -= 1.5
      if (v > score) { score = v; best = i }
    }
    if (n > 3 || (best >= 0 && tol > 1)) return best * HOP
  }
  return 0
}

/** shift (samples) that best lines `at` up with what is already sounding at `ref` */
function align(x: Float32Array, ref: number, at: number, period: number) {
  let best = 0, top = -Infinity
  const n = Math.min(1400, Math.round(period * 4)), range = Math.round(period * 2)
  for (let o = 0; o < range; o += 4) {
    let c = 0, e = 1e-6
    for (let k = 0; k < n; k += 6) { const a = x[ref + k] ?? 0, b = x[at + o + k] ?? 0; c += a * b; e += b * b }
    c /= Math.sqrt(e)
    if (c > top) { top = c; best = o }
  }
  return best
}

const FADE_IN = Float32Array.from({ length: 33 }, (_, i) => 0.5 - 0.5 * Math.cos((i / 32) * Math.PI))
const ENV = Float32Array.from([...FADE_IN, ...FADE_IN.slice(0, 32).reverse()])

/* ---- the sound ---- */
interface Rig {
  ctx: BaseAudioContext; buf: AudioBuffer; x: Float32Array; car: Car; bank: Bank; drive: Drive
  bus: GainNode; lp: BiquadFilterNode; out: GainNode; noise: AudioBuffer
  turbo?: { src: AudioBufferSourceNode; bp: BiquadFilterNode; g: GainNode }
  next: number; pos: number; shiftBy: number; rate: number; recent: number[]; last: number
}

function makeRig(ctx: BaseAudioContext, buf: AudioBuffer, car: Car): Rig {
  const bus = ctx.createGain()
  const lo = ctx.createBiquadFilter()
  lo.type = 'lowshelf'; lo.frequency.value = 140; lo.gain.value = car.low
  const hi = ctx.createBiquadFilter()
  hi.type = 'highshelf'; hi.frequency.value = 2200; hi.gain.value = car.high
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'; lp.frequency.value = car.tone[0]; lp.Q.value = 0.4
  const out = ctx.createGain()
  out.gain.value = 0
  bus.connect(lo).connect(hi).connect(lp).connect(out).connect(ctx.destination)
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const nd = noise.getChannelData(0)
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
  const rig: Rig = { ctx, buf, x: buf.getChannelData(0), car, bank: makeBank(car.id), drive: newDrive(car), bus, lp, out, noise, next: 0, pos: -1, shiftBy: 0, rate: 1, recent: [...(lastStarts.get(car.id) ?? [])], last: 0 }
  if (car.turbo) {
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.loop = true // only hiss for the whistle's filter to ring on
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'; bp.Q.value = 22
    const g = ctx.createGain()
    g.gain.value = 0
    src.connect(bp).connect(g).connect(out)
    src.start()
    rig.turbo = { src, bp, g }
  }
  return rig
}

/** a burst of filtered noise: exhaust pops and the turbo letting its air out */
function burst(r: Rig, at: number, len: number, freq: number, q: number, level: number) {
  const s = r.ctx.createBufferSource()
  s.buffer = r.noise
  const f = r.ctx.createBiquadFilter()
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q
  const g = r.ctx.createGain()
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(level, at + Math.min(0.004, len / 4))
  g.gain.exponentialRampToValueAtTime(0.0005, at + len)
  s.connect(f).connect(g).connect(r.out)
  s.start(at, Math.random(), len + 0.02)
}

/** schedule everything up to `until`; returns nothing, only touches the graph */
function schedule(r: Rig, until: number, vol: number, rolling: boolean) {
  const { car, drive: d, ctx } = r
  while (r.next < until) {
    const t = r.next
    const before = d.note
    let lifted = false
    for (let k = 0; k < 4; k++) { stepDrive(d, car, STEP / 4, rolling); lifted ||= d.lift }
    const slope = (Math.log(d.note / before) * HOP) / STEP
    const cont = r.pos < 0 ? -1 : r.pos + STEP * r.rate
    // the first piece comes from anywhere the recording idles, so each pick starts somewhere new
    const take = pickPiece(r.bank, cont < 0 ? car.idle : d.note, slope, cont, r.recent)
    const jump = take !== cont
    const src = r.bank.f[Math.min(r.bank.f.length - 1, Math.floor(take / HOP) + (NEED >> 1))]
    const rate = Math.max(0.7, Math.min(1.45, d.note / src))
    let at = take
    if (jump) {
      r.recent.push(take)
      if (r.recent.length > 10) r.recent.shift()
      if (cont >= 0) at += align(r.x, Math.round(cont * r.buf.sampleRate), Math.round(take * r.buf.sampleRate), r.buf.sampleRate / src) / r.buf.sampleRate
    }
    const s = ctx.createBufferSource()
    s.buffer = r.buf
    s.playbackRate.value = rate
    const g = ctx.createGain()
    g.gain.setValueCurveAtTime(ENV, t, GRAIN)
    s.connect(g).connect(r.bus)
    s.start(t, at, GRAIN * rate + 0.02)
    s.stop(t + GRAIN + 0.005)
    s.onended = () => { s.disconnect(); g.disconnect() }
    if (r.pos < 0) {
      live.start = at
      lastStarts.set(car.id, [at, ...(lastStarts.get(car.id) ?? [])].slice(0, 2))
    }
    r.pos = at
    r.rate = rate
    // louder and brighter with throttle and revs
    const revs = (d.note - car.idle) / (car.red - car.idle)
    const k = Math.min(1, 0.25 * revs + 0.55 * d.throttle + 0.2 * revs * d.throttle)
    live.rate = rate; live.note = d.note; live.speed = d.speed; live.gear = d.gear + 1; live.throttle = d.throttle
    live.gain = engineGain(k, vol) * car.gain
    r.out.gain.setTargetAtTime(live.gain, t, 0.06)
    r.lp.frequency.setTargetAtTime(car.tone[0] + (car.tone[1] - car.tone[0]) * Math.max(d.throttle * 0.8, revs * 0.7), t, 0.07)
    if (r.turbo) {
      r.turbo.bp.frequency.setTargetAtTime(2600 + 5200 * d.boost, t, 0.08)
      r.turbo.g.gain.setTargetAtTime(1.1 * d.boost ** 1.5, t, 0.07)
      if (lifted && d.boost > 0.22) {
        // the flutter: air chuffing back through the compressor, slowing down
        let ft = t + 0.03
        for (let q = 0; q < 9; q++) { burst(r, ft, 0.05, 2300 - q * 110, 1.4, (0.75 - q * 0.07) * Math.min(1, d.boost + 0.35)); ft += 0.042 + q * 0.005 }
      }
    }
    if (car.crackle && lifted && revs > 0.25) {
      let ct = t + 0.06
      const n = 5 + Math.floor(Math.random() * 9)
      for (let q = 0; q < n; q++) { burst(r, ct, 0.03 + Math.random() * 0.04, 350 + Math.random() * 900, 0.8, 0.7 + Math.random() * 0.9); ct += 0.03 + Math.random() * 0.13 }
    }
    r.next += STEP
  }
}

let rig: Rig | null = null
let acx: AudioContext | null = null
const buffers = new Map<string, Promise<AudioBuffer | null>>()
let token = 0 // bumped on every on/off so a late decode never starts a sound that was switched off
let timer = 0
let moving = false
let volume = 0.5
const live = { running: false, gain: 0, rate: 1, car: '', note: 0, speed: 0, gear: 0, throttle: 0, start: -1 }
if (typeof window !== 'undefined') (window as unknown as { __driveEngine: typeof live }).__driveEngine = live

function decode(ctx: BaseAudioContext, car: Car) {
  let p = buffers.get(car.id)
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}drive/${car.id}-revs.webm`)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx.decodeAudioData(b))
      .catch(() => { buffers.delete(car.id); return null })
    buffers.set(car.id, p)
  }
  return p
}

function tick() {
  if (!rig || !acx || acx.state !== 'running') return
  if (rig.next < acx.currentTime) rig.next = acx.currentTime + 0.03 // the page slept: carry on from now
  schedule(rig, acx.currentTime + 0.35, volume, moving) // a hidden window's timer is slow
}

function dispose(r: Rig, ctx: AudioContext) {
  r.out.gain.cancelScheduledValues(ctx.currentTime)
  r.out.gain.setTargetAtTime(0, ctx.currentTime, 0.06)
  window.setTimeout(() => {
    r.turbo?.src.stop()
    r.out.disconnect()
    void ctx.close().catch(() => {})
  }, 500)
}

/** turn the engine on, or swap the car while it runs */
export function engineOn(id: string) {
  const car = carById(id)
  if (live.running && live.car === car.id) return
  const me = ++token
  live.running = true
  live.car = car.id
  const ctx = new AudioContext({ latencyHint: 'playback' })
  void ctx.resume()
  void decode(ctx, car).then((buf) => {
    if (me !== token || !buf) {
      void ctx.close().catch(() => {})
      if (me === token) engineOff()
      return
    }
    if (rig && acx) dispose(rig, acx)
    rig = makeRig(ctx, buf, car)
    acx = ctx
    for (const k of buffers.keys()) if (k !== car.id) buffers.delete(k)
    rig.next = ctx.currentTime + 0.05
    rig.drive.rev = 1.7 // it answers with a rev, so you can hear which car it is
    rig.drive.until = 2.1
    clearInterval(timer)
    timer = window.setInterval(tick, 60)
    tick()
  })
}

export function engineOff() {
  token++
  live.running = false
  live.gain = 0
  live.car = ''
  clearInterval(timer)
  if (rig && acx) dispose(rig, acx)
  rig = null
  acx = null
  buffers.clear() // about 12 MB a car once decoded; it is read from the disk again next time
}

export function engineVolume(v: number) {
  volume = Math.max(0, Math.min(1, v))
}

/** whether the car is rolling (the drive video is playing) */
export function engineMoving(on: boolean) {
  moving = on
}

/** render a stretch of a car offline, for the tests */
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__engineRender = async (id: string, secs: number, rolling = true) => {
    const ctx = new OfflineAudioContext(1, 48000 * secs, 48000)
    const car = carById(id)
    const buf = (await decode(ctx, car))!
    const r = makeRig(ctx, buf, car)
    r.drive.rev = 1.7
    r.drive.until = 2.1
    const trace: number[] = []
    schedule(r, 0.1, 1, rolling)
    while (r.next < secs - 0.2) { schedule(r, r.next + STEP / 2, 1, rolling); trace.push(r.drive.note) }
    const o = await ctx.startRendering()
    return { data: Array.from(o.getChannelData(0), (v) => Math.round(v * 32767)), trace, recentJumps: r.recent.length, start: live.start }
  }
}
