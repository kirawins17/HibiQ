// The built desktop app after the rename: window title, settings folder name, the dock, hamster
// images and a room over the test network. Fresh temp profile; no media player is touched.
//   npx vite build && node tests/electron-hibiq.mjs
import { demo } from './_demo.mjs'
import { _electron as electron } from '@playwright/test'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
let bad = 0
const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m, x) }
mkdirSync('reference/dock', { recursive: true })
const app = await electron.launch({
  args: ['.', '--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'hibiq-test-'))],
  env: { ...process.env, HIBIQ_DEV_URL: '', HIBIQ_BRIDGE_APP: 'no-such-player' },
})
const w = await app.firstWindow()
const errs = []
w.on('pageerror', (e) => errs.push(e.message))
w.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await w.waitForLoadState('domcontentloaded')
await w.setViewportSize?.({ width: 1366, height: 768 }).catch(() => {})
ok((await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())).includes('HibiQ'), 'window title says HibiQ', await w.title())
ok(await w.getByRole('heading', { name: 'HibiQ' }).isVisible(), 'connect screen shows the HibiQ wordmark')
await demo(w).click()
await w.waitForTimeout(2500)
ok(await w.locator('.dock-nav').count() === 1 && await w.locator('.transport.dock').count() === 0, 'the top bar is there and the curvy dock is gone (3.6)')
for (const n of ['Search', 'Listen', 'More (Esc)']) ok(await w.getByRole('button', { name: n, exact: true }).count() === 1, `dock button ${n}`)
// the top bar auto-hides when idle (as the 3.4 bar does): wake it like a person would, then click
await w.mouse.move(400, 300); await w.mouse.move(683, 60); await w.waitForTimeout(400)
await w.getByRole('button', { name: 'Listen', exact: true }).click({ force: true })
await w.waitForTimeout(1200)
const img = await w.locator('.room-me img').first()
ok(await img.evaluate((i) => i.complete && i.naturalWidth > 0), 'your hamster loads from the app bundle', await img.getAttribute('src'))
await w.screenshot({ path: 'reference/dock/electron-listen.png' })
ok(errs.length === 0, 'no console errors', errs.slice(0, 3).join(' | '))
await app.close()
process.exit(bad ? 1 : 0)
