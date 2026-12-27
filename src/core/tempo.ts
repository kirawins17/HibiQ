/**
 * How fast a song is, and its key, for DJMIZ. Deezer lists a BPM for some songs; for the rest
 * the official 30 second preview (Deezer or iTunes, both open to web pages) is decoded here and its
 * beat counted. The same preview gives the key, and how much energy it has, so songs that sit well
 * together can be put together. Only the numbers are kept, on this PC. YouTube's own audio is never read: its player does not allow it.
 */
import { deezerBpm, jsonp } from './automix'
import { normBracketed, readJson } from './util'
import type { Key } from './djplan'

const KEY = 'hibiq.tempo'
const MISS_TTL = 7 * 24 * 3600_000
type Saved = Record<string, { b: number; t: number }>
const norm = normBracketed
const lead = (a: string) => a.split(/,|&| x | feat/i)[0].trim()
const read = () => readJson<Saved>(KEY, {})
function save(k: string, b: number) {
  const all = read()
  all[k] = { b, t: Date.now() }
  const keys = Object.keys(all)
  if (keys.length > 1500) delete all[keys[0]]
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* full: counted again next time */
  }
}

/** beats per minute from mono samples, 0 when there is no steady beat */
export function beatsPerMinute(x: Float32Array, rate: number): number {
  const hop = Math.round(rate / 100) // 10 ms frames
  const frames = Math.floor(x.length / hop)
  if (frames < 600) return 0
  // onsets: how much louder each frame got, in the bass (kick) and overall (snare, hats)
  const onset = new Float32Array(frames)
  const k = 1 - Math.exp((-2 * Math.PI * 160) / rate)
  let lp = 0
  let pb = 0
  let pf = 0
  for (let f = 0; f < frames; f++) {
    let bass = 0
    let full = 0
    for (let i = f * hop; i < (f + 1) * hop; i++) {
      lp += k * (x[i] - lp)
      bass += lp * lp
      const hi = x[i] - lp
      full += hi * hi
    }
    const b = Math.log1p(3000 * (bass / hop))
    const a = Math.log1p(3000 * (full / hop))
    onset[f] = Math.max(0, b - pb) + 0.7 * Math.max(0, a - pf)
    pb = b
    pf = a
  }
  // take away the local average, so loud passages do not outweigh the beat
  const flat = new Float32Array(frames)
  for (let f = 0; f < frames; f++) {
    let s = 0
    let n = 0
    for (let j = Math.max(0, f - 40); j < Math.min(frames, f + 40); j++, n++) s += onset[j]
    flat[f] = Math.max(0, onset[f] - s / n)
  }
  const top = 100 * 60 * 4 / 55 + 4
  const ac = new Float32Array(Math.ceil(top) + 2)
  for (let lag = 20; lag < ac.length; lag++) {
    let s = 0
    for (let f = 0; f + lag < frames; f++) s += flat[f] * flat[f + lag]
    ac[lag] = s / (frames - lag)
  }
  let zero = 0
  for (let f = 0; f < frames; f++) zero += flat[f] * flat[f]
  zero /= frames
  if (!zero) return 0
  const at = (lag: number) => {
    const i = Math.floor(lag)
    return i + 1 < ac.length ? ac[i] + (ac[i + 1] - ac[i]) * (lag - i) : 0
  }
  let best = 0
  let score = 0
  for (let bpm = 62; bpm <= 190; bpm += 0.25) {
    const beat = 6000 / bpm // frames per beat
    const s = (at(beat) + 0.8 * at(beat * 2) + 0.5 * at(beat * 3) + 0.9 * at(beat * 4)) * Math.exp(-0.5 * (Math.log2(bpm / 118) / 0.75) ** 2)
    if (s > score) {
      score = s
      best = bpm
    }
  }
  // counting every third half-beat reads a song at two thirds of its speed: when the faster beat is
  // nearly as strong as the one found, the faster one is the real one
  const slow = at(6000 / best)
  if (best * 1.5 <= 190 && at(4000 / best) > 0.7 * slow && at(8000 / best) > 0.75 * slow) best *= 1.5
  return score / zero < 0.12 ? 0 : Math.round(best * 10) / 10
}

