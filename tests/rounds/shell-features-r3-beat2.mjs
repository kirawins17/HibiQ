// Round 3 shell-features: in-page timing, play state to first chunk (3 runs)
import { demo } from '../_demo.mjs'
import { launch, sleep } from '../tauri-launch.mjs'
const app = await launch('src-tauri/target/release/hibiq.exe', { env: { HIBIQ_TEST_HOOKS: '1' } })
process.on('uncaughtException', async (e) => { console.log('ERR', String(e.message).slice(0, 200)); await app.close(); process.exit(1) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
await w.waitForSelector('.startup-intro', { state: 'detached', timeout: 20000 }).catch(() => {})
await sleep(1500)
await w.evaluate(() => {
  window.__t = { click: 0, pause: 0, chunk: 0 }
  const base = window.__hibiqLoopbackChunks | 0
  const tick = () => {
    const t = performance.now()
    if (!window.__t.pause && document.querySelector('button[aria-label^="Pause (Space"]')) window.__t.pause = t
    if (!window.__t.chunk && (window.__hibiqLoopbackChunks | 0) > base) window.__t.chunk = t
    if (!(window.__t.pause && window.__t.chunk)) requestAnimationFrame(tick)
  }
  document.addEventListener('click', () => { window.__t.click = performance.now(); requestAnimationFrame(tick) }, { once: true, capture: true })
})
await demo(w).click()
await sleep(4000)
console.log(JSON.stringify(await w.evaluate(() => { const t = window.__t; return { clickToPauseBtn: Math.round(t.pause - t.click), clickToFirstChunk: Math.round(t.chunk - t.click), pauseBtnToChunk: Math.round(t.chunk - t.pause) } })))
await app.close()
