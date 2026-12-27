/**
 * Listen-together sync, the pure part (no network, no DOM), shared by the room and its tests.
 *
 *  - OffsetEstimator: NTP-style clock offset to the host from ping round trips. Keeps the last
 *    samples, trusts the lowest-RTT half and takes their median, so one slow or lopsided round
 *    trip cannot move it.
 *  - Timeline: the room's song position, anchored in host time. A start in the future is a
 *    scheduled start: everyone holds at `pos` until host time reaches `at`, then plays.
 *  - Follower: keeps one player on the timeline without ever pausing for drift. Small drift is
 *    absorbed by nudging playbackRate (0.97 to 1.03) where the player allows it, or by a rare
 *    micro-seek where it does not; only drift past HARD_MS gets a hard seek.
 */

export const HARD_MS = 1000 // hard seek past this
const RATE_MAX = 0.03 // playbackRate stays within 1 +- this
const STEP = 0.05 // the smallest rate step a 'steps' player takes
const RATE_WINDOW_MS = 2500 // a rate nudge aims to close the gap over about this long
const DEADBAND_MS = 12 // below this the rate goes back to 1
const REENGAGE_MS = 30 // ...and comes back on above this
const MICRO_MS = 160 // players without rate control: seek when off by more than this, steadily
const MICRO_TICKS = 4 // ...for this many ticks in a row
const SEEK_COOLDOWN_MS = 2500
const PLAY_COOLDOWN_MS = 900
const ALIGN_MS = 150 // right after the room jumps, line up with one seek when off by more than this

/* ---------------- clock offset ---------------- */

export interface Sample {
  offset: number // host - local, ms
  rtt: number
}

export class OffsetEstimator {
  private samples: Sample[] = []
  private readonly keep: number
  constructor(keep = 16) {
    this.keep = keep
  }
  /** a ping sent at local t0, answered with host time `host`, received at local t1 */
  add(t0: number, host: number, t1: number) {
    const rtt = t1 - t0
    if (!(rtt >= 0) || rtt > 10_000) return
    this.samples = [...this.samples, { offset: host - (t0 + t1) / 2, rtt }].slice(-this.keep)
  }
  get count() {
    return this.samples.length
  }
  get ready() {
    return this.samples.length >= 3
  }
  /** median offset of the lowest-RTT half (at least 3 samples when there are 3) */
  get offset(): number {
    if (!this.samples.length) return 0
    const best = [...this.samples].sort((a, b) => a.rtt - b.rtt).slice(0, Math.max(Math.min(3, this.samples.length), Math.ceil(this.samples.length / 2)))
    const o = best.map((s) => s.offset).sort((a, b) => a - b)
    const m = o.length >> 1
    return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
  }
  get rtt(): number {
    if (!this.samples.length) return 0
    return Math.min(...this.samples.map((s) => s.rtt))
  }
  reset() {
    this.samples = []
  }
}

/* ---------------- timeline ---------------- */

export interface Timeline {
  seq: number // bumps on every deliberate change (track, play, pause, seek)
  pos: number // ms into the song at host time `at`
  at: number // host epoch ms
  playing: boolean
}

/** where the room is at host time `hostNow`; `startsIn` > 0 while a scheduled start is pending */
export function targetAt(tl: Timeline, hostNow: number): { pos: number; playing: boolean; startsIn: number } {
  if (!tl.playing) return { pos: tl.pos, playing: false, startsIn: 0 }
  const dt = hostNow - tl.at
  if (dt < 0) return { pos: tl.pos, playing: false, startsIn: -dt }
  return { pos: tl.pos + dt, playing: true, startsIn: 0 }
}

/* ---------------- follower ---------------- */

export interface Caps {
  /**
   * fine: takes any playbackRate (audio element, HibiQ's own clock).
   * steps: only coarse rates near 1 (YouTube's player rounds to 0.05 steps: 0.95, 1, 1.05), so
   * drift is closed with short pulses at the nearest step.
   * none: no rate control (the Windows media controls); rare micro-seeks instead.
   */
  rate: 'fine' | 'steps' | 'none'
  /** first guess at how long a seek takes on this player; learned from then on */
  seekLead?: number
  /** how long play() takes to make sound; scheduled starts call it this much early */
  startLead?: number
}
export interface Local {
  pos: number
  playing: boolean
  buffering: boolean
}
export type Action = { kind: 'seek'; ms: number } | { kind: 'rate'; rate: number } | { kind: 'play' } | { kind: 'pause' }

export interface FollowStats {
  hardSeeks: number
  microSeeks: number
  plays: number
  pauses: number
  rateChanges: number
  alignSeeks: number // seeks right after the room itself jumped (new song, seek, loop)
}

/**
 * One follower per local player. Call step() a few times a second with the target and the
 * player's state; apply the actions it returns. It learns how long the player takes to seek
 * (seekLead) from where seeks actually land, so later seeks aim ahead by that much.
 */
export class Follower {
  caps: Caps
  rate = 1
  drift = 0 // smoothed local - target, ms
  seekLead = 120 // ms to aim ahead when seeking a playing player
  stats: FollowStats = { hardSeeks: 0, microSeeks: 0, plays: 0, pauses: 0, rateChanges: 0, alignSeeks: 0 }
  private lastSeek = -Infinity
  private lastPlay = -Infinity
  private off = 0 // consecutive ticks outside MICRO_MS
  private rateOn = false
  private checkLead = false
  private primed = false
  private jumpAt = -Infinity
  private aligns = 0
  constructor(caps: Caps) {
    this.caps = caps
    this.seekLead = caps.seekLead ?? 120
  }