/* ---------------- key ---------------- */

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
function corr(a: number[], b: number[]) {
  const ma = a.reduce((x, y) => x + y, 0) / a.length
  const mb = b.reduce((x, y) => x + y, 0) / b.length
  let n = 0
  let da = 0
  let db = 0
  for (let i = 0; i < a.length; i++) {
    n += (a[i] - ma) * (b[i] - mb)
    da += (a[i] - ma) ** 2
    db += (b[i] - mb) ** 2
  }
  return da && db ? n / Math.sqrt(da * db) : 0
}

/**
 * The key of mono samples, by matching their pitch-class profile (Goertzel filters on every note
 * from C3 to B5, Hann-windowed frames every quarter second) against the Krumhansl-Kessler key
 * profiles. Null when no key stands out.
 */
export function keyOf(x: Float32Array, rate: number): Key | null {
  const N = 4096
  const hop = Math.round(rate / 4)
  if (x.length < N * 4) return null
  const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)))
  const coefs = Array.from({ length: 36 }, (_, k) => 2 * Math.cos((2 * Math.PI * 440 * Math.pow(2, (48 + k - 69) / 12)) / rate))
  const pcp = new Array<number>(12).fill(0)
  for (let s = 0; s + N <= x.length; s += hop) {
    let e = 0
    for (let i = 0; i < N; i += 8) e += x[s + i] * x[s + i]
    if (e < 1e-4) continue // silence says nothing
    const frame = new Array<number>(12).fill(0)
    for (let k = 0; k < 36; k++) {
      const c = coefs[k]
      let s1 = 0
      let s2 = 0
      for (let i = 0; i < N; i++) {
        const s0 = x[s + i] * win[i] + c * s1 - s2
        s2 = s1
        s1 = s0
      }
      frame[(48 + k) % 12] += Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2))
    }
    const top = Math.max(...frame)
    if (top > 0) frame.forEach((v, i) => (pcp[i] += v / top))
  }
  let best: Key | null = null
  let score = -1
  for (let pc = 0; pc < 12; pc++) {
    const rot = pcp.map((_, i) => pcp[(i + pc) % 12])
    const ma = corr(rot, MAJOR)
    const mi = corr(rot, MINOR)
    if (ma > score) (score = ma), (best = { pc, minor: false })
    if (mi > score) (score = mi), (best = { pc, minor: true })
  }
  return score >= 0.55 ? best : null
}

const KEY_KEY = 'hibiq.key'
const keys = () => readJson<Record<string, Key | 0>>(KEY_KEY, {})
function saveKey(k: string, v: Key | null) {
  const all = keys()
  all[k] = v ?? 0
  const ks = Object.keys(all)
  if (ks.length > 1500) delete all[ks[0]]
  try {
    localStorage.setItem(KEY_KEY, JSON.stringify(all))
  } catch {
    /* full */
  }
}

/* ---------------- energy ---------------- */

/** how hard mono samples push, 0 to 1: how loud they are and how much of that is bright and restless */
export function energyIn(x: Float32Array, rate: number): number {
  const hop = Math.round(rate / 20)
  let sum = 0
  let high = 0
  let moves = 0
  let was = 0
  const n = Math.floor(x.length / hop)
  if (n < 20) return 0
  for (let f = 0; f < n; f++) {
    let e = 0
    for (let i = f * hop + 1; i < (f + 1) * hop; i++) {
      e += x[i] * x[i]
      high += (x[i] - x[i - 1]) ** 2
    }
    const db = 10 * Math.log10(e / hop + 1e-9)
    if (f) moves += Math.min(12, Math.abs(db - was))
    was = db
    sum += e
  }
  const loud = Math.min(1, Math.max(0, (10 * Math.log10(sum / (n * hop) + 1e-9) + 26) / 18))
  const bright = Math.min(1, Math.sqrt(high / (sum + 1e-9)) / 0.5)
  const busy = Math.min(1, moves / n / 4)
  return Math.round((0.55 * loud + 0.2 * bright + 0.25 * busy) * 100) / 100
}
const ENERGY_KEY = 'hibiq.energy'
const energies = () => readJson<Record<string, number>>(ENERGY_KEY, {})
function saveEnergy(k: string, v: number) {
  const all = energies()
  all[k] = v
  const ks = Object.keys(all)
  if (ks.length > 1500) delete all[ks[0]]
  try {
    localStorage.setItem(ENERGY_KEY, JSON.stringify(all))
  } catch {
    /* full */
  }
}
const heardAll = (k: string) => k in keys() && k in energies()

