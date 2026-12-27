// Round 3 shell-features: beat feed on demand (__hibiqLoopbackChunks), metal button shimmer, edge light glow
import { demo } from '../_demo.mjs'
import { launch, sleep } from '../tauri-launch.mjs'
const OUT = 'reference/3.9-rounds/round-3/shell-features/'
const app = await launch('src-tauri/target/release/hibiq.exe', { env: { HIBIQ_TEST_HOOKS: '1' } })
process.on('uncaughtException', async (e) => { console.log('ERR', String(e.message).slice(0, 200)); await app.close(); process.exit(1) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
const errs = []; w.on('pageerror', (e) => errs.push(e.message.slice(0, 150)))
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v))
const chunks = () => w.evaluate(() => window.__hibiqLoopbackChunks | 0)
await w.waitForSelector('.startup-intro', { state: 'detached', timeout: 20000 }).catch(() => {})
await sleep(1500)
// idle start page
const a = await chunks(); await sleep(6000); const b = await chunks()
log('IDLE start page chunks', { before: a, after6s: b })
// metal button shimmer: frame diff of the button over 3 s
const btn = w.locator('.start-actions button').first()
const shots = []
for (let i = 0; i < 6; i++) { shots.push(await btn.screenshot()); await sleep(500) }
await w.evaluate(async (arr) => {}, 0)
const bufToSig = (buf) => { let s = 0; for (let i = 0; i < buf.length; i += 97) s = (s * 31 + buf[i]) >>> 0; return s }
log('METAL button frame signatures (distinct = it is moving)', { sigs: shots.map(bufToSig), distinct: new Set(shots.map(bufToSig)).size, bytes: shots.map((s) => s.length) })
await btn.screenshot({ path: OUT + 'metal-0.png' }); await sleep(1500); await btn.screenshot({ path: OUT + 'metal-1.png' })
// play the demo, time to the first chunk
const t0 = Date.now()
await demo(w).click()
let first = null
for (let i = 0; i < 400 && first === null; i++) { if ((await chunks()) > b) first = Date.now() - t0; else await sleep(10) }
log('PLAY first chunk after ms (includes page round trips)', first)
const p0 = await chunks(); await sleep(4000); const p1 = await chunks()
log('PLAYING chunks in 4 s', { n: p1 - p0, perSecond: (p1 - p0) / 4 })
// edge light: look for the canvas and sample it
log('edge light canvases', await w.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => ({ cls: c.className, w: c.width, h: c.height, pos: getComputedStyle(c).position }))))
await w.screenshot({ path: OUT + 'beat-playing.png' })
// pause and count
await w.keyboard.press('Space'); await sleep(200)
const q0 = await chunks(); const trace = []
for (let s = 0; s < 8; s++) { await sleep(1000); trace.push((await chunks()) - q0) }
log('AFTER PAUSE cumulative chunks per second', trace)
// resume within 4 s keeps the capture
await w.keyboard.press('Space'); await sleep(2500)
const r0 = await chunks(); await sleep(2000); log('RESUMED chunks in 2 s', (await chunks()) - r0)
// back to start page is not available; reload leaves no extra capture
await w.reload(); await w.waitForLoadState('load'); await sleep(4000)
const c0 = await chunks(); await sleep(4000); log('AFTER RELOAD idle chunks in 4 s', (await chunks()) - c0)
log('errors', [...new Set(errs)])
await app.close()
