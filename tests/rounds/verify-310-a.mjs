// 3.10 verify items 1-3: menu header, Pest control, Achievements, with the YouTube tile playing.
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from './win32.mjs'
const OUT = 'reference/3.10-verify'; mkdirSync(OUT, { recursive: true })
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-v310a-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const errs = []
w.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
w.on('pageerror', (e) => errs.push('pageerror ' + String(e?.message ?? e).slice(0, 200)))
await w.waitForLoadState('load'); await sleep(3000)
const DPR = await w.evaluate(() => devicePixelRatio)
async function setSize(width, height) {
  let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR)); let got
  for (let i = 0; i < 3; i++) { await sleep(700); got = await w.evaluate(() => [innerWidth, innerHeight]); if (got[0] === width && got[1] === height) break
    info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((width - got[0]) * DPR), info.h + Math.round((height - got[1]) * DPR)) }
  console.log('size', width, height, 'got', got)
}
const yt = (videoId, title, artist, durationMs) => ({ videoId, title, artist, rawTitle: title, channel: artist, thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs })
await w.evaluate((a) => window.__hibiqSearch.playNow(a), yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000))
await sleep(8000)
console.log('yt state', await w.evaluate(() => window.__hibiqSearchPlayer.getState().error ?? 'ok'))
const R = (s) => w.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }, s)
for (const [sw, sh] of [[1280, 800], [900, 600], [600, 420]]) {
  const tag = `${sw}x${sh}`
  await setSize(sw, sh); await sleep(800)
  await w.mouse.move(8, sh / 2); await w.mouse.move(14, sh / 2 + 6)
  await w.keyboard.press('p'); await sleep(1000)
  console.log(tag, 'menu open', await w.locator('#hibiq-menu.open').count())
  await w.screenshot({ path: join(OUT, `menu-header-${tag}.png`) })
  const m = await w.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }
    const tools = [...document.querySelectorAll('#hibiq-menu .mn-tool')].map((e) => { const b = e.getBoundingClientRect(); return { t: e.title, a: e.getAttribute('aria-label'), r: [b.left, b.top, b.right, b.bottom].map(Math.round) } })
    return { head: r('.mn-head'), now: r('.mn-now'), close: r('.mn-close'), tools, rows: r('.menu-rows'), tile: r('.yt-win'), badge: document.querySelector('.mn-tool-badge')?.textContent ?? null }
  })
  console.log(tag, JSON.stringify(m))
  const ov = (a, b) => a && b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
  const items = [['now', m.now], ['t0', m.tools[0]?.r], ['t1', m.tools[1]?.r], ['close', m.close]]
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (ov(items[i][1], items[j][1])) console.log(tag, 'OVERLAP', items[i][0], items[j][0])
  if (sw === 1280) {
    await w.locator('#hibiq-menu .mn-tool').first().hover(); await sleep(1800)
    await w.screenshot({ path: join(OUT, 'menu-hover-pest.png') })
  }
  for (const [id, name] of [['pest', 'Pest control'], ['achievements', 'Achievements']]) {
    await w.locator(`#hibiq-menu .mn-tool[title="${name}"]`).click(); await sleep(900)
    const t = await w.evaluate(() => ({ h: document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]')?.innerText.slice(0, 600), title: document.querySelector('#hibiq-menu .mn-title, #hibiq-menu h2')?.textContent }))
    console.log(tag, id, JSON.stringify(t))
    await w.screenshot({ path: join(OUT, `panel-${id}-${tag}.png`) })
  }
  // Tab and Esc
  await w.keyboard.press('Tab'); await sleep(200)
  console.log(tag, 'focus after Tab', await w.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.className))
  await w.keyboard.press('Escape'); await sleep(900)
  console.log(tag, 'after Esc open', await w.locator('#hibiq-menu.open').count())
}
console.log('errors', JSON.stringify(errs))
await app.close()
