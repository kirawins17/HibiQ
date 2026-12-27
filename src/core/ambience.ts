/**
 * Optional rain ambience, synthesised (no recordings, so nothing to license): filtered noise for
 * the wash plus sparse droplet ticks. Off by default; only plays while rain is on.
 */
let ctx: AudioContext | null = null
let gain: GainNode | null = null
let src: AudioBufferSourceNode | null = null
let tick = 0

function noiseBuffer(c: AudioContext) {
  const len = c.sampleRate * 4
  const buf = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let last = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.04 * white) / 1.04 // brown-ish: softer than white noise
      d[i] = last * 3.2 + white * 0.08
    }
  }
  return buf
}

export function setAmbience(level: number) {
  if (level <= 0.001) {
    if (gain && ctx) gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4)
    clearInterval(tick)
    tick = 0
    return
  }
  if (!ctx) {
    ctx = new AudioContext()
    gain = ctx.createGain()
    gain.gain.value = 0
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 2400
    src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx)
    src.loop = true
    src.connect(lp).connect(gain).connect(ctx.destination)
    src.start()
  }
  if (ctx.state === 'suspended') void ctx.resume()
  gain!.gain.setTargetAtTime(0.05 + level * 0.18, ctx.currentTime, 0.6)
  if (!tick) {
    tick = window.setInterval(() => {
      if (!ctx || !gain || Math.random() > 0.35) return
      // one droplet: a short pitched blip, quieter than the wash
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = 1800 + Math.random() * 2600
      g.gain.setValueAtTime(0.012 * gain.gain.value * 8, ctx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.05)
      o.connect(g).connect(ctx.destination)
      o.start()
      o.stop(ctx.currentTime + 0.06)
    }, 90)
  }
}
