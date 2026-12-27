/**
 * Bass + space: adds a low-end layer and the sound of a room to the music that is playing.
 *
 *  - one of the listener's own files plays in HibiQ, so its sound is tapped in the audio graph
 *  - music in another app cannot be filtered in place. The desktop shell hears every app except HibiQ
 *    (process loopback that leaves our own WebView2 out, src-tauri/src/audio.rs) and this plays back ONLY
 *    the added layers. The original is never replayed, so nothing doubles, and since HibiQ is never in
 *    what it hears there is no loop. A runaway guard still switches it off if the level keeps climbing
 *  - a song in YouTube's or Spotify's own player inside HibiQ is left alone: that sound is not ours to change
 *
 * Audio is processed live and is never recorded or sent anywhere.
 */
import { SYSTEM } from '@/core/platform'
import { elementSource } from './audio'

export type RoomId = 'studio' | 'club' | 'hall' | 'cathedral'
export type FxSettings = { bass: number; space: number; room: RoomId }
type FxState = 'off' | 'starting' | 'on' | 'error'
type FxStatus = {
  state: FxState
  mode: 'apps' | 'local' | null
  /** a plain sentence for the user when state is 'error' */
  message: string
  /** true while there is sound to process */
  hearing: boolean
}

// ---------- pure helpers (tested) ----------

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
export const dbToGain = (db: number) => Math.pow(10, db / 20)
export const gainToDb = (g: number) => 20 * Math.log10(Math.max(g, 1e-9))

/** Top of the bass slider: a +9 dB gain stage on the bass layer (about +9 dB of total bass at ordinary levels, less on very loud passages). */
const MAX_BASS_DB = 9
/** Bass slider 0..1 to the linear gain of the bass layer: 0 is silent, 1 is +9 dB. */
export const bassGain = (v: number) => clamp01(v) * dbToGain(MAX_BASS_DB)
/** Space slider 0..1 to the linear gain of the reverb layer. */
export const spaceGain = (v: number) => clamp01(v) * 0.9

export interface Room {
  label: string
  note: string
  /** seconds until the tail is 60 dB down */
  rt60: number
  /** seconds before the room answers */
  preDelay: number
  /** 0..1: how much of the top the walls swallow */
  dark: number
  /** how quickly the tail builds up (per second): a big space swells, a small one snaps */
  build: number
  /** the first walls, in ms, and how loud they are against the tail */
  early: number[]
  earlyLevel: number
  /** Hz: below this the room stays out of the bass */
  lowCut: number
}
/** four rooms far enough apart that switching is heard at once */
export const ROOMS: Record<RoomId, Room> = {
  studio: { label: 'Studio', note: 'small and close', rt60: 0.45, preDelay: 0.003, dark: 0.35, build: 400, early: [5, 8, 13, 19, 27], earlyLevel: 5, lowCut: 200 },
  club: { label: 'Club', note: 'dark walls near by', rt60: 1.1, preDelay: 0.012, dark: 0.68, build: 160, early: [17, 23, 37, 49, 67], earlyLevel: 6, lowCut: 110 },
  hall: { label: 'Hall', note: 'wide and bright', rt60: 2.5, preDelay: 0.026, dark: 0.42, build: 45, early: [31, 43, 61, 83, 107], earlyLevel: 4, lowCut: 160 },
  cathedral: { label: 'Cathedral', note: 'huge, long and soft', rt60: 5.5, preDelay: 0.05, dark: 0.62, build: 14, early: [], earlyLevel: 0, lowCut: 150 },
}
export const ROOM_IDS = Object.keys(ROOMS) as RoomId[]
export const MAX_IR_SECONDS = 6.5

export function cleanSettings(s: Partial<FxSettings> | null | undefined): FxSettings {
  const n = (v: unknown, d: number) => (typeof v === 'number' ? clamp01(v) : d)
  return { bass: n(s?.bass, 0.5), space: n(s?.space, 0.5), room: s?.room && s.room in ROOMS ? s.room : 'hall' }
}

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296 - 0.5
  }
}

