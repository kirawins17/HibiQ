/**
 * Playback clock. Sources report (position, playing, at) anchors; the clock interpolates between
 * them at frame rate. Small disagreements are slewed out over SLEW_MS so lyrics never jump; big
 * ones (seek, track change) snap.
 */
export const SNAP_MS = 750
export const SLEW_MS = 400

type Now = () => number

export class Clock {
  private anchorPos = 0
  private anchorAt = 0
  private playing = false
  private rate = 1 // listen-together nudges it a few percent; 1 otherwise
  private err = 0 // predicted - reported at the last anchor, decays to 0
  private errAt = 0
  private readonly nowFn: Now
  /** user offset for the current track, ms (+ = lyrics later) */
  offset = 0
  /** last measured |drift| between prediction and report, for diagnostics */
  lastDrift = 0

  constructor(nowFn: Now = () => performance.now()) {
    this.nowFn = nowFn
    this.anchorAt = nowFn()
  }

  private raw(at: number) {
    return this.anchorPos + (this.playing ? (at - this.anchorAt) * this.rate : 0)
  }

  /** Position without user offset, with slew applied. */
  position(at = this.nowFn()) {
    const k = Math.min(1, (at - this.errAt) / SLEW_MS)
    return this.raw(at) + this.err * (1 - k)
  }

  /** Lyric time: position minus offset (positive offset delays lyrics). */
  now(at = this.nowFn()) {
    return this.position(at) - this.offset
  }

  isPlaying() {
    return this.playing
  }

  /** run HibiQ's own clock (demo, lyrics-only files) slightly fast or slow, for room sync */
  setRate(r: number, at = this.nowFn()) {
    if (r === this.rate) return
    this.anchorPos = this.raw(at)
    this.anchorAt = at
    this.rate = r
  }
  getRate() {
    return this.rate
  }

  sync(posMs: number, playing: boolean, at = this.nowFn(), hard = false) {
    // a player that is not ready yet can report NaN: ignore that report rather than poison the clock
    if (!Number.isFinite(posMs)) return
    const predicted = this.position(at)
    const drift = predicted - posMs
    this.lastDrift = Math.abs(drift)
    const snap = hard || Math.abs(drift) >= SNAP_MS || playing !== this.playing
    this.anchorPos = posMs
    this.anchorAt = at
    this.playing = playing
    if (snap) {
      this.err = 0
    } else {
      this.err = drift
      this.errAt = at
    }
  }
}

export const clock = new Clock()
