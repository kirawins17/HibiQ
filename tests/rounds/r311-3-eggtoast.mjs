// Round 3 probe for R2-S3: the achievement toast against the Tokyo Drift card with the bar awake,
// at 900x600 and 600x900, on a fresh profile (the first play unlocks the achievement).
//   node tests/rounds/r311-3-eggtoast.mjs [out-dir]
import { demo } from '../_demo.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from '../tauri-win32.mjs'
const OUT = process.argv[2] ?? 'reference/3.11/rounds/round-3/egg-toast'
mkdirSync(OUT, { recursive: true })
const res = []
for (const [sw, sh] of [[900, 600], [600, 900]]) {
  const app = await launch('src-tauri/target/release/hibiq.exe', { env: { HIBIQ_TEST_HOOKS: '1' } })
  const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
  await w.waitForLoadState('load')
  await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 }).catch(() => {})
  const DPR = await w.evaluate(() => devicePixelRatio)
  let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(sw * DPR), Math.round(sh * DPR))
  for (let i = 0; i < 3; i++) {
    await sleep(700)
    const got = await w.evaluate(() => [innerWidth, innerHeight])
    if (got[0] === sw && got[1] === sh) break
    info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((sw - got[0]) * DPR), info.h + Math.round((sh - got[1]) * DPR))
  }
  await demo(w).click({ timeout: 30000 })
  await sleep(1500)
  await w.evaluate(() => window.__hibiqSetStyle('karaoke'))
  await sleep(1500)
  await w.evaluate(() => window.__hibiqEgg('tokyo-drift'))
  let best = null
  for (let i = 0; i < 12; i++) {
    await w.mouse.move(200 + (i % 2) * 20, sh - 60) // keeps the bar awake
    await sleep(250)
    const r = await w.evaluate(() => {
      const box = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }
      return { tab: box('.qtab-btn'), toast: box('.notices .toast'), card: box('.egg-note'), bar: box('.transport'), idle: !!document.querySelector('.app.idle') }
    })
    if (r.toast && r.card) best = r
  }
  const ov = best && Math.max(0, Math.min(best.toast[2], best.card[2]) - Math.max(best.toast[0], best.card[0])) * Math.max(0, Math.min(best.toast[3], best.card[3]) - Math.max(best.toast[1], best.card[1]))
  await w.screenshot({ path: join(OUT, `tokyo-drift-${sw}x${sh}.png`) })
  res.push({ size: `${sw}x${sh}`, ...best, overlapPx2: ov })
  console.log(JSON.stringify(res.at(-1)))
  await app.close()
}
writeFileSync(join(OUT, 'egg-toast.json'), JSON.stringify(res, null, 1))
