/**
 * Optional audio reactivity. Spotify's audio-analysis is gone for new apps, so we listen to real
 * audio: a shared tab/system stream, the mic, or the local-mode <audio> element.
 * Values are read per frame from `levels`; nothing here triggers React renders.
 */
export type AudioSourceKind = 'off' | 'tab' | 'mic' | 'local'

export const levels = { bass: 0, mid: 0, high: 0, energy: 0, beat: 0 }

/**
 * Beat timing from the same onsets that drive `levels.beat`: the beat period (median of recent
 * inter-onset gaps folded into 60-200 BPM), when the last onset landed, and a 0..1 "drop" level
 * (energy well above its long-run average: a chorus or drop).
 */
export const tempo = { period: 0, lastOnset: 0, drop: 0 }
const onsets: number[] = []
let slowEnergy = 0
/**
 * The beat period that best explains the gaps between onsets as whole multiples of itself. A
 * missed beat (a double gap) then can't drag the tempo down, which would widen the refractory
 * window and miss more beats; a kick's tail (a gap that is no multiple) can't drag it up.
 * Exported for tests.
 */
export function beatPeriod(gaps: number[]): number {
  let best = 0, bestScore = -1
  for (const c of gaps) {
    if (c < 0.25 || c > 1.05) continue
    let score = 0
    for (const g of gaps) {
      const k = Math.round(g / c)
      if (k >= 1 && k <= 4 && Math.abs(g / c - k) < 0.12) score += 1 / k
    }
    if (score > bestScore + 1e-9) {
      best = c
      bestScore = score
    }
  }
  if (!best) return 0
  // refine: the median of the gaps that are one beat long
  const one = gaps.filter((g) => Math.abs(g / best - 1) < 0.12).sort((a, b) => a - b)
  let p = one.length ? one[one.length >> 1] : best
  while (p < 0.3) p *= 2
  while (p > 1) p /= 2
  return p
}

function noteOnset(now: number) {
  onsets.push(now)
  if (onsets.length > 17) onsets.shift()
  const gaps: number[] = []
  for (let i = 1; i < onsets.length; i++) {
    const g = (onsets[i] - onsets[i - 1]) / 1000
    if (g <= 2) gaps.push(g)
  }
  if (gaps.length >= 3) tempo.period = beatPeriod(gaps)
  tempo.lastOnset = now
}

let ctx: AudioContext | null = null
let analyser: AnalyserNode | null = null
let stream: MediaStream | null = null
let node: AudioNode | null = null
let raf = 0
let kind: AudioSourceKind = 'off'
const elementNodes = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>()

export const audioKind = () => kind

/**
 * The shared context and the one-and-only source node of a media element (a MediaElementSource can
 * be made once per element). The element stays audible through the context; Bass + space taps it.
 */
export function elementSource(el: HTMLMediaElement): { ctx: AudioContext; src: MediaElementAudioSourceNode } {
  const { ctx } = ensureCtx()
  let src = elementNodes.get(el)
  if (!src) {
    src = ctx.createMediaElementSource(el)
    src.connect(ctx.destination) // keep it audible
    elementNodes.set(el, src)
  }
  return { ctx, src }
}

function ensureCtx() {
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  if (!analyser) {
    analyser = ctx.createAnalyser()
    analyser.fftSize = 1024
    analyser.smoothingTimeConstant = 0.6
  }
  return { ctx, analyser }
}

export function stopAudio() {
  cancelAnimationFrame(raf)
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  try {
    // only the analyser: a local file's source also feeds the speakers (and Bass + space)
    if (node && analyser) node.disconnect(analyser)
  } catch {
    /* already disconnected */
  }
  node = null
  kind = 'off'
  Object.assign(levels, { bass: 0, mid: 0, high: 0, energy: 0, beat: 0 })
  Object.assign(tempo, { period: 0, lastOnset: 0, drop: 0 })
  slowEnergy = 0
  onsets.length = 0
}

export async function startAudio(next: Exclude<AudioSourceKind, 'off'>, el?: HTMLMediaElement): Promise<void> {
  stopAudio()
  const { ctx, analyser } = ensureCtx()
  if (next === 'local') {
    if (!el) throw new Error('No local audio playing')
    const { src } = elementSource(el)
    src.connect(analyser)
    node = src
  } else {
    stream =
      next === 'mic'
        ? await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
        : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
    stream.getVideoTracks().forEach((t) => t.stop()) // we only want sound
    if (!stream.getAudioTracks().length) {
      stopAudio()
      throw new Error('No audio in that share. Pick a tab and tick "Share tab audio".')
    }
    stream.getAudioTracks()[0].addEventListener('ended', stopAudio)
    const src = ctx.createMediaStreamSource(stream)
    src.connect(analyser) // not to destination: avoid echo
    node = src
  }
  kind = next
  loop()
}

const bins = new Uint8Array(512)
let avgBass = 0
let lastBeat = 0

function band(from: number, to: number) {
  const hz = (ctx!.sampleRate / 2) / bins.length
  const a = Math.max(0, Math.floor(from / hz))
  const b = Math.min(bins.length - 1, Math.ceil(to / hz))
  let s = 0
  for (let i = a; i <= b; i++) s += bins[i]
  return s / ((b - a + 1) * 255)
}

/**
 * The measured spectrum as `out.length` bars, 0 to 1, low notes first (equal steps in pitch, 45 Hz to
 * 12 kHz; treble carries less energy, so it is scaled up to fill the display). False, and all zero, when
 * no sound is being analysed.
 */
export function spectrum(out: Float32Array): boolean {
  if (kind === 'off' || !ctx) {
    out.fill(0)
    return false
  }
  for (let i = 0; i < out.length; i++) {
    const at = (k: number) => 45 * (12000 / 45) ** (k / out.length)
    out[i] = Math.min(1, band(at(i), at(i + 1)) * (0.95 + (0.6 * i) / out.length))
  }
  return true
}

function loop() {
  raf = requestAnimationFrame(loop)
  if (!analyser) return
  analyser.getByteFrequencyData(bins)
  const bass = band(30, 150)
  const mid = band(150, 2000)
  const high = band(2000, 9000)
  const k = 0.35
  levels.bass += (bass - levels.bass) * k
  levels.mid += (mid - levels.mid) * k
  levels.high += (high - levels.high) * k
  levels.energy = levels.bass * 0.5 + levels.mid * 0.35 + levels.high * 0.15
  avgBass = avgBass * 0.97 + bass * 0.03
  const now = performance.now()
  // seed the slow average from the first sound, or the opening seconds of every song read as a "drop"
  slowEnergy = slowEnergy > 0 ? slowEnergy * 0.997 + levels.energy * 0.003 : levels.energy
  tempo.drop += ((levels.energy > slowEnergy * 1.3 + 0.02 ? 1 : 0) - tempo.drop) * 0.02
  // ignore re-triggers from a long kick tail: once the beat is known, an onset can't come sooner
  // than ~60% of it (and never closer than 260 ms, ~230 BPM)
  const refractory = Math.max(260, tempo.period * 600)
  if (bass > avgBass * 1.3 + 0.04 && now - lastBeat > refractory) {
    levels.beat = 1
    lastBeat = now
    noteOnset(now)
  } else levels.beat *= 0.9
}

if (import.meta.env.DEV) (window as unknown as { __hibiqAudio: unknown }).__hibiqAudio = { startAudio, stopAudio, tempo, levels }
