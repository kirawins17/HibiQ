import { demo } from '../_demo.mjs'
import { writeFileSync, mkdirSync, mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { layoutAudit } from './layout-audit.mjs'
import { winSetRect } from './win32.mjs'
const EXE = 'src-tauri/target/release/hibiq.exe'
const OUT = 'reference/3.9-rounds/round-1/styles-b'
const STYLES = ['code','paint','particles','depth','vinyl','koi','caredit','ipod','classic-reel','classic-kinetic','classic-depth','punch']
const SIZES = process.env.SB_SIZE ? [process.env.SB_SIZE.split('x').map(Number)] : [[1280,800],[1920,1080],[900,600],[600,900]]
const only = process.argv[2] ? process.argv[2].split(',') : STYLES
const RES = process.env.SB_OUT ?? 'tests/rounds/styles-b-results.json'
const results = existsSync(RES) ? JSON.parse(readFileSync(RES, 'utf8')) : { layout: [], errors: [], notes: [] }
const done = new Set(results.layout.map((l) => l.id + '@' + l.tag))
const app = await launch(EXE, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-sb-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
let ctx = ''
w.on('console', (m) => { if (m.type() === 'error') results.errors.push({ ctx, text: m.text().slice(0, 300) }) })
w.on('pageerror', (e) => results.errors.push({ ctx, text: 'pageerror ' + String(e?.message ?? e).slice(0, 300) }))
await w.waitForLoadState('load')
const DPR = await w.evaluate(() => devicePixelRatio)
results.dpr = DPR
await demo(w).click({ timeout: 30000 })
await sleep(2500)
async function setSize(width, height) {
  let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR))
  let got = [0, 0]
  for (let i = 0; i < 3; i++) {
    await sleep(700)
    got = await w.evaluate(() => [innerWidth, innerHeight])
    if (got[0] === width && got[1] === height) break
    info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((width - got[0]) * DPR), info.h + Math.round((height - got[1]) * DPR))
  }
  if (got[0] !== width || got[1] !== height) results.notes.push(`asked ${width}x${height}, got ${got.join('x')}`)
}
try {
  for (const [sw, sh] of SIZES) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh)
    mkdirSync(join(OUT, tag), { recursive: true })
    for (const id of only) {
      ctx = `${id}@${tag}`
      if (done.has(ctx)) continue
      await w.evaluate((id) => window.__hibiqSetStyle(id), id)
      await sleep(3500)
      await w.mouse.move(8, sh / 2); await w.mouse.move(14, sh / 2 + 6)
      await sleep(350)
      const file = join(OUT, tag, `${id}.png`)
      await w.screenshot({ path: file, timeout: 90000 }).catch((e) => results.notes.push('shot ' + ctx + e.message))
      const a = await w.evaluate(layoutAudit, {}).catch((e) => ({ error: String(e).slice(0, 200), issues: [] }))
      const root = await w.evaluate((id) => { const r = document.querySelector(`.style-wrap[data-id="${id}"] > *`); if (!r) return null; const b = r.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)] }, id)
      results.layout.push({ id, tag, file, root, ...a })
      writeFileSync(RES, JSON.stringify(results, null, 1))
    }
  }
} finally { await app.close() }
console.log('done', results.layout.length, 'errors', results.errors.length, results.notes)