  reset() {
    this.drift = 0
    this.primed = false
    this.off = 0
    this.rateOn = false
  }

  /**
   * The room's timeline jumped (a new song, a seek, a loop). The music skips here anyway, so a
   * follower that is off by more than ALIGN_MS lines up with one seek now instead of speeding up
   * for seconds. Applies to the next readings within 3 s.
   */
  jumped(now: number) {
    this.reset()
    this.jumpAt = now
    this.aligns = 0
  }

  step(now: number, local: Local, target: { pos: number; playing: boolean; startsIn: number }): Action[] {
    const out: Action[] = []
    const setRate = (r: number) => {
      const v = Math.round(r * 1000) / 1000
      if (v !== this.rate) {
        this.rate = v
        this.stats.rateChanges++
        out.push({ kind: 'rate', rate: v })
      }
    }
    // YouTube's player gives no time for a moment after a song change: "not a number" would stay in the drift for good
    const raw = Number.isFinite(local.pos) ? local.pos - target.pos : 0
    // smooth noisy position reports, but let big jumps through at once
    this.drift = !this.primed || Math.abs(raw - this.drift) > 400 ? raw : this.drift * 0.55 + raw * 0.45
    this.primed = true

    // a scheduled start is about to come: start now so the sound lands on time
    if (!target.playing && target.startsIn > 0 && target.startsIn <= (this.caps.startLead ?? 0)) {
      setRate(1)
      if (!local.playing && now - this.lastPlay > PLAY_COOLDOWN_MS) {
        this.lastPlay = now
        out.push({ kind: 'play' })
      }
      return out
    }
    // the room is paused, or waiting for a scheduled start: hold at the position
    if (!target.playing) {
      setRate(1)
      if (local.playing) {
        this.stats.pauses++
        out.push({ kind: 'pause' })
      }
      if (Math.abs(raw) > (target.startsIn > 0 ? 40 : 250) && now - this.lastSeek > 300) {
        this.lastSeek = now
        this.reset()
        out.push({ kind: 'seek', ms: Math.max(0, target.pos) })
      }
      return out
    }
    // a buffering player is catching up on its own; judge it when it plays again
    if (local.buffering) return out

    if (!local.playing) {
      if (now - this.lastPlay > PLAY_COOLDOWN_MS) {
        this.lastPlay = now
        this.stats.plays++
        if (Math.abs(raw) > 250) {
          out.push({ kind: 'seek', ms: target.pos + this.seekLead })
          this.lastSeek = now
          this.checkLead = true
        }
        out.push({ kind: 'play' })
      }
      return out
    }

    // the first reading after a seek tells how far ahead the next seek should aim
    if (this.checkLead && now - this.lastSeek > 600) {
      this.checkLead = false
      if (Math.abs(raw) < 400) this.seekLead = Math.max(0, Math.min(800, this.seekLead - raw * 0.7))
    }

    const d = this.drift
    if (now - this.jumpAt < 3000 && this.aligns < 2 && Math.abs(raw) > ALIGN_MS && now - this.lastSeek > 600) {
      this.aligns++ // a second try if the first landed off (the seek lead is learned from it)
      this.lastSeek = now
      this.stats.alignSeeks++
      this.checkLead = true
      setRate(1)
      this.reset()
      out.push({ kind: 'seek', ms: target.pos + this.seekLead })
      return out
    }
    if (Math.abs(d) > HARD_MS && now - this.lastSeek > SEEK_COOLDOWN_MS) {
      this.lastSeek = now
      this.stats.hardSeeks++
      this.checkLead = true
      setRate(1)
      this.reset()
      out.push({ kind: 'seek', ms: target.pos + this.seekLead })
      return out
    }
    if (this.caps.rate !== 'none') {
      const ad = Math.abs(d)
      if (this.rateOn ? ad < DEADBAND_MS : ad < REENGAGE_MS) {
        this.rateOn = false
        setRate(1)
      } else {
        this.rateOn = true
        if (this.caps.rate === 'steps') setRate(d > 0 ? 1 - STEP : 1 + STEP)
        else setRate(1 - Math.max(-RATE_MAX, Math.min(RATE_MAX, d / RATE_WINDOW_MS)))
      }
      return out
    }
    // no rate control: a micro-seek once the drift has been steadily too big
    this.off = Math.abs(d) > MICRO_MS ? this.off + 1 : 0
    if (this.off >= MICRO_TICKS && now - this.lastSeek > SEEK_COOLDOWN_MS) {
      this.lastSeek = now
      this.stats.microSeeks++
      this.checkLead = true
      this.reset()
      out.push({ kind: 'seek', ms: target.pos + this.seekLead })
    }
    return out
  }
}

/**
 * Host side: did the person at the host's player do something (seek, pause, play) that the
 * room should adopt? Compares two readings `dt` ms apart, given the rate the player ran at.
 */
export function manualChange(prev: Local, cur: Local, dt: number, rate: number): 'seek' | 'play' | 'pause' | null {
  if (cur.buffering || prev.buffering) return null
  if (prev.playing !== cur.playing) return cur.playing ? 'play' : 'pause'
  const expected = prev.pos + (cur.playing ? dt * rate : 0)
  return Math.abs(cur.pos - expected) > 1500 ? 'seek' : null
}
