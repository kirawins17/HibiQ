// Build the CapCut edit's sticker art from OpenMoji (CC BY-SA 4.0, https://openmoji.org).
// Reads the emoji named in src/core/stickerWords.ts, fetches OpenMoji's colour SVG for each, and
// restyles it to the Press Run print: every colour becomes one of five tones (ink, shade, spot, tint,
// paper) and every outline one ink weight. The tones are CSS classes (see press.css), so the album's
// spot colour reaches the art. Output: public/stickers/<codepoints>.svg, cropped to a square.
// Run after adding words: node tools/stickers.mjs   (CACHE=dir keeps the downloaded sources)
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const REF = process.env.OPENMOJI_REF ?? 'master'
const RAW = `https://raw.githubusercontent.com/hfg-gmuend/openmoji/${REF}/color/svg/`
const CACHE = process.env.CACHE ?? join('tools', '.openmoji-cache')
const OUT = 'public/stickers'
const src = readFileSync('src/core/stickerWords.ts', 'utf8')
const want = [...new Set([...src.matchAll(/^ {2}\['([^']+)', '/gm)].map((m) => m[1]))]
const cps = (e) => [...e].map((c) => c.codePointAt(0).toString(16))
const key = (e) => cps(e).filter((h) => h !== 'fe0f').join('-')

// sRGB hex -> CIE lightness (0-100) and a rough saturation
function lab(hex) {
  let h = hex.replace('#', '')
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  const lin = v.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
  const L = y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y
  return { L, sat: Math.max(...v) - Math.min(...v) }
}
const NAMED = { white: '#ffffff', black: '#000000' }
/** a=ink b=shade c=spot d=tint e=paper */
function tone(color) {
  const { L, sat } = lab(NAMED[color] ?? color)
  if (sat < 0.1) return L < 28 ? 'a' : L < 55 ? 'b' : L < 82 ? 'd' : 'e'
  return L < 22 ? 'a' : L < 42 ? 'b' : L < 72 ? 'c' : L < 88 ? 'd' : 'e'
}

function restyle(svg) {
  const body = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
  const out = body
    .replace(/<g id="line">/g, '<g class="ln">')
    .replace(/<g id="(?:color|hair|skin|skin-shadow)"\/>/g, '')
    .replace(/<g id="(?:color|hair|skin|skin-shadow)">/g, '<g class="cl">')
    .replace(/<(path|circle|ellipse|rect|polygon|polyline|line)\b([^>]*?)(\/?)>/g, (_, tag, attrs, close) => {
      const cls = []
      attrs = attrs
        .replace(/\s(fill|stroke)="([^"]*)"/g, (m, k, v) => {
          if (v === 'none') return k === 'fill' ? ' fill="none"' : ''
          if (!/^#|^white$|^black$/.test(v)) return m
          cls.push(k === 'fill' ? tone(v) : 's' + tone(v))
          return ''
        })
        .replace(/\s(id|stroke-miterlimit)="[^"]*"/g, '')
        .replace(/(\d+\.\d{3,})/g, (n) => String(+(+n).toFixed(2)))
      return `<${tag}${cls.length ? ` class="${cls.join(' ')}"` : ''}${attrs}${close}>`
    })
  return out.replace(/>\s+</g, '><').trim()
}

mkdirSync(CACHE, { recursive: true })
async function source(e) {
  const hex = cps(e).map((h) => h.toUpperCase())
  const names = [...new Set([hex.join('-'), hex.filter((h) => h !== 'FE0F').join('-')])]
  for (const n of names) {
    const f = join(CACHE, n + '.svg')
    if (existsSync(f)) return readFileSync(f, 'utf8')
    const r = await fetch(RAW + n + '.svg')
    if (r.ok) { const t = await r.text(); writeFileSync(f, t); return t }
  }
  return null
}

mkdirSync(OUT, { recursive: true })
const keep = new Set(want.map((e) => key(e) + '.svg'))
for (const f of readdirSync(OUT)) if (!keep.has(f)) rmSync(join(OUT, f))
const b = await chromium.launch(), p = await b.newPage()
const miss = []
let n = 0
for (const e of want) {
  const s = await source(e)
  if (!s) { miss.push(e + ' ' + key(e)); continue }
  const body = restyle(s)
  const box = await p.evaluate((markup) => {
    document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72" width="72" height="72"><g id="g">${markup}</g></svg>`
    const x = document.getElementById('g').getBBox()
    return [x.x, x.y, x.width, x.height]
  }, body)
  const side = Math.max(box[2], box[3]) + 3
  const vb = [box[0] + box[2] / 2 - side / 2, box[1] + box[3] / 2 - side / 2, side, side].map((v) => +v.toFixed(1))
  writeFileSync(join(OUT, key(e) + '.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}">${body}</svg>`)
  n++
}
await b.close()
console.log(`${n}/${want.length} stickers`, miss.length ? 'MISSING: ' + miss.join(' | ') : '')
