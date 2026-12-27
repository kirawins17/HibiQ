/**
 * A deterministic simulation of a listen-together room, used by sync.test.ts to compare the old
 * room sync (HibiQ 3.4) with the new one under the same network and the same players.
 *
 * Time is simulated (50 ms ticks), so 30 minutes run in a second or two. Each device has its own
 * wall clock (skewed by up to 2 s), its own audio clock rate (a few hundred ppm off), a player with
 * realistic seek and start delays and noisy position reports, and a link with 50 to 300 ms one-way
 * latency, jitter and packet loss. Data channels are reliable and ordered, so a lost packet shows up
 * as a retransmit delay that also holds back the packets behind it.
 */
import { rng } from './util'
import { Follower, OffsetEstimator, manualChange, targetAt, type Action, type Local, type Timeline } from './sync'

export { rng }

/* ---------------- players ---------------- */

export interface PlayerModel {
  rate: 'fine' | 'steps' | 'none'
  seekMs: [number, number] // how long a seek takes (it lands where asked, then plays on), min..max
  startMs: number // play() to sound
  noise: number // +- ms on reported position
  ppm: number // audio clock error
}
export const YOUTUBE: PlayerModel = { rate: 'steps', seekMs: [180, 420], startMs: 150, noise: 15, ppm: 0 }
export const AUDIO: PlayerModel = { rate: 'fine', seekMs: [20, 60], startMs: 30, noise: 4, ppm: 0 }

class SimPlayer {
  pos = 0 // true position, ms
  playing = false
  rate = 1
  frozenUntil = -1 // seeking / starting / buffering: position does not move
  bufferingUntil = -1
  private pendingPlay = -1
  readonly m: PlayerModel
  private readonly r: () => number
  private readonly drift: number
  constructor(m: PlayerModel, r: () => number, ppm: number) {
    this.m = m
    this.r = r
    this.drift = 1 + ppm / 1e6
  }
  advance(t: number, dt: number) {
    if (this.pendingPlay >= 0 && t >= this.pendingPlay) {
      this.pendingPlay = -1
      this.playing = true
    }
    if (this.playing && t >= this.frozenUntil && t >= this.bufferingUntil) this.pos += dt * this.rate * this.drift
  }
  report(t: number): Local {
    const n = (this.r() * 2 - 1) * this.m.noise
    return { pos: this.pos + n, playing: this.playing || this.pendingPlay >= 0, buffering: t < this.bufferingUntil || t < this.frozenUntil }
  }
  apply(t: number, a: Action) {
    if (a.kind === 'rate') this.rate = this.m.rate === 'fine' ? a.rate : this.m.rate === 'steps' ? Math.round(a.rate * 20) / 20 : 1
    else if (a.kind === 'pause') {
      this.playing = false
      this.pendingPlay = -1
    } else if (a.kind === 'play') {
      if (!this.playing) this.pendingPlay = t + this.m.startMs
    } else {
      const [lo, hi] = this.m.seekMs
      this.pos = a.ms
      this.frozenUntil = t + lo + this.r() * (hi - lo)
    }
  }
  stall(t: number, ms: number) {
    this.bufferingUntil = t + ms
  }
}

/* ---------------- network ---------------- */

interface Packet<T> {
  at: number
  m: T
}
class Link<T> {
  private q: Packet<T>[] = []
  private last = 0
  down: [number, number][] = [] // outage windows (packets wait, then flow: reliable channel)
  private readonly base: number
  private readonly r: () => number
  private readonly loss: number
  constructor(base: number, r: () => number, loss: number) {
    this.base = base
    this.r = r
    this.loss = loss
  }
  send(t: number, m: T) {
    let at = t + this.base + -Math.log(1 - this.r()) * 18 // exponential jitter, mean 18 ms
    while (this.r() < this.loss) at += 220 + this.r() * 120 // retransmits
    for (const [a, b] of this.down) if (at >= a && t < b) at = Math.max(at, b + this.base)
    at = Math.max(at, this.last) // ordered
    this.last = at
    this.q.push({ at, m })
  }
  take(t: number): T[] {
    const out: T[] = []
    while (this.q.length && this.q[0].at <= t) out.push(this.q.shift()!.m)
    return out
  }
  clear() {
    this.q = []
  }
}

/* ---------------- scenario ---------------- */

