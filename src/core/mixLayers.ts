/**
 * Plays the recorded DJ sounds of a transition (core/djSounds) through HibiQ's own audio, on the
 * outgoing song's beat grid. Lead-ins (a riser, a scratch, a rewind) are placed by their end, so they
 * finish exactly on the hand-off; hits are placed by their start.
 */
import { CLIPS, type Clip } from './djSounds'
import { LEADS, type SoundKind, type TxPlan } from './djplan'

/** how loud the sounds are against the songs at the same volume setting */
const LEVEL: Record<SoundKind, number> = { scratch: 0.7, rewind: 0.8, riser: 0.5, reverse: 0.5, impact: 0.6 }
let ctx: AudioContext | null = null

export function context(): AudioContext | null {
  try {
    ctx ??= new AudioContext()
  } catch {
    return null
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  return ctx
}
/** the page was clicked or a song started: wake the audio context so sounds can play later */
export function wakeLayers() {
  context()
}

const decoded = new Map<string, Promise<AudioBuffer | null>>()
/** one recording, decoded once and kept (they are a second or two each) */
function clipBuffer(id: string): Promise<AudioBuffer | null> {
  const c = context()
  if (!c) return Promise.resolve(null)
  let job = decoded.get(id)
  if (!job) {
    job = fetch(`${import.meta.env.BASE_URL}djmiz/${id}.webm`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => c.decodeAudioData(b))
      .catch(() => null)
    decoded.set(id, job)
    void job.then((b) => !b && decoded.delete(id))
  }
  return job
}

export interface Loaded { kind: SoundKind; at: number; clip: Clip; buffer: AudioBuffer }
const last = new Map<SoundKind, string>()
/** get a plan's recordings ready ahead of time; null when one of them cannot be played */
export async function loadSounds(tx: TxPlan, rnd: () => number = Math.random): Promise<Loaded[] | null> {
  const out: Loaded[] = []
  for (const s of tx.sounds) {
    const all = CLIPS.filter((c) => c.kind === s.kind)
    const fresh = all.length > 1 ? all.filter((c) => c.id !== last.get(s.kind)) : all
    const clip = fresh[Math.min(fresh.length - 1, Math.floor(rnd() * fresh.length))]
    const buffer = clip && (await clipBuffer(clip.id))
    if (!buffer) return null
    last.set(s.kind, clip.id)
    out.push({ ...s, clip, buffer })
  }
  return out
}

/** where a sound starts on the grid (ms), and how much of its front is skipped so that it still ends in time */
export function placed(s: { kind: SoundKind; at: number }, ms: number): { from: number; skip: number } {
  const from = LEADS.has(s.kind) ? s.at - ms : s.at
  return from < 0 ? { from: 0, skip: -from } : { from, skip: 0 }
}

export interface LayerHandle {
  /** follow the listener's volume (0 to 100) */
  volume: (v: number) => void
  stop: () => void
}

declare global {
  interface Window {
    /** the sounds, gate edges and beat errors of recent transitions, for tests */
    __hibiqMixEvents?: { at: number; type: string; [k: string]: unknown }[]
  }
}
export function logMix(type: string, extra: Record<string, unknown> = {}) {
  const log = (window.__hibiqMixEvents ??= [])
  log.push({ at: Math.round(performance.now()), type, ...extra })
  if (log.length > 800) log.splice(0, log.length - 800)
}

/** can a sound be heard right now? */
export const awake = (c: BaseAudioContext | null = ctx) => !!c && c.state === 'running'

/** schedule the sounds with grid zero at `zeroPerf` (performance.now ms); null when none can be heard */
export function playLayers(sounds: Loaded[], o: { zeroPerf: number; volume: number }, c: BaseAudioContext | null = context()): LayerHandle | null {
  if (!sounds.length || o.volume <= 0 || !c || !awake(c)) return null
  const master = c.createGain()
  master.gain.value = o.volume / 100
  master.connect(c.destination)
  const sources: AudioBufferSourceNode[] = []
  for (const s of sounds) {
    const p = placed(s, s.buffer.duration * 1000)
    const late = Math.max(0, performance.now() - (o.zeroPerf + p.from))
    const skip = (p.skip + (LEADS.has(s.kind) ? late : 0)) / 1000
    if (skip >= s.buffer.duration) continue
    const when = c.currentTime + Math.max(0, o.zeroPerf + p.from - performance.now()) / 1000
    const src = c.createBufferSource()
    src.buffer = s.buffer
    const g = c.createGain()
    g.gain.setValueAtTime(0, when)
    g.gain.linearRampToValueAtTime(LEVEL[s.kind], when + 0.004)
    src.connect(g).connect(master)
    src.start(when, skip)
    sources.push(src)
    logMix('sound', { kind: s.kind, clip: s.clip.id, t: Math.round(p.from), ends: Math.round(p.from + s.buffer.duration * 1000 - p.skip) })
  }
  let stopped = false
  return {
    volume: (v) => {
      if (!stopped) master.gain.setTargetAtTime(v / 100, c.currentTime, 0.03)
    },
    stop: () => {
      if (stopped) return
      stopped = true
      master.gain.setTargetAtTime(0, c.currentTime, 0.015)
      for (const s of sources) s.stop(c.currentTime + 0.1)
      setTimeout(() => master.disconnect(), 200)
      logMix('layers-stop')
    },
  }
}
