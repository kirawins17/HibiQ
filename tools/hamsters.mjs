// Cuts the owner's hamster sticker sheets into avatars.
// Shared with HibiQ (same boxes in tools/hamsters.json). Output here: public/avatars and src/core/hamsters.json.
//
//   node tools/hamsters.mjs            -> public/avatars/<id>-96.webp, <id>-256.webp, src/core/hamsters.json
//   node tools/hamsters.mjs --sheet x  -> also writes a contact sheet PNG to x for checking
//
// Boxes and names live in tools/hamsters.json; delete an entry and re-run to drop a sticker.
// Each sticker is cropped, its outside white is made transparent (flood fill from the top and sides, so the
// white body inside the outline stays white), trimmed, centred on a square with the body standing on the
// bottom edge, then exported at 96 and 256 px. The app draws the chosen vibe background behind it.
import sharp from 'sharp'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const cfg = JSON.parse(readFileSync('tools/hamsters.json', 'utf8'))
const OUT = 'public/avatars'
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
const SIZES = [96, 256]
const sheetArg = process.argv.indexOf('--sheet')

async function cut(s) {
  const [x, y, w, h] = s.box
  const { data, info } = await sharp(cfg.sheets[s.sheet]).extract({ left: x, top: y, width: w, height: h }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const W = info.width, H = info.height
  const px = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]
  const light = (i) => { const [r, g, b] = px(i); return Math.min(r, g, b) > 236 }
  const ink = new Uint8Array(W * H)
  for (let i = 0; i < W * H; i++) if (!light(i)) ink[i] = 1
  // the gumdrop outline of the body, row by row, from real strokes only (not specks or thin box lines
  // from the neighbouring stickers); the body only widens towards the bottom
  const spanL = new Int32Array(H).fill(W), spanR = new Int32Array(H).fill(-1)
  const lab = new Int32Array(W * H).fill(-1)
  const comps = []
  for (let i = 0; i < W * H; i++) {
    if (!ink[i] || lab[i] >= 0) continue
    const id = comps.length, st = [i]
    const c = { n: 0, x0: W, x1: 0, y0: H, y1: 0 }
    lab[i] = id
    while (st.length) {
      const j = st.pop(), X = j % W, Y = (j / W) | 0
      c.n++, (c.x0 = Math.min(c.x0, X)), (c.x1 = Math.max(c.x1, X)), (c.y0 = Math.min(c.y0, Y)), (c.y1 = Math.max(c.y1, Y))
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const a = X + dx, b = Y + dy
        if (a < 0 || b < 0 || a >= W || b >= H) continue
        const k = b * W + a
        if (ink[k] && lab[k] < 0) (lab[k] = id), st.push(k)
      }
    }
    comps.push(c)
  }
  const biggest = Math.max(...comps.map((c) => c.n))
  const real = comps.map((c) => {
    const edge = c.x0 <= 2 || c.y0 <= 2 || c.x1 >= W - 3 || c.y1 >= H - 3
    if (c.n < biggest * 0.02) return false
    return !(edge && (c.y1 - c.y0 <= 4 || c.x1 - c.x0 <= 4 || c.n < biggest * 0.1))
  })
  for (let i = 0; i < W * H; i++) if (ink[i] && real[lab[i]]) { const X = i % W, Y = (i / W) | 0; spanL[Y] = Math.min(spanL[Y], X); spanR[Y] = Math.max(spanR[Y], X) }
  for (let Y = 1; Y < H; Y++) (spanL[Y] = Math.min(spanL[Y], spanL[Y - 1])), (spanR[Y] = Math.max(spanR[Y], spanR[Y - 1]))
  const inBody = (i) => { const X = i % W, Y = (i / W) | 0; return X > spanL[Y] && X < spanR[Y] }

  // flood the paper from the top and sides (not the bottom: bodies are cut off there). Ink is grown by r
  // pixels so gaps in a sketchy outline do not let the fill run inside; r grows until it holds.
  function flood(r) {
    const wall = new Uint8Array(W * H)
    for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
      if (!ink[yy * W + xx]) continue
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const X = xx + dx, Y = yy + dy
        if (X >= 0 && Y >= 0 && X < W && Y < H) wall[Y * W + X] = 1
      }
    }
    const out = new Uint8Array(W * H)
    const stack = []
    const seed = (X, Y) => { const i = Y * W + X; if (!wall[i] && !out[i]) (out[i] = 1), stack.push(i) }
    // the top rows are all paper; on each side, only down to where the outline first crosses that edge
    for (let Y = 0; Y < 5; Y++) for (let X = 0; X < W; X++) seed(X, Y)
    for (const X of [0, W - 1]) for (let Y = 0; Y < H && !wall[Y * W + X]; Y++) seed(X, Y)
    while (stack.length) {
      const i = stack.pop(), X = i % W, Y = (i / W) | 0
      if (X > 0) seed(X - 1, Y)
      if (X < W - 1) seed(X + 1, Y)
      if (Y > 0) seed(X, Y - 1)
      if (Y < H - 1) seed(X, Y + 1)
    }
    // grown wall pixels that are really paper next to the outside go too
    const clear = new Uint8Array(out)
    for (let i = 0; i < W * H; i++) {
      if (out[i] || !wall[i] || ink[i]) continue
      const X = i % W, Y = (i / W) | 0
      let near = false
      for (let dy = -r; dy <= r && !near; dy++) for (let dx = -r; dx <= r; dx++) { const a = X + dx, b = Y + dy; if (a >= 0 && b >= 0 && a < W && b < H && out[b * W + a]) { near = true; break } }
      if (near) clear[i] = 1
    }
    let inSpan = 0, leaked = 0
    for (let i = 0; i < W * H; i++) if (inBody(i)) (inSpan++, out[i] && leaked++)
    return { clear, leak: leaked / Math.max(1, inSpan) }
  }
  let mask = null
  for (const r of [2, 3, 4, 5]) {
    const f = flood(r)
    if (f.leak <= 0.15) { mask = f.clear; break }
  }
  if (!mask) {
    // still leaking: keep everything inside the gumdrop outline
    mask = flood(2).clear
    for (let i = 0; i < W * H; i++) if (inBody(i)) mask[i] = 0
    console.log('outline mask:', s.id)
  }
  for (let i = 0; i < W * H; i++) if (mask[i]) data[i * 4 + 3] = 0
  // drop small specks cut off at the box edges (bits of the neighbouring stickers)
  const comp = new Int32Array(W * H).fill(-1)
  const sizes = [], touches = []
  for (let i = 0; i < W * H; i++) {
    if (!data[i * 4 + 3] || comp[i] >= 0) continue
    const id = sizes.length
    let n = 0, edge = false
    const st = [i]
    comp[i] = id
    while (st.length) {
      const j = st.pop(), X = j % W, Y = (j / W) | 0
      n++
      if (X === 0 || Y === 0 || X === W - 1 || Y === H - 1) edge = true
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = X + dx, b = Y + dy
        if (a < 0 || b < 0 || a >= W || b >= H) continue
        const k = b * W + a
        if (data[k * 4 + 3] && comp[k] < 0) (comp[k] = id), st.push(k)
      }
    }
    sizes.push(n)
    touches.push(edge)
  }
  const big = Math.max(...sizes)
  for (let i = 0; i < W * H; i++) if (comp[i] >= 0 && touches[comp[i]] && sizes[comp[i]] < big * 0.03) data[i * 4 + 3] = 0
  // bounding box of what is left
  let x0 = W, y0 = H, x1 = -1, y1 = -1
  for (let i = 0; i < W * H; i++) if (data[i * 4 + 3]) { const X = i % W, Y = (i / W) | 0; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y) }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1
  const piece = await sharp(data, { raw: { width: W, height: H, channels: 4 } }).extract({ left: x0, top: y0, width: cw, height: ch }).png().toBuffer()
  // square canvas: a little air at the top and sides, body on the bottom edge
  const side = Math.ceil(Math.max(cw * 1.12, ch * 1.08))
  const left = Math.round((side - cw) / 2), top = side - ch
  const square = await sharp({ create: { width: side, height: side, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: piece, left, top }]).png().toBuffer()
  for (const size of SIZES) {
    await sharp(square).resize(size, size, { kernel: 'lanczos3' }).sharpen({ sigma: size > 128 ? 0.7 : 0.5 }).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(`${OUT}/${s.id}-${size}.webp`)
  }
  return square
}

const made = []
for (const s of cfg.stickers) made.push({ s, img: await cut(s) })
writeFileSync('src/core/hamsters.json', JSON.stringify(cfg.stickers.map((s) => ({ id: s.id, name: s.name })), null, 1) + '\n')
console.log(`${made.length} avatars -> ${OUT}`)

if (sheetArg > 0) {
  const cell = 140, cols = 8
  const rows = Math.ceil(made.length / cols)
  const tiles = await Promise.all(made.map(async ({ s }, i) => ({
    input: await sharp(`${OUT}/${s.id}-256.webp`).resize(cell - 20).toBuffer(),
    left: (i % cols) * cell + 10, top: Math.floor(i / cols) * (cell + 18) + 4,
  })))
  const labels = made.map(({ s }, i) => `<text x="${(i % cols) * cell + cell / 2}" y="${Math.floor(i / cols) * (cell + 18) + cell + 8}" font-size="14" text-anchor="middle" font-family="sans-serif">${s.name}</text>`).join('')
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cols * cell}" height="${rows * (cell + 18)}"><rect width="100%" height="100%" fill="#bfe3ff"/>${labels}</svg>`)
  await sharp(bg).composite(tiles).png().toFile(process.argv[sheetArg + 1])
}
