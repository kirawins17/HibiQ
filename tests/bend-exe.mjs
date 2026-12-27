// The bending glass in the real exe (WebView2): the bar and a pop-up. node tests/bend-exe.mjs
import { demo as playDemo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe')
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const errs = []; w.on('pageerror', (e) => errs.push(e.message))
const demo = demo(w)
await demo.waitFor({ state: 'visible', timeout: 60000 }); await w.locator('.startup-intro').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {})
await demo.click(); await sleep(2000)
await w.evaluate(() => window.__hibiqSetStyle('ladder')); await w.waitForSelector('.sets-open'); await sleep(2500)
await w.evaluate(() => { const d = document.createElement('div'); d.id = 'board'; d.style.cssText = 'position:absolute;inset:0;z-index:5;pointer-events:none;overflow:hidden;font:700 22px/32px sans-serif;color:#06c;background:repeating-conic-gradient(#fff 0 25%,#222 0 50%) 0 0/32px 32px'; d.textContent = 'glass bends these words '.repeat(400); document.querySelector('.transport').before(d) })
await w.mouse.move(400, 400); await w.mouse.move(430, 380); await sleep(1000)
await w.screenshot({ path: 'reference/3.15/bend/exe-bar.png' })
await w.evaluate(() => document.getElementById('board').remove())
await w.mouse.move(440, 390); await w.locator('.sets-open').click(); await sleep(2300)
const r = await w.evaluate(() => ['.transport', '.lm-skin'].map((s) => getComputedStyle(document.querySelector(s)).backdropFilter))
await w.screenshot({ path: 'reference/3.15/bend/exe-pop.png' })
const good = r.every((x) => x.startsWith('url(')) && !errs.length
console.log(good ? 'PASS' : 'FAIL', r, errs, await w.evaluate(() => navigator.userAgent.match(/Edg\S+/)?.[0]))
await app.close(); process.exit(good ? 0 : 1)
