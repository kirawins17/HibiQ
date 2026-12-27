// puts screenshots side by side: node tests/rounds/row.mjs out.jpg height a.png b.png ...
import sharp from 'sharp'
const [out, H, ...f] = process.argv.slice(2), h = Number(H)
const m = await Promise.all(f.map((x) => sharp(x).resize({ height: h }).toBuffer({ resolveWithObject: true })))
let x = 0
const c = m.map((b) => { const o = { input: b.data, left: x, top: 0 }; x += b.info.width + 6; return o })
await sharp({ create: { width: x, height: h, channels: 3, background: '#555' } }).composite(c).jpeg({ quality: 85 }).toFile(out)
