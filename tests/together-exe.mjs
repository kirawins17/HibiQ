// Two copies of the real exe on one PC, over the real introduction service: a room by its code, the same second,
// pause from both, Reel comments and Vespera. Muted, throwaway data; the room is closed at the end.
//   node tests/together-exe.mjs <exe> [picture folder]
import { cpSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join as path } from 'node:path'
import { demo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, out = 'tests/shots/together-exe'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
let bad = 0; const ok = (c, m, d = '') => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m, d) }
const until = async (f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await f().catch(() => false)) return true; return false }
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const open = async (name, port) => {
  const dataDir = mkdtempSync(path(tmpdir(), 'hibiq-two-')); cpSync('release/packs', path(dataDir, 'packs'), { recursive: true }) // the styles, as if downloaded
  const app = await launch(exe, { port, dataDir }); const p = await app.page(isMain)
  await p.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
  await p.evaluate((n) => { localStorage.setItem('hibiq.welcomed', '1'); localStorage.setItem('hibiq.room-name', n); localStorage.setItem('vespera.gfx', 'low'); const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":7}'); s.state = { ...s.state, startupIntro: false, welcomed: true, style: 'classic-reel' }; localStorage.setItem('hibiq.settings', JSON.stringify(s)) }, name)
  await p.reload(); await p.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await demo(p).click(); await sleep(1500)
  return { app, p, name }
}
const at = (x) => x.p.evaluate(() => ({ ...window.__hibiqProbe(), at: performance.timeOrigin + performance.now() }))
const plays = async (x) => (await at(x)).playing
const listen = async (x) => { if (await x.p.locator('#hibiq-menu.open').count()) return; await x.p.mouse.move(600, 300); await x.p.getByRole('button', { name: /^Listen/ }).first().click(); await x.p.locator('#hibiq-menu.open .room').waitFor() }
const shut = async (x) => { if (!(await x.p.locator('#hibiq-menu.open').count())) return; await x.p.evaluate(() => document.activeElement?.blur?.()); await x.p.keyboard.press('p'); await sleep(500) }
const key = async (x, k) => { await shut(x); await x.p.evaluate(() => document.activeElement?.blur?.()); await x.p.keyboard.press(k) }
const a = await open('Test A', 9411), b = await open('Test B', 9511)
try {
  await listen(a); await a.p.getByRole('button', { name: 'Create a room' }).click(); await a.p.locator('.room-code').waitFor({ timeout: 25000 })
  const code = (await a.p.locator('.room-code').textContent()).trim()
  await listen(b); await b.p.getByLabel('Room code').fill(`Join my room: ${code.slice(0, 3)}-${code.slice(3)}`); await b.p.getByRole('button', { name: 'Join', exact: true }).click()
  ok(await until(async () => (await b.p.locator('.room-member').count()) === 2 && (await a.p.locator('.room-member').count()) === 2, 25000), 'the second copy joins by a pasted code')
  await sleep(4000)
  const [x, y] = await Promise.all([at(a), at(b)]), apart = Math.round(y.position - x.position - (y.at - x.at))
  ok(Math.abs(apart) < 150, 'both are at the same second', `${apart} ms`)
  await listen(a); await a.p.getByRole('button', { name: 'Make admin' }).click(); await sleep(1200)
  await shut(a); await shut(b)
  await Promise.all([key(a, ' '), key(b, ' ')]); await sleep(2500)
  ok(!(await plays(a)) && !(await plays(b)), 'both press pause at once: paused')
  await key(b, ' '); ok(await until(async () => (await plays(a)) && (await plays(b)), 4000), 'and play starts both')
  const say = async (w, t) => { await w.p.locator('.igc-sheet input').fill(t); await w.p.getByRole('button', { name: 'Post' }).click() }
  const has = (w, t) => async () => (await w.p.locator('.igc-comment.mine, .igc-comment.friend').filter({ hasText: t }).count()) === 1
  await say(a, 'hello from A'); ok(await until(has(b, 'hello from A'), 6000), 'a Reel comment from A reaches B')
  await say(b, 'hello from B'); ok(await until(has(a, 'hello from B'), 6000), 'and one from B reaches A')
  await a.p.screenshot({ path: path(out, 'comments-a.png') }); await b.p.screenshot({ path: path(out, 'comments-b.png') })
  for (const w of [a, b]) { await w.p.evaluate(() => window.__hibiqSetStyle('ipod')); await w.p.waitForSelector('.ipod-lcd', { timeout: 60000 }); await sleep(3500); await w.p.locator('.ipod-menu').click() }
  const inside = (w) => w.p.waitForFunction(() => { const v = document.querySelector('.world iframe')?.contentWindow; return v?.vespera?.on && v.document.querySelector('#start').classList.contains('off') }, null, { timeout: 60000 }).then(() => true, () => false)
  ok((await inside(a)) && (await inside(b)), 'Vespera opens in both'); await sleep(6000)
  ok(await a.p.locator('.gi-btn b').textContent() === '2', 'the people button counts two')
  await a.p.screenshot({ path: path(out, 'vespera-a.png') }); await b.p.screenshot({ path: path(out, 'vespera-b.png') })
} catch (e) { ok(false, 'the run went to its end', e.message.slice(0, 300)); await a.p.screenshot({ path: path(out, 'stopped-a.png') }).catch(() => {}); await b.p.screenshot({ path: path(out, 'stopped-b.png') }).catch(() => {}) }
await b.app.close(); await a.app.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
