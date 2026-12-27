/**
 * Runs one planned transition (core/djplan) on two players: moves their volumes, makes the beat-roll
 * jumps and reports the hand-off and the end. Every value comes from the clock, never from a count
 * of ticks, so a late tick cannot push the stutter off the beat. When ticks come so late that the
 * stutter would turn to random drop-outs (a throttled window), the gates and rolls are dropped and
 * the song simply plays on to the hand-off.
 */
import { ROLL_LEAD, gatedOff, inGain, outGain, type TxPlan } from './djplan'
import { logMix } from './mixLayers'

export interface RunDeck {
  setVolume: (v: number) => void
  seekTo: (sec: number, allow: boolean) => void
  getCurrentTime: () => number
}
/** how often the volumes are brought up to date (ms) */
export const TICK = 15
/** a tick this late during the stutter means the timers are throttled */
const LATE = 200
/** the incoming song is set to its entry this long before it is heard */
const CUE = 400

/**
 * Where grid zero lies: the outgoing song's next real beat when the beat feed hears one at this
 * tempo, else right now. `period` is in seconds, `lastOnset` and `now` in performance.now ms.
 */
export function gridZero(now: number, beat: number, feed: { period: number; lastOnset: number }): { zero: number; known: boolean } {
  const p = feed.period * 1000
  const fits = beat > 0 && p > 0 && now - feed.lastOnset < 1500 && [0.5, 1, 2].some((k) => Math.abs((p * k) / beat - 1) < 0.04)
  if (!fits) return { zero: now, known: false }
  const since = (now - feed.lastOnset) % beat
  return { zero: now + (since ? beat - since : 0), known: true }
}

export interface Run {
  stop: () => void
  /** the outgoing song ended early: go straight to the hand-off */
  land: () => void
}

export function runTransition(o: {
  out: RunDeck
  inc: RunDeck
  tx: TxPlan
  zero: number
  /** the listener's volume now, 0 to 100 */
  volume: () => number
  /** song position (s) a beat roll jumps back to; default: where the song is at grid zero */
  anchor?: number
  /** put the incoming song here (s) just before it is heard */
  cue?: number
  onHand: () => void
  onEnd: () => void
}): Run {
  const { out, inc, tx } = o
  let zero = o.zero
  let last = performance.now()
  let plain = false
  let handed = false
  let cued = o.cue === undefined
  let anchor = o.anchor
  let rolled = 0
  let gated = false
  let outV = -1
  let inV = -1
  const step = () => {
    const now = performance.now()
    const t = now - zero
    if (!plain && now - last > LATE && t > 0 && t - (now - last) < tx.tail && (tx.gates.length || tx.rolls.length)) {
      plain = true
      logMix('stutter-dropped', { late: Math.round(now - last) })
    }
    last = now
    if (t >= 0 && anchor === undefined) anchor = out.getCurrentTime()
    while (rolled < tx.rolls.length && t >= tx.rolls[rolled].at - ROLL_LEAD) {
      const r = tx.rolls[rolled++]
      if (plain || t - r.at > 80 - ROLL_LEAD) continue
      out.seekTo(anchor!, true)
      logMix('roll', { t: Math.round(t), lands: Math.round(r.at), beat: +(r.at / tx.beat).toFixed(2) })
    }
    if (!cued && t >= tx.tail - CUE) {
      cued = true
      inc.seekTo(o.cue!, true)
    }
    const v = o.volume()
    const off = !plain && t >= 0 && gatedOff(tx, t)
    if (off !== gated) {
      gated = off
      if (t < tx.tail) logMix('gate', { t: Math.round(t), on: !off })
    }
    const a = Math.round(v * outGain(tx, t, plain))
    const b = Math.round(v * inGain(tx, t))
    if (a !== outV) out.setVolume((outV = a))
    if (b !== inV) inc.setVolume((inV = b))
    if (t >= tx.hand && !handed) {
      handed = true
      o.onHand()
    }
    if (t >= tx.total) {
      clearInterval(timer)
      o.onEnd()
    }
  }
  const timer = setInterval(step, TICK)
  return {
    stop: () => clearInterval(timer),
    land: () => {
      if (!handed) zero = Math.min(zero, performance.now() - (tx.tail || tx.hand))
    },
  }
}