async function fromPreview(url: string, k: string): Promise<number> {
  const r = await fetch(url)
  if (!r.ok) return 0
  const audio = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await r.arrayBuffer())
  const x = audio.getChannelData(0)
  if (!(k in keys())) saveKey(k, keyOf(x, audio.sampleRate))
  saveEnergy(k, energyIn(x, audio.sampleRate))
  return beatsPerMinute(x, audio.sampleRate)
}

interface Dz { id: number; title: string; artist: { name: string }; preview?: string }
const going = new Map<string, Promise<number>>()

/** the song's BPM, or 0 when nobody knows; remembered, so each song is looked up once */
export function bpmFor(title: string, artist: string): Promise<number> {
  const k = `${norm(lead(artist))}|${norm(title)}`
  const hit = read()[k]
  if (hit && (hit.b || Date.now() - hit.t < MISS_TTL)) return Promise.resolve(hit.b)
  const busy = going.get(k)
  if (busy) return busy
  const job = (async () => {
    const same = (t: string, a: string) => norm(t) === norm(title) && norm(a).includes(norm(lead(artist)).split(' ')[0])
    const dz = await jsonp<{ data?: Dz[] }>(`https://api.deezer.com/search?q=${encodeURIComponent(`${lead(artist)} ${title}`)}&limit=8`).catch(() => null)
    const mine = (dz?.data ?? []).filter((t) => same(t.title, t.artist.name))
    for (const t of mine.slice(0, 2)) {
      const b = await deezerBpm(t.id)
      if (b > 40) {
        // the BPM is listed; the key and energy still come from the preview, in the background
        if (mine[0].preview && !heardAll(k)) void fromPreview(mine[0].preview, k).catch(() => 0)
        return b
      }
    }
    if (mine[0]?.preview) {
      const b = await fromPreview(mine[0].preview, k).catch(() => 0)
      if (b) return b
    }
    const it = await fetch(`https://itunes.apple.com/search?${new URLSearchParams({ term: `${lead(artist)} ${title}`, entity: 'song', limit: '6' })}`).then((r) => r.json() as Promise<{ results?: { trackName?: string; artistName?: string; previewUrl?: string }[] }>).catch(() => null)
    const hit2 = it?.results?.find((x) => x.previewUrl && same(x.trackName ?? '', x.artistName ?? ''))
    return hit2?.previewUrl ? await fromPreview(hit2.previewUrl, k).catch(() => 0) : 0
  })().then((b) => (save(k, b), b)).finally(() => going.delete(k))
  going.set(k, job)
  return job
}

/** the song's key when its preview has been heard (see bpmFor), else null; waits for a lookup under way */
export async function keyFor(title: string, artist: string): Promise<Key | null> {
  const k = `${norm(lead(artist))}|${norm(title)}`
  await going.get(k)?.catch(() => 0)
  return keys()[k] || null
}
/** the song's energy, 0 to 1, when its preview has been heard, else null */
export async function energyFor(title: string, artist: string): Promise<number | null> {
  const k = `${norm(lead(artist))}|${norm(title)}`
  await going.get(k)?.catch(() => 0)
  return energies()[k] ?? null
}
