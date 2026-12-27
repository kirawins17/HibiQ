import { useEffect, useRef } from 'react'
import { pointCanvas, type PointCanvas } from '@/core/points'
import { quality } from '@/core/gpu'
import { levels } from '@/core/audio'
import { analyze } from '@/core/lyrics/analysis'
import { canvasFamily } from '@/state/settings'
import { isRtl, tallScript } from './textWidth'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'

const MAX = 6000

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

interface Ring {
  r: number
  a: number
  hot: boolean
}

/**
 * Particles, driven by the beat. The sung line is drawn by a cloud of glowing particles:
 *  - each beat fires a shockwave ring out from the lyric that knocks particles outward; they spring back
 *  - the bass makes the whole line breathe
 *  - a word's particles ignite (accent colour, a small burst) the moment it is sung
 *  - on a new line the old one explodes and the particles regroup into the next
 * With no audio to listen to (demo, or capture off), the sung words drive the beat instead.
 * Particles take the album's colours, and the cursor parts them like sand as it moves through.
 */
export default function Particles({ lyrics, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const cues = analyze(lyrics)
  const canvas = useRef<HTMLCanvasElement>(null)
  const gl = useRef<PointCanvas | null>(null)
  useEffect(() => {
    gl.current = pointCanvas(canvas.current!, MAX * 2 + 6 * 240)
    return () => {
      gl.current?.free()
      gl.current = null
    }
  }, [])
  const st = useRef({
    x: new Float32Array(MAX), y: new Float32Array(MAX), vx: new Float32Array(MAX), vy: new Float32Array(MAX),
    tx: new Float32Array(MAX), ty: new Float32Array(MAX), on: new Uint8Array(MAX), word: new Int16Array(MAX), heat: new Float32Array(MAX),
    init: false, cx: 0, cy: 0, rings: [] as Ring[], lastWord: -1, lastBeat: 0, breath: 0,
    mx: -1e6, my: -1e6, mv: 0, // pointer in canvas pixels, and how fast it is moving
  })
  useEffect(() => {
    if (reduced) return
    let lx = 0, ly = 0
    const move = (e: PointerEvent) => {
      const s = st.current
      const dpr = quality.dpr()
      s.mx = e.clientX * dpr
      s.my = e.clientY * dpr
      s.mv = Math.min(1, s.mv + Math.hypot(e.clientX - lx, e.clientY - ly) / 60)
      lx = e.clientX
      ly = e.clientY
    }
    const leave = () => (st.current.mx = st.current.my = -1e6)
    addEventListener('pointermove', move)
    document.addEventListener('pointerleave', leave)
    return () => {
      removeEventListener('pointermove', move)
      document.removeEventListener('pointerleave', leave)
    }
  }, [reduced])

  useEffect(() => {
    const c = canvas.current!
    const fit = () => {
      const dpr = quality.dpr()
      c.width = innerWidth * dpr
      c.height = innerHeight * dpr
      const s = st.current
      if (!s.init) {
        for (let i = 0; i < MAX; i++) {
          s.x[i] = Math.random() * c.width
          s.y[i] = Math.random() * c.height
        }
        s.init = true
      }
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])

  // sample the new line's glyphs into target points, remembering which word each point belongs to
  useEffect(() => {
    const c = canvas.current!
    const s = st.current
    const line = lines[active]
    const words = line?.words.map((w) => w.text) ?? []
    const off = document.createElement('canvas')
    const W = (off.width = Math.round(c.width / 3))
    const H = (off.height = Math.round(c.height / 3))
    const g = off.getContext('2d', { willReadFrequently: true })!
    const stack = canvasFamily(settings.font)
    const weight = Math.min(650, settings.weight)
    const text = words.join(' ')
    let size = Math.min(H * 0.22, (W * 0.92) / Math.max(4, text.length * 0.5)) * settings.size
    const setFont = () => {
      g.font = `${weight} ${size}px ${stack}`
      ;(g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${Math.round(size * 0.06)}px`
    }
    setFont()
    // up to two rows when wide
    let rows: number[][] = [words.map((_, i) => i)]
    if (g.measureText(text).width > W * 0.7 && words.length > 1) {
      const mid = Math.ceil(words.length / 2)
      rows = [rows[0].slice(0, mid), rows[0].slice(mid)]
      const longest = Math.max(...rows.map((r) => r.map((i) => words[i]).join(' ').length))
      size = Math.min(size * 1.2, (W * 0.92) / Math.max(4, longest * 0.5))
      setFont()
    }
    // a very long line would be two rows too small to read: more rows, for the size that comes out largest
    if (rows.length === 2 && size < H * 0.1) {
      const at = words.map((_, i) => words.slice(0, i).join(' ').length)
      for (let n = 3; n <= 6; n++) {
        const cut: number[][] = Array.from({ length: n }, () => [])
        words.forEach((_, i) => cut[Math.min(n - 1, Math.floor((at[i] / text.length) * n))].push(i))
        const used = cut.filter((r) => r.length)
        const longest = Math.max(...used.map((r) => r.map((i) => words[i]).join(' ').length))
        const s = Math.min((H * 0.66) / (used.length * 1.1), (W * 0.92) / Math.max(4, longest * 0.5))
        if (s > size * 1.08) { size = s; rows = used }
      }
      setFont()
    }
    // the guess above is for Latin letters: full-width scripts are wider, so measure and bring it inside
    const widest = Math.max(...rows.map((r) => g.measureText(r.map((i) => words[i]).join(' ')).width))
    if (widest > W * 0.9) {
      size *= (W * 0.9) / widest
      setFont()
    }
    const tall = tallScript(text)
    // draw word by word, each in its own colour channel id so sampling knows the word
    const boxes: { i: number; x0: number; x1: number; y0: number; y1: number }[] = []
    g.textBaseline = 'middle'
    g.fillStyle = '#fff'
    const space = g.measureText(' ').width
    const rtl = isRtl(text)
    rows.forEach((logical, k) => {
      const row = rtl ? [...logical].reverse() : logical
      const widths = row.map((i) => g.measureText(words[i]).width)
      const total = widths.reduce((a, b) => a + b, 0) + space * (row.length - 1)
      let x = (W - total) / 2
      const y = H / 2 + (k - (rows.length - 1) / 2) * size * (tall ? 1.45 : 1.05)
      row.forEach((i, n) => {
        g.fillText(words[i], x, y)
        boxes.push({ i, x0: x - 2, x1: x + widths[n] + 2, y0: y - size * (tall ? 0.9 : 0.7), y1: y + size * (tall ? 0.9 : 0.7) })
        x += widths[n] + space
      })
    })
    const data = g.getImageData(0, 0, W, H).data
    let covered = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] > 128) covered++
    const step = Math.max(1, Math.sqrt(covered / (MAX * 0.95)))
    const pts: number[] = []
    const wid: number[] = []
    for (const b of boxes)
      for (let y = Math.max(0, b.y0); y < Math.min(H, b.y1); y += step)
        for (let x = Math.max(0, b.x0); x < Math.min(W, b.x1); x += step)
          if (data[(Math.floor(y) * W + Math.floor(x)) * 4 + 3] > 128) {
            pts.push(x * 3 + (Math.random() - 0.5) * 2.4, y * 3 + (Math.random() - 0.5) * 2.4)
            wid.push(b.i)
          }
    // shuffle so any cut keeps the whole line legible
    for (let i = wid.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[pts[i * 2], pts[j * 2]] = [pts[j * 2], pts[i * 2]]
      ;[pts[i * 2 + 1], pts[j * 2 + 1]] = [pts[j * 2 + 1], pts[i * 2 + 1]]
      ;[wid[i], wid[j]] = [wid[j], wid[i]]
    }
    const n = Math.min(MAX, wid.length)
    s.cx = c.width / 2
    s.cy = c.height / 2
    const order = Array.from({ length: MAX }, (_, i) => i).sort(() => Math.random() - 0.5)
    const blast = reduced ? 0 : 9 + (cues[active]?.energy ?? 0.4) * 10
    for (let k = 0; k < MAX; k++) {
      const i = order[k]
      // the old line explodes outward before regrouping
      if (s.on[i] && blast) {
        const dx = s.x[i] - s.cx, dy = s.y[i] - s.cy
        const d = Math.hypot(dx, dy) || 1
        s.vx[i] += (dx / d) * blast * (0.5 + Math.random())
        s.vy[i] += (dy / d) * blast * (0.5 + Math.random())
      }
      if (k < n) {
        s.tx[i] = pts[k * 2]
        s.ty[i] = pts[k * 2 + 1]
        s.word[i] = wid[k]
        s.on[i] = 1
        s.heat[i] = 0
      } else s.on[i] = 0
    }
    s.lastWord = -1
  }, [active, lines, settings.font, settings.weight, settings.size]) // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((t) => {
    const c = canvas.current
    if (!c) return
    const g = gl.current
    if (!g) return
    const s = st.current
    const now = performance.now()
    const line = lines[active]
    const energy = cues[active]?.energy ?? 0.4
    // which word is being sung right now
    let cur = -1
    line?.words.forEach((w, j) => t >= w.start && (cur = j))
    const newWord = cur !== s.lastWord && cur >= 0
    s.lastWord = cur
    // the beat: real audio when we have it, otherwise each sung word
    const live = levels.energy > 0.02
    const beat = live ? levels.beat > 0.92 && now - s.lastBeat > 200 : newWord
    if (beat && !reduced) {
      s.lastBeat = now
      s.rings.push({ r: 0, a: 1, hot: live ? levels.bass > 0.5 : !!cues[active]?.chorus })
      if (s.rings.length > 6) s.rings.shift()
    }
    if (newWord && !reduced) for (let i = 0; i < MAX; i++) if (s.on[i] && s.word[i] === cur) s.heat[i] = 1
    const bass = live ? levels.bass : Math.max(0, 1 - (now - s.lastBeat) / 300) * 0.6
    s.breath += ((reduced ? 0 : bass) - s.breath) * 0.25
    const scale = 1 + s.breath * 0.05 * (0.5 + energy)

    const k = reduced ? 0.3 : 0.06 * settings.motion
    const ringSpeed = c.width * 0.022
    for (const rg of s.rings) {
      rg.r += ringSpeed
      rg.a *= 0.94
    }
    s.rings = s.rings.filter((rg) => rg.a > 0.03)
    const mR = c.width * 0.07, mR2 = mR * mR
    s.mv *= 0.9
    for (let i = 0; i < MAX; i++) {
      if (s.on[i]) {
        const tx = s.cx + (s.tx[i] - s.cx) * scale
        const ty = s.cy + (s.ty[i] - s.cy) * scale
        s.vx[i] = (s.vx[i] + (tx - s.x[i]) * k) * 0.8
        s.vy[i] = (s.vy[i] + (ty - s.y[i]) * k) * 0.8
        if (s.heat[i] > 0.97 && !reduced) {
          // the sung word bursts a little
          s.vx[i] += (Math.random() - 0.5) * 4
          s.vy[i] += (Math.random() - 0.5) * 4
        }
        s.heat[i] *= 0.965
      } else {
        // spare dust swirls around the centre, faster when the music is loud
        const dx = s.x[i] - s.cx, dy = s.y[i] - s.cy
        const d = Math.hypot(dx, dy) || 1
        const swirl = 0.02 + energy * 0.04 + bass * 0.08
        s.vx[i] = s.vx[i] * 0.96 + (-dy / d) * swirl + (Math.random() - 0.5) * 0.15
        s.vy[i] = s.vy[i] * 0.96 + (dx / d) * swirl + (Math.random() - 0.5) * 0.15
        if (s.x[i] < -20 || s.x[i] > c.width + 20 || s.y[i] < -20 || s.y[i] > c.height + 20) {
          s.x[i] = Math.random() * c.width
          s.y[i] = Math.random() * c.height
        }
      }
      // the cursor parts the particles around it, harder when it moves fast
      const pdx = s.x[i] - s.mx, pdy = s.y[i] - s.my
      const pd2 = pdx * pdx + pdy * pdy
      if (pd2 < mR2) {
        const pd = Math.sqrt(pd2) || 1
        const f = (1 - pd / mR) ** 2 * (1.4 + s.mv * 4) * (s.on[i] ? 1 : 1.6)
        s.vx[i] += (pdx / pd) * f
        s.vy[i] += (pdy / pd) * f
      }
      // shockwaves push particles they pass through
      for (const rg of s.rings) {
        const dx = s.x[i] - s.cx, dy = s.y[i] - s.cy
        const d = Math.hypot(dx, dy) || 1
        const band = Math.abs(d - rg.r)
        if (band < 40) {
          // letters get a readable kick, the loose dust gets thrown
          const f = (1 - band / 40) * rg.a * (s.on[i] ? 0.55 + energy * 0.7 : 2.4 + energy * 3)
          s.vx[i] += (dx / d) * f
          s.vy[i] += (dy / d) * f
        }
      }
      s.x[i] += s.vx[i]
      s.y[i] += s.vy[i]
    }
    // motion trails: fade the last frame instead of clearing it
    g.begin(reduced ? 1 : 0.32)
    // the album's own colours: dust and a third of every sung letter take the cover's second colour
    const vivid = rgb(palette.vivid), vivid2 = rgb(palette.vivid2), text = rgb(palette.text)
    for (const rg of s.rings) {
      const col = rg.hot ? vivid : text
      for (let i = 0; i < 240; i++) {
        const a = (i / 240) * Math.PI * 2
        g.add(s.cx + Math.cos(a) * rg.r, s.cy + Math.sin(a) * rg.r, 2 + rg.a * 6, col, rg.a * 0.22)
      }
    }
    // glow, then crisp cores; sung words run hot in the accent colour
    for (let i = 0; i < MAX; i++) {
      const x = s.x[i], y = s.y[i]
      if (!s.on[i]) g.add(x, y, 1.4, i % 2 ? vivid : vivid2, 0.2)
      else {
        const size = 1.8 + s.heat[i] * 1.8
        if (s.word[i] <= cur) {
          g.add(x, y, 4, vivid, 0.33)
          g.add(x, y, size, s.heat[i] > 0.25 ? vivid : i % 3 === 0 ? vivid2 : text, 0.95)
        } else g.add(x, y, size, text, 0.4)
      }
    }
    g.end()
  })

  const line = lines[active]
  return (
    <div className="particles" style={baseVars(settings, palette)}>
      <canvas ref={canvas} className="particles-canvas" aria-hidden="true" />
      <p className="sr-only">{line?.text ?? ''}</p>
    </div>
  )
}
