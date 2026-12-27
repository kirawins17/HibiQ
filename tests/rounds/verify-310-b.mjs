// 3.10 verify items 2 (copy, fetch), 4 (eggs), 3 (achievements after eggs), 5 (loyal), with YouTube playing.
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from './win32.mjs'
const OUT = 'reference/3.10-verify'; mkdirSync(OUT, { recursive: true })
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-v310b-')), env: { HIBIQ_TEST_HOOKS: '1' } })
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
}
await setSize(1280, 800)
const shot = (n) => w.screenshot({ path: join(OUT, n + '.png') })
const txt = () => w.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 0))
const yt = (videoId, title, artist, durationMs) => ({ videoId, title, artist, rawTitle: title, channel: artist, thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs })
// item 2: copy + fetch
await w.evaluate((a) => window.__hibiqSearch.playNow(a), yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000)); await sleep(8000)
await w.mouse.move(8, 400); await w.mouse.move(14, 406); await w.keyboard.press('p'); await sleep(900)
await w.locator('#hibiq-menu .mn-tool[title="Pest control"]').click(); await sleep(700)
await w.evaluate(() => { const o = navigator.clipboard.writeText.bind(navigator.clipboard); window.__cp = null; navigator.clipboard.writeText = (t) => { window.__cp = t; return o(t) } }); await w.locator('.pest-copy').click(); await sleep(500)
console.log('copy label', await w.locator('.pest-copy').innerText(), 'clip', 'written', await w.evaluate(() => window.__cp), 'id', await w.locator('.pest-id, .pest code').first().innerText().catch(() => '?'))
await shot('pest-copied')
const f = await w.evaluate(async () => {
  try { const r = await fetch('https://docs.google.com/spreadsheets/d/1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/gviz/tq?tqx=out:csv&sheet=granted'); return { ok: r.ok, status: r.status, type: r.type, text: (await r.text()).slice(0, 80) } } catch (e) { return { err: String(e) } }
})
console.log('fetch', JSON.stringify(f))
const csp = errs.filter((e) => /Content Security|CSP|blocked/i.test(e)); console.log('csp errors', JSON.stringify(csp))
await w.keyboard.press('Escape'); await sleep(900)
// play yt

const dump = () => w.evaluate(() => ({ pop: document.querySelector('.egg-69')?.innerText ?? null, media: document.querySelector('.egg-media')?.innerText ?? null, note: document.querySelector('.egg-note')?.innerText ?? null, attr: document.body.dataset.eggMedia ?? null, ytTitle: document.querySelector('.yt-win')?.innerText.slice(0, 60) ?? null, toasts: [...document.querySelectorAll('[role=status]')].map((e) => e.innerText).filter(Boolean) }))
await w.evaluate(() => window.__hibiqEgg('69')); await sleep(1500); await shot('egg-69-popup'); console.log('69', JSON.stringify(await dump()))
await w.getByRole('button', { name: /Run It Back/i }).click().catch((e) => console.log('no run it back', e.message.slice(0, 80))); await sleep(400); await shot('egg-69-confetti'); await sleep(3000); await shot('egg-69-after'); console.log('69 after', JSON.stringify(await dump()))
for (const id of ['ku-lo-sa', 'beat-it', 'tokyo-drift', 'still-dre']) {
  const before = errs.length
  await w.evaluate((id) => window.__hibiqEgg(id), id)
  await sleep(4500); await shot('egg-' + id); console.log(id, JSON.stringify(await dump()), 'newerrs', JSON.stringify(errs.slice(before)))
  if (id === 'still-dre') { await sleep(6000); await shot('egg-still-dre-later'); console.log('dre later', JSON.stringify(await dump()), await w.evaluate(() => window.__hibiqSearchPlayer.getState().index), await w.evaluate(() => window.__hibiqSearch.active()?.getVideoData?.().video_id)) }
  await sleep(1500)
}
await w.mouse.move(8, 400); await w.mouse.move(14, 406); await w.keyboard.press('p'); await sleep(900)
await w.locator('#hibiq-menu .mn-tool[title="Achievements"]').click(); await sleep(900); await shot('achievements-earned')
console.log('ach', await w.evaluate(() => document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]')?.innerText.replace(/\n/g, ' | ')), 'badge', await w.evaluate(() => document.querySelector('.mn-tool-badge')?.textContent ?? null))
await w.keyboard.press('Escape'); await sleep(900)
await w.evaluate(() => window.__hibiqEgg('reset')); await sleep(800)
await w.mouse.move(8, 400); await w.mouse.move(14, 406); await w.keyboard.press('p'); await sleep(900); await w.locator('#hibiq-menu .mn-tool[title="Achievements"]').click(); await sleep(700)
console.log('after reset', await w.evaluate(() => document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]')?.innerText.slice(0, 40).replace(/\n/g, ' | ')))
await w.keyboard.press('Escape'); await sleep(900)
console.log('errors', JSON.stringify(errs))
await app.close()
