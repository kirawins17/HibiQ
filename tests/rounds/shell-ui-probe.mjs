// shell-ui probes: keyboard reach and focus order on the start page, dock, menu sections; controls that change nothing.
import { demo } from '../_demo.mjs'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
const OUT = 'reference/3.9-rounds/round-1/shell-ui/probe.json'
const out = { start: {}, dock: {}, menu: {}, dead: {}, errors: [] }
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-probe-'))
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir, env: { HIBIQ_TEST_HOOKS: '1', HIBIQ_TEST_HOTKEY_MODS: 'CommandOrControl+Alt+Shift', HIBIQ_TEST_SAVE_DIR: dataDir } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
w.on('console', (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 200)) })
w.on('pageerror', (e) => out.errors.push(String(e).slice(0, 200)))
await w.waitForLoadState('load')
await demo(w).waitFor({ timeout: 30000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 }).catch(() => {})
await w.setViewportSize?.({ width: 1280, height: 800 }).catch(() => {})
const focusInfo = () => w.evaluate(() => {
  const a = document.activeElement
  if (!a || a === document.body) return { l: 'body' }
  const r = a.getBoundingClientRect(), s = getComputedStyle(a)
  const fv = a.matches(':focus-visible')
  const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow !== 'none')
  return { l: (a.getAttribute('aria-label') || a.textContent.trim().slice(0, 24) || a.tagName) + '|' + a.tagName.toLowerCase(), fv, ring, on: r.width > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight, r: [r.left, r.top, r.width, r.height].map(Math.round) }
})
const tabWalk = async (n) => { const seq = []; for (let i = 0; i < n; i++) { await w.keyboard.press('Tab'); await sleep(120); seq.push(await focusInfo()) } return seq }
// start page
await w.mouse.move(640, 400); await sleep(300)
out.start.tab = await tabWalk(8)
// start page "More ways to connect"
await w.getByRole('button', { name: /More ways to connect/ }).click().catch(() => {}); await sleep(600)
await w.screenshot({ path: 'reference/3.9-rounds/round-1/shell-ui/1280x800/start-more.png' })
out.start.more = await w.evaluate(() => document.body.innerText.slice(0, 600))
await demo(w).click(); await sleep(3000)
await w.evaluate(() => document.activeElement?.blur())
await w.mouse.move(640, 300); await w.mouse.move(650, 310); await sleep(400)
out.dock.tab = await tabWalk(14)
// menu
await w.evaluate(() => document.activeElement?.blur()); await w.keyboard.press('p'); await sleep(1000)
out.menu.firstFocus = await focusInfo()
for (const id of ['style', 'light', 'text', 'sync', 'air', 'edge', 'together', 'app', 'presets', 'game']) {
  await w.locator(`#hibiq-menu [role=tab]`).nth(['style','light','text','together','app'].indexOf(id)).click(); await sleep(600)
  const seq = []
  for (let i = 0; i < 40; i++) { await w.keyboard.press('Tab'); await sleep(60); const f = await focusInfo(); const inMenu = await w.evaluate(() => !!document.activeElement?.closest('#hibiq-menu')); seq.push({ ...f, inMenu }) }
  out.menu[id] = { distinct: new Set(seq.map((s) => s.l)).size, outside: seq.filter((s) => !s.inMenu).map((s) => s.l), noRing: seq.filter((s) => s.inMenu && !s.ring && !s.fv).map((s) => s.l), offscreen: seq.filter((s) => !s.on).map((s) => s.l), labels: seq.map((s) => s.l) }
  // controls that change nothing
  const SKIP = /import|open|restore|create|room|join|share|copy|connect|sign|update|reset|delete|clear|remove|export|backup|play now|ridgeline|start|game/i
  const snap = () => w.evaluate(() => JSON.stringify([{ ...localStorage }, document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]')?.innerHTML.length, document.querySelector('.app')?.className, document.querySelector('.app')?.getAttribute('style')?.length, [...document.querySelectorAll('.toast')].map((t) => t.textContent)]))
  const btns = await w.locator('#hibiq-menu [role=tabpanel][data-state=active] :is(button,[role=switch],[role=radio],[role=checkbox])').evaluateAll((els) => els.map((e, i) => ({ i, l: e.getAttribute('aria-label') || e.textContent.trim().slice(0, 30), dis: e.disabled || e.getAttribute('aria-disabled') === 'true' })))
  const dead = [], disabled = []
  for (const b of btns) {
    if (b.dis) { disabled.push(b.l); continue }
    if (SKIP.test(b.l)) continue
    const el = w.locator('#hibiq-menu [role=tabpanel][data-state=active] :is(button,[role=switch],[role=radio],[role=checkbox])').nth(b.i)
    const before = await snap()
    await el.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {})
    const ok = await el.click({ timeout: 1500 }).then(() => true, () => false)
    await sleep(350)
    if (!ok) { dead.push(b.l + ' (not clickable)'); continue }
    if ((await snap()) === before) dead.push(b.l)
    else if (await el.getAttribute('aria-checked').catch(() => null) !== null) await el.click({ timeout: 1500 }).catch(() => {})
    if (!(await w.locator('#hibiq-menu.open').count())) { await w.keyboard.press('p'); await sleep(900); await w.locator('#hibiq-menu [role=tab]').nth(['style','light','text','together','app'].indexOf(id)).click(); await sleep(500) }
  }
  out.dead[id] = { total: btns.length, dead, disabled }
  writeFileSync(OUT, JSON.stringify(out, null, 1))
}
writeFileSync(OUT, JSON.stringify(out, null, 1))
await app.close()
console.log('done')
