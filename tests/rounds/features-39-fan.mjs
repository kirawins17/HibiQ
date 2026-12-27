// Round 1 features-39: what does the "More controls" fan show with a YouTube song and a pretend speaker?
import { launch, sleep } from '../tauri-launch.mjs'
import tls from 'node:tls'
const exe = 'src-tauri/target/release/hibiq.exe'
const app = await launch(exe, { env: { HIBIQ_TEST_CAST: '127.0.0.1:1', HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
const errs = []; w.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 160))); w.on('pageerror', (e) => errs.push('PAGE ' + e.message.slice(0, 160)))
await w.waitForSelector('.startup-intro', { state: 'detached', timeout: 20000 }).catch(() => {})
await sleep(1500)
const SONG = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: '', durationMs: 230000 }
console.log('hook', await w.evaluate(() => typeof window.__hibiqSearch)); await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
await sleep(8000)
console.log('ytOn', await w.evaluate(() => document.body.dataset.ytOn), 'title', await w.locator('.dock-title').innerText().catch(() => '?'))
await w.mouse.move(600, 600)
await w.getByRole('button', { name: 'More controls' }).click(); await sleep(900)
console.log('fan items:', await w.locator('.fan-item').allInnerTexts())
await w.screenshot({ path: 'reference/3.9-rounds/round-1/features-39/fan.png' })
console.log('errors', errs)
await app.close()