/**
 * A room as an impulse response, one channel: the first walls, then decaying noise that builds up and
 * gets darker as it fades. Deterministic per seed and of unit energy, so loudness follows the slider and
 * not the room. `late` is for music in another app: what we hear of it already arrives a moment behind,
 * which stands in for the pre-delay and the first walls.
 */
export function makeImpulse(sampleRate: number, room: Room, seed = 1, late = false): Float32Array {
  const len = Math.round(Math.min(room.rt60 * 1.15, MAX_IR_SECONDS) * sampleRate)
  const out = new Float32Array(len)
  const rand = rng(seed * 7919 + 4)
  const pre = late ? 0 : Math.round(room.preDelay * sampleRate)
  let lp = 0
  for (let i = pre; i < len; i++) {
    const t = (i - pre) / sampleRate
    const env = Math.exp((-6.907755 * t) / room.rt60) // -60 dB at rt60
    const a = Math.min(0.95, room.dark * (0.5 + t / room.rt60)) // more smoothing (darker) later in the tail
    lp = lp * a + rand() * (1 - a)
    out[i] = lp * env * (1 - Math.exp(-t * room.build)) // swells in: no click at the start
  }
  if (!late) {
    // each side hears the walls a little apart, which is what makes a room feel wide
    room.early.forEach((ms, k) => {
      const i = Math.round((ms / 1000) * (1 + (seed % 2 ? 0.06 : -0.06)) * sampleRate)
      if (i < len) out[i] += (k % 2 ? -1 : 1) * 0.1 * room.earlyLevel * 0.78 ** k
    })
  }
  let e = 0
  for (let i = 0; i < len; i++) e += out[i] * out[i]
  const k = e > 0 ? 1 / Math.sqrt(e) : 0
  for (let i = 0; i < len; i++) out[i] *= k
  return out
}

/** Smooth soft-clip curve (odd harmonics), -1..1 in, -1..1 out. */
const SAT_DRIVE = 2.4
export function saturationCurve(n = 1024, drive = SAT_DRIVE): Float32Array<ArrayBuffer> {
  const c = new Float32Array(new ArrayBuffer(n * 4))
  const norm = Math.tanh(drive)
  for (let i = 0; i < n; i++) c[i] = Math.tanh(((i / (n - 1)) * 2 - 1) * drive) / norm
  return c
}

/**
 * Runaway guard. Fed the input and output levels (linear RMS, one pair per tick), it reports true
 * when the output has climbed block after block, by a lot, to a loud level while the input climbed
 * with it: what a feedback loop looks like. Ordinary music (crescendos that stop, beats that come
 * and go) never rises steadily for five seconds. It also trips on an output that sits near full
 * scale for a second.
 */
export function createGuard(tickMs = 100) {
  const blockLen = Math.round(1000 / tickMs) // one block is one second
  const need = 5 // five rising blocks
  const ins: number[] = []
  const outs: number[] = []
  let hot = 0
  const mean = (a: number[], from: number, to: number) => {
    let s = 0
    for (let i = from; i < to; i++) s += a[i]
    return s / Math.max(1, to - from)
  }
  return {
    push(input: number, output: number): boolean {
      ins.push(input)
      outs.push(output)
      if (ins.length > blockLen * need) { ins.shift(); outs.shift() }
      hot = output > 0.7 ? hot + 1 : 0
      if (hot >= blockLen) return true
      if (ins.length < blockLen * need) return false
      let rising = true
      let prevO = 0, prevI = 0
      const o: number[] = [], i: number[] = []
      for (let b = 0; b < need; b++) {
        o.push(mean(outs, b * blockLen, (b + 1) * blockLen))
        i.push(mean(ins, b * blockLen, (b + 1) * blockLen))
      }
      for (let b = 0; b < need; b++) {
        if (b > 0 && (o[b] < prevO * 1.1 || i[b] < prevI * 1.05)) rising = false
        prevO = o[b]
        prevI = i[b]
      }
      return rising && o[need - 1] > 0.03 && o[need - 1] > o[0] * 2.5
    },
    reset() {
      ins.length = 0
      outs.length = 0
      hot = 0
    },
  }
}

