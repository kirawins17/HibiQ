// Click Wheel: every press lands on the button it was aimed at, in the real exe.
//   node tests/press-exe.mjs [path to hibiq.exe]
import { demo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe')
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await demo(w).waitFor({ state: 'visible', timeout: 60000 })
await w.locator('.startup-intro').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
await demo(w).click(); await sleep(2000)
await w.evaluate(() => window.__hibiqSetStyle('ipod')); await w.waitForSelector('.ipod-menu'); await sleep(2500)
// count where clicks go, and stop them there: only the aim is tested
await w.evaluate(() => { window.__hit = []; addEventListener('click', (e) => { window.__hit.push(e.target); e.stopImmediatePropagation(); e.preventDefault() }, true) })
let bad = 0
for (const sel of ['.ipod-menu', '.ipod-center', '.ipod-prev', '.ipod-next']) {
  let hit = 0
  for (let i = 0; i < 20; i++) {
    await w.mouse.move(640 + i * 7, 120 + i * 9); await sleep(120)
    const b = await w.locator(sel).boundingBox()
    await w.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await sleep(160)
    const c = await w.locator(sel).boundingBox()
    await w.mouse.move(c.x + c.width / 2, c.y + c.height / 2)
    await w.mouse.down(); await sleep(60); await w.mouse.up(); await sleep(60)
    if (await w.evaluate((s) => { const t = window.__hit.pop(); window.__hit.length = 0; return !!t?.closest(s) }, sel)) hit++
  }
  if (hit < 20) bad++
  console.log(hit === 20 ? 'PASS' : 'FAIL', sel, `${hit} of 20`)
}
await app.close(); process.exit(bad ? 1 : 0)