export interface Scenario {
  minutes: number
  seed: number
  latency: [number, number] // one-way base latency range, ms
  loss: number
  /** player model for the host and each member */
  players: PlayerModel[]
  /** member index (1-based device index) -> events */
  stalls?: { device: number; atMin: number; ms: number }[]
  blips?: { device: number; atMin: number; ms: number }[] // link outage, channel survives
  rejoins?: { device: number; atMin: number; ms: number }[] // connection lost, member rejoins after ms
  lateJoin?: { device: number; atMin: number }[]
  trackMs?: number // new tracks every this long (new algorithm only)
  hostSeeks?: number[] // minutes at which the host person seeks
}

export interface Result {
  samples: number
  p50: number
  p95: number
  p99: number
  max: number
  within200: number // share of samples where everyone is within +-100 ms of each other
  pauses: number // pauses issued by sync while the room was playing
  hardSeeks: number
  microSeeks: number
  alignSeeks: number
  recoveries: { what: string; ms: number | null }[] // time until back within +-100 ms
}

type HostMsg = { t: 'state'; pos: number; playing: boolean; at: number } | { t: 'tl'; tl: Timeline; track: number } | { t: 'pong'; t0: number; host: number }
type MemberMsg = { t: 'ping'; t0: number }

interface Device {
  player: SimPlayer
  skew: number // wall clock = true + skew
  joined: boolean
  up: Link<MemberMsg> // to host
  down: Link<HostMsg> // from host
  // old
  offset: number
  bestRtt: number
  lastSeek: number
  state: { pos: number; playing: boolean; at: number } | null
  // new
  est: OffsetEstimator
  follower: Follower
  tl: Timeline | null
  nextPing: number
  pings: number
  track: number
}

const pct = (a: number[], p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0)

