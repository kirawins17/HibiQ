// Brings the Vespera game (the owner's own project, next to this repo) into public/vespera for the
// Click Wheel style: rebuilds it from source and saves its pictures smaller at the same size.
//   node tools/vespera.mjs [path to hushfall-tauri]
import { execSync } from 'node:child_process'
import { cpSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

const src = resolve(process.argv[2] ?? process.env.VESPERA_SRC ?? '../../../../hushfall-tauri')
const out = resolve('public/vespera')
execSync('npm run build', { cwd: join(src, 'game-src'), stdio: 'inherit' })
rmSync(out, { recursive: true, force: true })
cpSync(join(src, 'dist'), out, { recursive: true })
const files = readdirSync(out, { recursive: true }).map((f) => join(out, f)).filter((f) => statSync(f).isFile())
const total = () => (files.reduce((n, f) => n + statSync(f).size, 0) / 1e6).toFixed(1)
const was = total()
for (const f of files.filter((f) => f.endsWith('.jpg'))) {
  // surface directions (normal maps) keep full colour detail; block noise in them shows up as dents
  const b = await sharp(readFileSync(f)).jpeg({ quality: /normal/i.test(f) ? 84 : 80, mozjpeg: true, chromaSubsampling: /normal/i.test(f) ? '4:4:4' : '4:2:0' }).toBuffer()
  if (b.length < statSync(f).size) writeFileSync(f, b)
}
console.log(`vespera: ${files.length} files, ${was} MB -> ${total()} MB`)
