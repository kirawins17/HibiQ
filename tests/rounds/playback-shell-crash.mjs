// one renderer crash; then a fresh CDP connection looks for the page
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { launch, sleep } from '../tauri-launch.mjs'
const isMain = (u) => /^http:\/\/tauri\.localhost\//.test(u)
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-r1-cr-')) })
const w = await app.page(isMain); await w.waitForLoadState('load'); await sleep(3000)
const o0 = await w.evaluate(() => performance.timeOrigin)
const cdp = await w.context().newCDPSession(w)
await cdp.send('Page.crash').catch(() => {})
const t = Date.now()
for (let i = 0; i < 12; i++) {
  await sleep(2000)
  const b = await chromium.connectOverCDP(`http://127.0.0.1:${app.port}`).catch((e) => null)
  const urls = b ? b.contexts().flatMap((c) => c.pages().map((p) => p.url())) : 'no cdp'
  let o = null
  if (b) for (const c of b.contexts()) for (const p of c.pages()) if (isMain(p.url())) o = await Promise.race([p.evaluate(() => performance.timeOrigin).catch(() => null), sleep(1500).then(() => null)])
  console.log(Math.round((Date.now() - t) / 1000) + 's', JSON.stringify(urls), 'reloaded:', o && o !== o0)
  await b?.close().catch(() => {})
  if (o && o !== o0) break
}
await app.close(); process.exit(0)
