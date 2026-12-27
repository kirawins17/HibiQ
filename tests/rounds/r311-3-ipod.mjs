// Round 3 probe: run 2 once found no iPod stage 3.5 s after the switch from Scrawl (caredit's UI was
// on screen). Repeats caredit -> scrawl -> ipod at 1280x800 with the harness's timing and records the
// mounted style-wrap ids, the pending style and the settings' style every 250 ms.
//   node tests/rounds/r311-3-ipod.mjs [loops=6] [out]
import { demo } from '../_demo.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
const LOOPS = Number(process.argv[2] ?? 6)
const OUT = process.argv[3] ?? 'reference/3.11/rounds/round-3/ipod-probe'
mkdirSync(OUT, { recursive: true })
const app = await launch('src-tauri/target/release/hibiq.exe')
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 }).catch(() => {})
await demo(w).click({ timeout: 30000 })
await sleep(3000)
const look = () => w.evaluate(() => ({ wraps: [...document.querySelectorAll('.style-wrap')].map((e) => e.dataset.id), style: document.querySelector('.app')?.dataset.style, pending: document.querySelector('.app')?.dataset.pending ?? null }))
const res = []
for (let i = 0; i < LOOPS; i++) {
  for (const id of ['caredit', 'scrawl']) { await w.evaluate((id) => window.__hibiqSetStyle(id), id); await sleep(3550) }
  await w.evaluate(() => window.__hibiqSetStyle('ipod'))
  const trace = []
  for (let t = 0; t < 16; t++) { await sleep(250); trace.push(await look()) }
  const ok = trace.at(-3).wraps.includes('ipod')
  if (!ok) await w.screenshot({ path: join(OUT, `loop-${i + 1}.png`) })
  res.push({ loop: i + 1, ok, trace })
  console.log(i + 1, ok, JSON.stringify(trace.filter((_, n) => n % 4 === 3)))
}
writeFileSync(join(OUT, 'ipod-probe.json'), JSON.stringify(res, null, 1))
await app.close()
