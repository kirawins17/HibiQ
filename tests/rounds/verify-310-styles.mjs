import { demo } from '../_demo.mjs'
﻿// Round 2 styles audit: all 27 styles x 4 sizes + bar/nav measurement. Usage: node tests/rounds/styles-r2-run.mjs [ids]
import { writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { layoutAudit } from './layout-audit.mjs'
import { winSetRect } from './win32.mjs'
const EXE = 'src-tauri/target/release/hibiq.exe'
const OUT = 'reference/3.10-verify/styles'
const RES = process.env.R2_OUT ?? join(OUT, 'results.json')
const STYLES = ['reel','notify','lock','drive','pass','ladder','karaoke','editorial','kinetic','neon','aurora','constellation','branches','typegarden','code','ascii','paint','particles','depth','vinyl','koi','caredit','ipod','classic-reel','classic-kinetic','classic-depth','punch']
const SIZES = process.env.R2_SIZES ? process.env.R2_SIZES.split(',').map((s) => s.split('x').map(Number)) : [[1280,800],[1920,1080],[900,600],[600,900]]
const only = process.argv[2] ? process.argv[2].split(',') : STYLES
mkdirSync(OUT, { recursive: true })
const results = { layout: [], errors: [], notes: [], measure: [] }
const app = await launch(EXE, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-r3-')), env: { HIBIQ_TEST_HOOKS: '1' } })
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
const measure = () => {
  const R = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left*10)/10, t: Math.round(b.top*10)/10, w: Math.round(b.width*10)/10, h: Math.round(b.height*10)/10, bottom: Math.round(b.bottom*10)/10, fromBottom: Math.round((innerHeight - b.bottom)*10)/10 } }
  const cs = getComputedStyle(document.documentElement)
  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;visibility:hidden;height:var(--top-safe);width:var(--bar-safe)'; document.body.appendChild(probe)
  const pr = probe.getBoundingClientRect(); probe.remove()
  return { vw: innerWidth, vh: innerHeight, transport: R('.transport'), nav: R('.dock-nav'), titlebar: R('.titlebar, #titlebar, [data-tauri-drag-region]'), topSafePx: pr.height, barSafePx: pr.width, retro: R('.retro-deck') }
}
try {
  for (const [sw, sh] of SIZES) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh)
    mkdirSync(join(OUT, tag), { recursive: true })
    for (const id of only) {
      ctx = `${id}@${tag}`
      await w.evaluate((id) => window.__hibiqSetStyle(id), id)
      await sleep(3500)
      await w.mouse.move(8, sh / 2); await w.mouse.move(14, sh / 2 + 6)
      await sleep(350)
      const file = join(OUT, tag, `${id}.png`)
      await w.screenshot({ path: file, timeout: 90000 }).catch((e) => results.notes.push('shot ' + ctx + e.message))
      const a = await w.evaluate(layoutAudit, {}).catch((e) => ({ error: String(e).slice(0, 200), issues: [] }))
      const m = await w.evaluate(measure)
      const root = await w.evaluate((id) => { const r = document.querySelector(`.style-wrap[data-id="${id}"] > *`); if (!r) return null; const b = r.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)] }, id)
      results.layout.push({ id, tag, file, root, ...a })
      results.measure.push({ id, tag, ...m })
      writeFileSync(RES, JSON.stringify(results, null, 1))
    }
  }
} finally { await app.close() }
console.log('done', results.layout.length, 'errors', results.errors.length, results.notes)

