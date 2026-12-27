import type { Line, Track } from '@/core/lyrics/types'
import { isRtl } from '../textWidth'
import { fmtRemain, fmtTime, rowOf, wordAt, wordFill, wrapRows } from './timing'

/**
 * The player's Now Playing screen, drawn on a ~320x240 canvas that CSS scales up by a whole number of
 * device pixels with nearest-neighbour sampling, so it reads as a real colour LCD. Everything that only
 * changes with the track (backdrop, header, cover, artist, album) is baked once to an offscreen canvas;
 * each frame paints the baked layer, the title marquee, the lyric well and the progress bar.
 */
const W = 320
const H = 240
const ZONE = { x: 12, y: 102, w: 296, h: 96 }
const LH = 24 // lyric row height
const GAP = 8 // between lyric lines
const FONT_PX = 20

export interface Layout {
  rows: number[][]
  x: number[] // word x inside its row
  w: number[]
  text: string[]
  top: number // document y of the line's first row
  h: number
}

export interface ScreenColors {
  accent: string // selection bar / progress fill (already darkened enough for white text)
  accentHi: string
}

const words = (l: Line) => (l.words.length ? l.words.map((w) => w.text) : [l.text || '♪'])

export class IpodScreen {
  private g: CanvasRenderingContext2D | null
  private base = document.createElement('canvas')
  private layouts: Layout[] = []
  private family = 'system-ui, sans-serif'
  private scroll = NaN
  private titleW = 0
  scale = 1 // canvas px per logical px

  private cv: HTMLCanvasElement
  private colors: ScreenColors = { accent: '#2f6fd6', accentHi: '#77a8f5' }
  private title = ''
  constructor(cv: HTMLCanvasElement) {
    this.cv = cv
    this.g = cv.getContext('2d')
  }

  /** Canvas size for a CSS width: about 320 wide, upscaled by a whole number of device pixels. */
  resize(cssW: number, dpr: number) {
    const k = Math.max(1, Math.round((cssW * dpr) / W))
    const s = k === 1 ? (cssW * dpr) / W : (cssW * dpr) / k / W
    const w = Math.round(W * s)
    const h = Math.round(H * s)
    if (this.cv.width === w && this.cv.height === h) return false
    this.cv.width = this.base.width = w
    this.cv.height = this.base.height = h
    this.cv.style.imageRendering = k >= 2 ? 'pixelated' : 'auto'
    this.scale = s
    return true
  }

  /** Lay out every line once per track/font (word widths at the lyric font). */
  layout(lines: Line[], family: string) {
    this.family = family
    const g = this.g
    if (!g) return
    g.save()
    g.font = `700 ${FONT_PX}px ${family}`
    const space = g.measureText(' ').width
    let y = 0
    this.layouts = lines.map((l) => {
      const text = words(l)
      const w = text.map((t) => g.measureText(t).width)
      const rows = wrapRows(w, space, ZONE.w)
      const x: number[] = []
      for (const r of rows) {
        let cx = 0
        for (const i of r) {
          x[i] = cx
          cx += w[i] + space
        }
        if (isRtl(text.join(' '))) for (const i of r) x[i] = cx - space - x[i] - w[i]
      }
      const out = { rows, x, w, text, top: y, h: rows.length * LH }
      y += out.h + GAP
      return out
    })
    g.restore()
    this.scroll = NaN
  }