export type FxTarget = { kind: 'local' | 'apps' | 'wait' | 'no'; why: string }
/** what Bass + space can work on right now, and the sentence that says so when it cannot */
export function fxTarget(p: { mode: string; shell: boolean }): FxTarget {
  if (p.mode === 'local') return { kind: 'local', why: '' }
  if (p.mode === 'mix') return { kind: 'no', why: "This song plays in YouTube's own player, and HibiQ leaves that sound as it is. It works with your own files and with music in other apps." }
  if (p.mode === 'demo') return { kind: 'no', why: 'The demo has no sound. Play a file, or music in another app.' }
  if (p.mode === 'none') return { kind: 'wait', why: 'Starts with the music.' }
  return p.shell ? { kind: 'apps', why: '' } : { kind: 'no', why: 'Music in other apps needs the HibiQ app. In a browser it works with your own files.' }
}

// ---------- the audio graph ----------

export type Layers = {
  /** connect this to the speakers */
  out: AudioNode
  set(s: FxSettings): void
  dispose(): void
}

/**
 * The added layers only (never the dry signal): bass band + saturation + compressor, and the reverb
 * wet path, summed into a limiter. Exported so a headless page can render it offline.
 */
export function buildLayers(ctx: BaseAudioContext, input: AudioNode, initial: FxSettings, late = false): Layers {
  const nodes: AudioNode[] = []
  const add = <T extends AudioNode>(n: T) => (nodes.push(n), n)
  const bq = (type: BiquadFilterType, f: number, q = Math.SQRT1_2) => {
    const n = add(ctx.createBiquadFilter())
    n.type = type
    n.frequency.value = f
    n.Q.value = q
    return n
  }
  // bass: 28 Hz high-pass (no rumble), 110 Hz low-pass at 24 dB/oct, warmth, tame the top, squeeze
  const hp = bq('highpass', 28)
  const lp1 = bq('lowpass', 110)
  const lp2 = bq('lowpass', 110)
  const pre = add(ctx.createGain()) // unity slope at the centre of the curve, so quiet bass is not boosted by it
  pre.gain.value = Math.tanh(SAT_DRIVE) / SAT_DRIVE
  const shaper = add(ctx.createWaveShaper())
  shaper.curve = saturationCurve()
  shaper.oversample = '2x'
  const tame = bq('lowpass', 420)
  const comp = add(ctx.createDynamicsCompressor())
  comp.threshold.value = -18
  comp.knee.value = 6
  comp.ratio.value = 4
  comp.attack.value = 0.01
  comp.release.value = 0.15
  // the compressor's automatic make-up gain is about +12.7 dB on quiet bass; take it back (measured offline) and
  // a further 3.8 dB so that the slider's top lands near +9 dB of total bass at ordinary listening levels
  const trim = add(ctx.createGain())
  trim.gain.value = dbToGain(-16.5)
  const bassOut = add(ctx.createGain())
  input.connect(hp)
  hp.connect(lp1).connect(lp2).connect(pre).connect(shaper).connect(tame).connect(comp).connect(trim).connect(bassOut)

  // space: the room only. Each room has its own convolver; a change of room fades from one to the other
  const spaceOut = add(ctx.createGain())
  type Wet = { id: RoomId; cut: BiquadFilterNode; conv: ConvolverNode; gain: GainNode }
  let wet: Wet | null = null
  const drop = (w: Wet) => {
    try { input.disconnect(w.cut) } catch { /* gone */ }
    w.cut.disconnect()
    w.conv.disconnect()
    w.gain.disconnect()
  }
  const enter = (id: RoomId) => {
    const room = ROOMS[id]
    const cut = ctx.createBiquadFilter()
    cut.type = 'highpass'
    cut.frequency.value = room.lowCut
    const conv = ctx.createConvolver()
    conv.normalize = false
    const sides = [1, 2].map((seed) => makeImpulse(ctx.sampleRate, room, seed, late) as Float32Array<ArrayBuffer>)
    const buf = ctx.createBuffer(2, sides[0].length, ctx.sampleRate)
    sides.forEach((x, c) => buf.copyToChannel(x, c))
    conv.buffer = buf
    const gain = ctx.createGain()
    const old = wet
    gain.gain.value = old ? 0 : 1
    input.connect(cut)
    cut.connect(conv).connect(gain).connect(spaceOut)
    wet = { id, cut, conv, gain }
    if (!old) return
    gain.gain.setTargetAtTime(1, ctx.currentTime, 0.12)
    old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.12)
    setTimeout(() => drop(old), 900)
  }

  // both layers into a limiter, so the added sound can never be harsh
  const sum = add(ctx.createGain())
  const limiter = add(ctx.createDynamicsCompressor())
  limiter.threshold.value = -4
  limiter.knee.value = 0
  limiter.ratio.value = 20
  limiter.attack.value = 0.002
  limiter.release.value = 0.12
  bassOut.connect(sum)
  spaceOut.connect(sum)
  sum.connect(limiter)

  const ramp = (p: AudioParam, v: number) => {
    const t = ctx.currentTime
    const hold = p as AudioParam & { cancelAndHoldAtTime?: (t: number) => void }
    if (hold.cancelAndHoldAtTime) hold.cancelAndHoldAtTime(t)
    else p.cancelScheduledValues(t)
    p.setTargetAtTime(v, t, 0.04) // no clicks: the value glides
  }
  const set = (s: FxSettings) => {
    if (wet?.id !== s.room) enter(s.room)
    ramp(bassOut.gain, bassGain(s.bass))
    ramp(spaceOut.gain, spaceGain(s.space))
  }
  // start at silence and glide to the setting
  bassOut.gain.value = 0
  spaceOut.gain.value = 0
  set(initial)
  return {
    out: limiter,
    set,
    dispose() {
      try { input.disconnect(hp) } catch { /* gone */ }
      if (wet) drop(wet)
      nodes.forEach((n) => { try { n.disconnect() } catch { /* gone */ } })
    },
  }
}

