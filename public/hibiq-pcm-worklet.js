// Desktop (Tauri) shell only: plays the PCM chunks the shell streams in, so the page's audio graph sees
// a normal source. 16-bit; mono for the beat feed, interleaved stereo when the node has two channels.
// `most` seconds may queue, so it never lags. `lead` seconds are gathered before it starts (and after it
// ran dry), so uneven chunks do not crackle.
class GlowPcm extends AudioWorkletProcessor {
  constructor(o) {
    super()
    const { lead = 0, most = 0.25 } = o?.processorOptions ?? {}
    this.ch = o?.outputChannelCount?.[0] ?? 1
    this.q = []
    this.off = 0
    this.len = 0
    this.lead = lead * sampleRate * this.ch
    this.max = most * sampleRate * this.ch
    this.dry = true
    this.port.onmessage = (e) => {
      const a = new Int16Array(e.data)
      this.q.push(a)
      this.len += a.length
      while (this.len > this.max && this.q.length > 1) {
        const d = this.q.shift()
        this.len -= d.length - this.off
        this.off = 0
      }
    }
  }
  process(_inputs, outputs) {
    const out = outputs[0]
    const n = out[0].length
    if (this.dry && this.len < this.lead) return true // outputs start as silence
    this.dry = false
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < this.ch; c++) {
        const h = this.q[0]
        if (!h) {
          this.dry = true
          return true
        }
        out[c][i] = h[this.off++] / 32768
        this.len--
        if (this.off >= h.length) {
          this.q.shift()
          this.off = 0
        }
      }
    }
    return true
  }
}
registerProcessor('hibiq-pcm', GlowPcm)