  /** Bake the parts that only change with the track. */
  bake(track: Track, art: HTMLImageElement | null, c: ScreenColors) {
    const g = this.base.getContext('2d')
    if (!g) return
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0)
    g.clearRect(0, 0, W, H)
    // panel: a cool white backlit LCD, slightly brighter at the top
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#fbfcfd')
    bg.addColorStop(1, '#e9edf1')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)
    // header bar
    const hb = g.createLinearGradient(0, 0, 0, 20)
    hb.addColorStop(0, '#fdfdfe')
    hb.addColorStop(0.5, '#e4e7eb')
    hb.addColorStop(1, '#c9ced5')
    g.fillStyle = hb
    g.fillRect(0, 0, W, 20)
    g.fillStyle = '#8f96a0'
    g.fillRect(0, 20, W, 1)
    g.fillStyle = '#1b1e22'
    g.font = `700 11px ${this.family}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('Now Playing', W / 2, 10.5)
    // battery
    g.fillStyle = '#5b636d'
    g.fillRect(287, 6, 22, 10)
    g.fillRect(309, 9, 2, 4)
    const bat = g.createLinearGradient(0, 7, 0, 15)
    bat.addColorStop(0, '#b8f08a')
    bat.addColorStop(1, '#4aa821')
    g.fillStyle = '#f4f6f8'
    g.fillRect(288, 7, 20, 8)
    g.fillStyle = bat
    g.fillRect(289, 8, 15, 6)
    // cover with its mirror below, the colour era's signature
    const ax = 10, ay = 27, as = 62
    g.fillStyle = '#c9ced5'
    g.fillRect(ax - 1, ay - 1, as + 2, as + 2)
    if (art?.complete && art.naturalWidth) {
      try {
        g.drawImage(art, ax, ay, as, as)
        g.save()
        // mirror about the cover's bottom edge: y maps to 2 * (ay + as) + 1 - y
        g.translate(0, 2 * (ay + as) + 1)
        g.scale(1, -1)
        g.globalAlpha = 0.28
        g.drawImage(art, 0, art.naturalHeight * 0.78, art.naturalWidth, art.naturalHeight * 0.22, ax, ay + as * 0.78, as, as * 0.22)
        g.restore()
      } catch {
        /* a broken image just leaves the frame */
      }
    }
    const fade = g.createLinearGradient(0, ay + as + 1, 0, ay + as + 18)
    fade.addColorStop(0, 'rgba(244,246,249,0.55)')
    fade.addColorStop(1, '#f2f4f7')
    g.fillStyle = fade
    g.fillRect(ax - 1, ay + as + 1, as + 2, 18)
    // artist and album (the title scrolls, so it is drawn per frame)
    g.textAlign = 'left'
    g.textBaseline = 'alphabetic'
    g.fillStyle = '#3b4048'
    g.font = `600 12px ${this.family}`
    fitText(g, track.artist || 'Unknown artist', 82, 61, 228)
    g.fillStyle = '#7b828c'
    g.font = `500 12px ${this.family}`
    fitText(g, track.album || 'Single', 82, 76, 228)
    // progress trough
    roundRect(g, 10, 206, 300, 9, 4.5)
    const tr = g.createLinearGradient(0, 206, 0, 215)
    tr.addColorStop(0, '#c3c8cf')
    tr.addColorStop(1, '#e8ebef')
    g.fillStyle = tr
    g.fill()
    g.strokeStyle = 'rgba(70,78,90,0.45)'
    g.lineWidth = 0.75
    g.stroke()
    this.colors = c
    g.font = `700 14px ${this.family}`
    this.titleW = g.measureText(track.title || 'Untitled').width
    this.title = track.title || 'Untitled'
  }

  /**
   * One frame. t is lyric time, pos/dur the playback position, active the sung line (-1 before the
   * first), scrub true while the wheel is being turned. dt in seconds; still = reduced motion.
   */
  draw(lines: Line[], active: number, t: number, pos: number, dur: number, total: number, now: number, dt: number, scrub: boolean, still: boolean) {
    const g = this.g
    if (!g) return
    const s = this.scale
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.drawImage(this.base, 0, 0)
    g.setTransform(s, 0, 0, s, 0, 0)
    const fam = this.family

    // title: marquee when it is too long, pausing at each end
    g.save()
    g.beginPath()
    g.rect(82, 28, 228, 22)
    g.clip()
    g.fillStyle = '#111316'
    g.font = `700 14px ${fam}`
    g.textBaseline = 'alphabetic'
    let tx = 82
    const over = this.titleW - 228
    if (over > 0 && !still) {
      const cycle = 3000 + over * 40
      const ph = (now % (cycle * 2)) / cycle // 0..2
      const k = ph < 1 ? Math.min(1, Math.max(0, (ph * cycle - 1500) / (over * 40))) : Math.min(1, Math.max(0, 1 - ((ph - 1) * cycle - 1500) / (over * 40)))
      tx -= over * k
    }
    g.fillText(this.title, tx, 44)
    g.restore()
    g.fillStyle = '#7b828c'
    g.font = `500 10px ${fam}`
    g.fillText(total ? `${Math.max(1, active + 1)} of ${total}` : 'Instrumental', 82, 91)

    this.drawLyrics(g, lines, active, t, dt, still)

    // progress fill, glossy, in album colour
    const p = dur > 0 ? Math.min(1, Math.max(0, pos / dur)) : 0
    const fw = Math.max(0, 300 * p)
    if (fw > 1) {
      g.save()
      roundRect(g, 10, 206, 300, 9, 4.5)
      g.clip()
      const fill = g.createLinearGradient(0, 206, 0, 215)
      fill.addColorStop(0, this.colors.accentHi)
      fill.addColorStop(0.5, this.colors.accent)
      fill.addColorStop(1, this.colors.accent)
      g.fillStyle = fill
      g.fillRect(10, 206, fw, 9)
      g.fillStyle = 'rgba(255,255,255,0.45)'
      g.fillRect(10, 206.5, fw, 3)
      g.restore()
    }
    if (scrub) {
      // the scrubbing diamond
      const dx = 10 + fw
      g.fillStyle = '#fff'
      g.strokeStyle = '#1b1e22'
      g.lineWidth = 1
      g.beginPath()
      g.moveTo(dx, 202.5)
      g.lineTo(dx + 6, 210.5)
      g.lineTo(dx, 218.5)
      g.lineTo(dx - 6, 210.5)
      g.closePath()
      g.fill()
      g.stroke()
    }
    g.fillStyle = '#2b3037'
    g.font = `600 11px ${fam}`
    g.textAlign = 'left'
    g.fillText(fmtTime(pos), 10, 231)
    g.textAlign = 'right'
    g.fillText(fmtRemain(pos, dur), 310, 231)
    g.textAlign = 'left'
  }

  private drawLyrics(g: CanvasRenderingContext2D, lines: Line[], active: number, t: number, dt: number, still: boolean) {
    const L = this.layouts
    if (!L.length) return
    const ai = Math.max(0, active)
    const line = lines[ai]
    const k = active >= 0 ? wordAt(line, t) : -1
    const row = active >= 0 ? Math.max(0, rowOf(L[ai].rows, Math.max(0, k)) - 1) : 0
    // the sung row sits one row down from the top, the tail of the last line above it
    const target = L[ai].top + row * LH - (active >= 0 ? 10 : 4)
    this.scroll = Number.isNaN(this.scroll) || still || Math.abs(target - this.scroll) > 400 ? target : this.scroll + (target - this.scroll) * (1 - Math.exp(-dt * 9))
    const sc = this.scroll

    g.save()
    g.beginPath()
    g.rect(ZONE.x - 6, ZONE.y, ZONE.w + 12, ZONE.h)
    g.clip()
    g.font = `700 ${FONT_PX}px ${this.family}`
    g.textBaseline = 'alphabetic'
    for (let i = Math.max(0, ai - 2); i < Math.min(L.length, ai + 4); i++) {
      const lay = L[i]
      const y0 = ZONE.y + lay.top - sc
      if (y0 > ZONE.y + ZONE.h || y0 + lay.h < ZONE.y) continue
      const cur = i === active
      lay.rows.forEach((r, ri) => {
        const by = y0 + ri * LH + 18
        for (const wi of r) {
          const x = ZONE.x + lay.x[wi]
          if (cur && wi === k) {
            // selection bar under the word being sung, filling as it is sung
            const f = still ? 1 : 0.35 + 0.65 * wordFill(line, wi, t)
            const bw = lay.w[wi] + 6
            const grad = g.createLinearGradient(0, by - 17, 0, by + 6)
            grad.addColorStop(0, this.colors.accentHi)
            grad.addColorStop(0.5, this.colors.accent)
            grad.addColorStop(1, this.colors.accent)
            g.fillStyle = grad
            g.globalAlpha = f
            roundRect(g, x - 3, by - 17, bw, 23, 4)
            g.fill()
            g.globalAlpha = 1
            g.fillStyle = '#ffffff'
          } else if (cur) g.fillStyle = wi < k ? '#14161a' : '#8d939c'
          else g.fillStyle = i < active ? '#aeb3ba' : '#9aa0a8'
          g.fillText(lay.text[wi], x, by)
        }
      })
    }
    g.restore()
    // soft fade at the top and bottom of the well
    const top = g.createLinearGradient(0, ZONE.y, 0, ZONE.y + 12)
    top.addColorStop(0, 'rgba(243,245,248,1)')
    top.addColorStop(1, 'rgba(243,245,248,0)')
    g.fillStyle = top
    g.fillRect(0, ZONE.y, W, 12)
    const bot = g.createLinearGradient(0, ZONE.y + ZONE.h - 12, 0, ZONE.y + ZONE.h)
    bot.addColorStop(0, 'rgba(237,240,244,0)')
    bot.addColorStop(1, 'rgba(237,240,244,1)')
    g.fillStyle = bot
    g.fillRect(0, ZONE.y + ZONE.h - 12, W, 12)
  }
}

function fitText(g: CanvasRenderingContext2D, s: string, x: number, y: number, max: number) {
  if (g.measureText(s).width <= max) return g.fillText(s, x, y)
  let t = s
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1)
  g.fillText(t.trimEnd() + '…', x, y)
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
}