// ---------- live engine ----------

const OFF: FxStatus = { state: 'off', mode: null, message: '', hearing: false }
let status: FxStatus = OFF
const subs = new Set<() => void>()
const publish = (p: Partial<FxStatus>) => {
  status = { ...status, ...p }
  subs.forEach((f) => f())
}
export const getFxStatus = () => status
export function subscribeFx(f: () => void) {
  subs.add(f)
  return () => void subs.delete(f)
}

let settings: FxSettings = cleanSettings(null)

type Live = {
  layers: Layers
  master: GainNode
  tap: AudioNode
  timer: number
  inA: AnalyserNode
  outA: AnalyserNode
  /** what only this source needs: stop hearing the other apps, close our own context */
  release: () => void
}
let live: Live | null = null
let startId = 0

export function setFx(next: Partial<FxSettings>) {
  settings = cleanSettings({ ...settings, ...next })
  live?.layers.set(settings)
}

const rms = (a: AnalyserNode, buf: Float32Array<ArrayBuffer>) => {
  a.getFloatTimeDomainData(buf)
  let s = 0
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]
  return Math.sqrt(s / buf.length)
}

function fail(message: string) {
  startId++
  void teardown()
  publish({ state: 'error', mode: null, message, hearing: false })
}

async function teardown() {
  const l = live
  live = null
  if (!l) return
  window.clearInterval(l.timer)
  const t = l.master.context.currentTime
  l.master.gain.cancelScheduledValues(t)
  l.master.gain.setTargetAtTime(0, t, 0.06) // the room fades, then we let go
  await new Promise((r) => setTimeout(r, 320))
  try { l.tap.disconnect(l.inA) } catch { /* gone */ }
  l.layers.dispose()
  l.master.disconnect()
  l.inA.disconnect()
  l.outA.disconnect()
  l.release()
}