export function simulate(sc: Scenario, algo: 'old' | 'new'): Result {
  const r = rng(sc.seed)
  const TICK = 50
  const END = sc.minutes * 60_000
  const devs: Device[] = sc.players.map((m, i) => {
    const lat = () => sc.latency[0] + r() * (sc.latency[1] - sc.latency[0])
    const ppm = i === 0 ? 0 : (r() * 2 - 1) * 400
    return {
      player: new SimPlayer(m, r, ppm),
      skew: i === 0 ? 0 : (r() * 2 - 1) * 2000,
      joined: i === 0 || !sc.lateJoin?.some((j) => j.device === i),
      up: new Link<MemberMsg>(lat(), r, sc.loss),
      down: new Link<HostMsg>(lat(), r, sc.loss),
      offset: 0,
      bestRtt: Infinity,
      lastSeek: -Infinity,
      state: null,
      est: new OffsetEstimator(),
      follower: new Follower({ rate: m.rate, seekLead: (m.seekMs[0] + m.seekMs[1]) / 2, startLead: m.startMs }),
      tl: null,
      nextPing: 0,
      pings: 0,
      track: 0,
    }
  })
  for (const b of sc.blips ?? []) {
    const d = devs[b.device]
    const a = b.atMin * 60_000
    d.up.down.push([a, a + b.ms])
    d.down.down.push([a, a + b.ms])
  }
  const host = devs[0]
  const wall = (d: Device, t: number) => t + d.skew
  let pauses = 0
  const spreads: number[] = []
  // per-event recovery tracking
  const pending: { what: string; from: number; device: number; done: number | null }[] = []

  // host starts playing at t=0
  host.player.apply(0, { kind: 'play' })
  let tl: Timeline = { seq: 1, pos: 0, at: 0, playing: true }
  let lastSentKey = ''
  let lastHeartbeat = -Infinity
  let lastStateSend = -Infinity
  let hostPrev: Local | null = null
  let hostPrevT = 0
  let nextTrackAt = sc.trackMs ?? Infinity
  let track = 0
  let hostActedAt = -Infinity

  const sendHost = (d: Device, t: number, m: HostMsg) => d.joined && d.down.send(t, m)
  const welcome = (d: Device, t: number) => {
    d.est.reset()
    d.follower.reset()
    d.bestRtt = Infinity
    d.nextPing = t
    d.pings = 0
    if (algo === 'old') sendHost(d, t, { t: 'state', pos: host.player.report(t).pos, playing: host.player.playing, at: wall(host, t) })
    else sendHost(d, t, { t: 'tl', tl, track })
  }

  for (let t = 0; t <= END; t += TICK) {
    // scheduled events
    for (const j of sc.lateJoin ?? []) if (Math.abs(t - j.atMin * 60_000) < TICK / 2) {
      const d = devs[j.device]
      d.joined = true
      pending.push({ what: `mid-song join (device ${j.device})`, from: t, device: j.device, done: null })
      welcome(d, t)
    }
    for (const s of sc.stalls ?? []) if (Math.abs(t - s.atMin * 60_000) < TICK / 2) {
      devs[s.device].player.stall(t, s.ms)
      pending.push({ what: `${s.ms} ms buffering (device ${s.device})`, from: t + s.ms, device: s.device, done: null })
    }
    for (const b of sc.blips ?? []) if (Math.abs(t - (b.atMin * 60_000 + b.ms)) < TICK / 2) pending.push({ what: `${b.ms} ms network blip (device ${b.device})`, from: t, device: b.device, done: null })
    for (const j of sc.rejoins ?? []) {
      const d = devs[j.device]
      const a = j.atMin * 60_000
      if (Math.abs(t - a) < TICK / 2) {
        d.joined = false
        d.up.clear()
        d.down.clear()
        d.state = null
        d.tl = null
      }
      if (Math.abs(t - (a + j.ms)) < TICK / 2) {
        // the old room never reconnects: the member saw "The room closed" and had to join again by hand
        if (algo === 'new') {
          d.joined = true
          welcome(d, t)
        }
        pending.push({ what: `reconnect after ${j.ms} ms (device ${j.device})`, from: t, device: j.device, done: null })
      }
    }
    for (const m of sc.hostSeeks ?? []) if (Math.abs(t - m * 60_000) < TICK / 2) {
      host.player.apply(t, { kind: 'seek', ms: host.player.pos + 45_000 })
      pending.push({ what: 'host seeks', from: t, device: -1, done: null })
    }

    // players advance
    for (const d of devs) d.player.advance(t, TICK)

    // host
    const hostWall = wall(host, t)
    if (algo === 'old') {
      // 3.4: share the host player's position, once a second when it changes and every 2 s regardless
      const rep = host.player.report(t)
      const key = `${rep.playing}|${Math.round(rep.pos / 1000)}`
      if ((t - lastStateSend >= 250 && key !== lastSentKey) || t - lastHeartbeat >= 2000) {
        lastSentKey = key
        lastStateSend = t
        if (t - lastHeartbeat >= 2000) lastHeartbeat = t
        for (const d of devs.slice(1)) sendHost(d, t, { t: 'state', pos: rep.pos, playing: rep.playing, at: hostWall })
      }
    } else if (t % 100 === 0) {
      // new: the host owns a timeline and its own player follows it; manual changes are adopted
      const rep = host.player.report(t)
      if (hostPrev) {
        const ch = t - hostActedAt > 1000 ? manualChange(hostPrev, rep, t - hostPrevT, host.follower.rate) : null
        if (ch) {
          tl = { seq: tl.seq + 1, pos: rep.pos, at: hostWall, playing: rep.playing }
          for (const d of devs.slice(1)) sendHost(d, t, { t: 'tl', tl, track })
          lastHeartbeat = t
        }
      }
      if (t >= nextTrackAt) {
        // next song: a scheduled start shortly ahead; everyone preloaded it already
        nextTrackAt += sc.trackMs!
        tl = { seq: tl.seq + 1, pos: 0, at: hostWall + 1000, playing: true }
        track++
        host.player.apply(t, { kind: 'pause' })
        host.player.apply(t, { kind: 'seek', ms: 0 })
        host.follower.reset()
        hostActedAt = t
        for (const d of devs.slice(1)) sendHost(d, t, { t: 'tl', tl, track })
        lastHeartbeat = t
      }
      if (t - lastHeartbeat >= 5000) {
        lastHeartbeat = t
        for (const d of devs.slice(1)) sendHost(d, t, { t: 'tl', tl, track })
      }
      const tgt = targetAt(tl, hostWall)
      for (const a of host.follower.step(t, host.player.report(t), tgt)) {
        if (a.kind !== 'rate') hostActedAt = t
        host.player.apply(t, a)
      }
      hostPrev = host.player.report(t)
      hostPrev.pos = host.player.pos
      hostPrevT = t
    }
    // host answers pings
    for (const d of devs.slice(1)) for (const m of d.up.take(t)) if (m.t === 'ping') sendHost(d, t, { t: 'pong', t0: m.t0, host: hostWall })

    // members
    for (const d of devs.slice(1)) {
      if (!d.joined) continue
      const now = wall(d, t)
      for (const m of d.down.take(t)) {
        if (m.t === 'state') d.state = m
        else if (m.t === 'tl') {
          if (m.track !== d.track) {
            // the next song (preloaded): load it, hold at its start
            d.track = m.track
            d.player.apply(t, { kind: 'pause' })
            d.player.apply(t, { kind: 'seek', ms: 0 })
          }
          if (!d.tl || m.tl.seq !== d.tl.seq) d.follower.jumped(t)
          d.tl = m.tl
        } else if (m.t === 'pong') {
          if (algo === 'old') {
            const rtt = now - m.t0
            if (rtt <= d.bestRtt * 1.5 || d.bestRtt === Infinity) {
              d.bestRtt = Math.min(d.bestRtt, rtt)
              d.offset = m.host + rtt / 2 - now
            }
          } else d.est.add(m.t0, m.host, now)
        }
      }
      // pings: old 5 at join then every 3 s; new 6 at join then every 2 s
      if (t >= d.nextPing) {
        d.up.send(t, { t: 'ping', t0: now })
        d.pings++
        const early = algo === 'old' ? d.pings < 5 : d.pings < 6
        d.nextPing = t + (early ? (algo === 'old' ? 150 : 100) : algo === 'old' ? 3000 : 2000)
      }
      if (algo === 'old') {
        if (t % 250 !== 0 || !d.state) continue
        const st = d.state
        const hostNow = now + d.offset
        const target = st.pos + (st.playing ? hostNow - st.at : 0)
        const rep = d.player.report(t)
        const drift = rep.pos - target
        if (st.playing !== rep.playing && t - d.lastSeek > 600) {
          d.lastSeek = t
          if (rep.playing) pauses++
          d.player.apply(t, { kind: rep.playing ? 'pause' : 'play' })
          continue
        }
        if (Math.abs(drift) > 300 && t - d.lastSeek > 1500) {
          d.lastSeek = t
          d.follower.stats.hardSeeks++
          d.player.apply(t, { kind: 'seek', ms: target + (st.playing ? 60 : 0) })
        }
      } else {
        if (t % 100 !== 0 || !d.tl || !d.est.ready) continue
        const tgt = targetAt(d.tl, now + d.est.offset)
        for (const a of d.follower.step(t, d.player.report(t), tgt)) {
          if (a.kind === 'pause' && tgt.playing) pauses++
          d.player.apply(t, a)
        }
      }
    }

    // measure once a second: spread of true positions among everyone playing the room
    if (t % 100 === 0) for (const p of pending) {
      if (p.done !== null || t < p.from) continue
      const ref = host.player.pos
      const live = devs.filter((d) => d.joined && d.player.playing)
      const ok = p.device < 0 ? live.length > 1 && live.every((d) => Math.abs(d.player.pos - ref) <= 100) : devs[p.device].joined && devs[p.device].player.playing && Math.abs(devs[p.device].player.pos - ref) <= 100
      if (ok) p.done = t - p.from
    }
    if (t % 1000 === 0 && t > 20_000) {
      const live = devs.filter((d) => d.joined && d.player.playing)
      if (live.length >= 2 && host.player.playing) {
        // true room position: where the host's timeline says, in true time
        const ps = live.map((d) => d.player.pos)
        const spread = Math.max(...ps) - Math.min(...ps)
        const settling = pending.some((p) => p.done === null && t - p.from < 3000)
        if (!settling && t % (sc.trackMs ?? Infinity) > 3000) spreads.push(spread)
      }
    }
  }
  spreads.sort((a, b) => a - b)
  const all = devs.slice(1).concat(algo === 'new' ? [host] : [])
  return {
    samples: spreads.length,
    p50: Math.round(pct(spreads, 0.5)),
    p95: Math.round(pct(spreads, 0.95)),
    p99: Math.round(pct(spreads, 0.99)),
    max: Math.round(spreads.at(-1) ?? 0),
    within200: Math.round((spreads.filter((s) => s <= 200).length / Math.max(1, spreads.length)) * 1000) / 10,
    pauses,
    hardSeeks: all.reduce((a, d) => a + d.follower.stats.hardSeeks, 0),
    microSeeks: all.reduce((a, d) => a + d.follower.stats.microSeeks, 0),
    alignSeeks: all.reduce((a, d) => a + (d.follower.stats.alignSeeks ?? 0), 0),
    recoveries: pending.map((p) => ({ what: p.what, ms: p.done })),
  }
}
