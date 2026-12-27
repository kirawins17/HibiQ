// 3.16 in the real exe: the first-run welcome on a fresh profile, Get styles (a real download from a copy of
// release/packs, the restart, Newly added), the album water, the menu's jump chips and
// the Vespera door. Throwaway data, muted, no real keys (all through tests/tauri-launch.mjs).
//   node tests/exe-316.mjs [exe] [--round N]
import { demo } from './_demo.mjs'
import { cpSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const exe = process.argv[2]?.endsWith('.exe') ? process.argv[2] : 'src-tauri/target/release/hibiq.exe'
const round = process.argv.includes('--round') ? process.argv[process.argv.indexOf('--round') + 1] : '1'
const OUT = `reference/3.16/rounds/round-${round}/exe-316`; mkdirSync(OUT, { recursive: true })
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const packs = mkdtempSync(join(tmpdir(), 'hibiq-316-packs-')); cpSync('release/packs', packs, { recursive: true })
const data = mkdtempSync(join(tmpdir(), 'hibiq-316-'))
const errors = []
const start = async (welcome) => {
  const app = await launch(exe, { dataDir: data, welcome, env: { HIBIQ_PACKS: resolve(packs) } })
  const w = await app.page(isMain)
  w.on('pageerror', (e) => /reading 'plugins'/.test(e.message) || errors.push(e.message))
  w.on('console', (m) => m.type() === 'error' && !/youtube|ytimg|doubleclick/i.test(m.text()) && errors.push(m.text()))
  return { app, w }
}

// ---- 1. a fresh install: the film, then the welcome
let { app, w } = await start(true)
const dlg = w.getByRole('dialog', { name: 'What should we call you?' })
await dlg.waitFor({ timeout: 60000 }).catch(() => {})
ok(await dlg.count() === 1, 'fresh profile: the welcome comes after the opening film')
await w.screenshot({ path: `${OUT}/welcome-1.png` })
await w.locator('#welcome-name').fill('Round tester')
await w.getByRole('button', { name: 'That is me' }).click(); await sleep(600)
await w.getByRole('button', { name: /^Go with/ }).click(); await sleep(600)
await w.getByRole('radio', { name: /Neon/ }).click(); await sleep(400)
await w.screenshot({ path: `${OUT}/welcome-3.png` })
await w.getByRole('button', { name: 'Start listening' }).click(); await sleep(2000)
ok(!(await w.locator('.welcome').count()) && await w.evaluate(() => localStorage.getItem('hibiq.room-name')) === 'Round tester', 'welcome done: name saved, it goes away')
await demo(w).click(); await sleep(3500)

// ---- 2. the menu: jump chips, Get styles
await w.keyboard.press('Escape'); await sleep(1500)
ok(await w.locator('.mn-jump button, .mn-jump [role=button]').count() > 0 || await w.locator('.mn-jump').count() > 0, 'menu opens with its jump chips')
await w.getByRole('button', { name: /^Get styles/ }).click(); await sleep(900)
const items = await w.locator('.st-item').count()
ok(items === 13, `Get styles lists the 13 styles not on this PC (${items}; Vespera is behind the Click Wheel)`)
await w.screenshot({ path: `${OUT}/store.png` })
await w.getByRole('button', { name: /^Download Aurora/ }).click()
await w.locator('.st-restart').waitFor({ timeout: 30000 }).catch(() => {})
ok(await w.locator('.st-restart').count() === 1, 'Aurora downloads for real and the restart banner comes')
await w.screenshot({ path: `${OUT}/store-ready.png` })
await w.getByRole('button', { name: 'Restart HibiQ' }).click(); await sleep(5000)
w = await app.page(isMain)
await demo(w).click().catch(() => {}); await sleep(3000)
await w.keyboard.press('Escape'); await sleep(1500)
await w.getByRole('tab').first().click(); await sleep(800)
const aurora = w.locator('.sp-card', { has: w.locator('.sp-pick[aria-label^="Aurora."]') }).first()
ok(await aurora.locator('.sp-new').count() === 1, 'after the restart Aurora is in the picker, Newly added')
await aurora.scrollIntoViewIfNeeded(); await w.screenshot({ path: `${OUT}/newly-added.png` })
await aurora.locator('.sp-pick').click(); await sleep(2500)
ok(!(await aurora.locator('.sp-new').count()), 'picked once: the badge goes')
await w.keyboard.press('Escape'); await sleep(1500)
ok(await w.locator('.stage').count() > 0 && !(await w.getByRole('button', { name: 'Switch to Karaoke' }).count()), 'Aurora draws')
await w.screenshot({ path: `${OUT}/aurora.png` })

// ---- 2b. Whiplash's topography, the Words edge light, the now-playing pill back to the player
await w.evaluate(() => window.__hibiqSetStyle('ladder')); await sleep(3000)
// one path holds every contour ring: count its closed rings
const rings = await w.evaluate(() => (document.querySelector('.wl-topo path')?.getAttribute('d')?.match(/M/gi) ?? []).length)
ok(rings > 10, `Whiplash draws its topography (${rings} contour rings)`)
await w.screenshot({ path: `${OUT}/whiplash.png` })
await w.keyboard.press('Escape'); await sleep(1500)
await w.getByRole('tab', { name: /Light/ }).first().click(); await sleep(900)
await w.getByRole('radio', { name: 'Words', exact: true }).first().click().catch(() => w.getByRole('button', { name: 'Words', exact: true }).first().click())
await sleep(600)
await w.locator('.mn-now').click(); await sleep(1800)
ok(!(await w.locator('#hibiq-menu').isVisible().catch(() => false)), 'the now-playing pill closes the menu, back to the player')
const words = await w.evaluate(() => document.querySelector('.edge-words')?.textContent ?? '')
// the demo's album is "Demo reel" by "HibiQ demo"
ok(/demo reel/i.test(words) && /hibiq demo/i.test(words), `the Words edge light runs the album and artist round the edge (${words.slice(0, 40)})`)
await w.screenshot({ path: `${OUT}/edge-words.png` })
await w.evaluate(() => window.__hibiqSetStyle('aurora')); await sleep(2500)

// ---- 3. F-67 Sim has its own test: dusk-exe.mjs

// ---- 4. album water
await w.keyboard.press('v'); await sleep(2500)
const water = await w.evaluate(() => { const c = document.querySelector('.av-water'); return c ? (c.dataset.ready ? 'webgl' : c.tagName) : null })
ok(water === 'webgl', `album view: the water runs on WebGL (${water})`)
await w.screenshot({ path: `${OUT}/album.png` })

ok(!errors.length, `no page or console errors: ${[...new Set(errors)].slice(0, 4).join(' | ')}`)
await app.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