/** the layers on `tap`, with their meters and the runaway guard */
function run(ctx: AudioContext, tap: AudioNode, mode: 'apps' | 'local', release: () => void) {
  const layers = buildLayers(ctx, tap, settings, mode === 'apps')
  const master = ctx.createGain()
  master.gain.value = 0
  layers.out.connect(master).connect(ctx.destination)
  master.gain.setTargetAtTime(1, ctx.currentTime, 0.03)
  const inA = ctx.createAnalyser()
  const outA = ctx.createAnalyser()
  inA.fftSize = outA.fftSize = 2048
  tap.connect(inA)
  layers.out.connect(outA)
  const bi = new Float32Array(inA.fftSize)
  const bo = new Float32Array(outA.fftSize)
  const guard = createGuard(100)
  let quiet = 10
  const timer = window.setInterval(() => {
    const i = rms(inA, bi)
    const o = rms(outA, bo)
    quiet = i < 0.0005 ? quiet + 1 : 0
    const hearing = quiet < 10
    if (hearing !== status.hearing) publish({ hearing })
    if (mode === 'apps' && guard.push(i, o)) fail('Stopped: the sound kept rising with the music, which could be feedback.')
  }, 100)
  live = { layers, master, tap, timer, inA, outA, release }
  publish({ state: 'on', mode, message: '', hearing: false })
  if (import.meta.env.DEV) (window as unknown as { __hibiqFx: unknown }).__hibiqFx = { levels: () => ({ in: rms(inA, bi), out: rms(outA, bo) }) }
}

const FAILED = 'Bass + space could not start here.'
const CANNOT_HEAR = `${SYSTEM} would not let HibiQ hear the other apps, so Bass + space is off. Your own files still work.`

/** one of the listener's own files, playing in HibiQ's <audio> */
export async function startLocal(el: HTMLMediaElement): Promise<void> {
  const id = ++startId
  publish({ state: 'starting', mode: 'local', message: '', hearing: false })
  await teardown()
  if (id !== startId) return
  try {
    const { ctx, src } = elementSource(el)
    run(ctx, src, 'local', () => {})
  } catch {
    fail(FAILED)
  }
}

/** music in other apps, through the desktop shell. Never rejects: problems show in the status. */
export async function startApps(): Promise<void> {
  const id = ++startId
  publish({ state: 'starting', mode: 'apps', message: '', hearing: false })
  await teardown()
  if (id !== startId) return
  const hear = window.hibiq?.othersSound
  if (!hear) return fail(CANNOT_HEAR)
  let ctx: AudioContext | null = null
  let stop: (() => void) | null = null
  try {
    ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
    const c = ctx
    await c.audioWorklet.addModule('/hibiq-pcm-worklet.js')
    const node = new AudioWorkletNode(c, 'hibiq-pcm', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { lead: 0.03, most: 0.12 } })
    if (c.state === 'suspended') void c.resume()
    stop = await hear((pcm) => {
      if (id !== startId) return
      if (pcm.byteLength) node.port.postMessage(pcm, [pcm])
      else fail(CANNOT_HEAR) // the shell could not open a capture that leaves HibiQ out; it never falls back to one that does not
    })
    const release = () => {
      stop?.()
      void c.close().catch(() => {})
    }
    if (id !== startId) return release()
    run(c, node, 'apps', release)
  } catch {
    stop?.()
    void ctx?.close().catch(() => {})
    if (id === startId) fail(FAILED)
  }
}

/** Turn Bass + space off and let go of the capture and the audio nodes. */
export async function stopFx(): Promise<void> {
  startId++
  publish(OFF)
  await teardown()
}
