// Desktop app opens on the start screen with every option, and follows the PC once chosen.
import { _electron as electron } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const app = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'hibiq-test-'))], env: { ...process.env, HIBIQ_DEV_URL: '', HIBIQ_BRIDGE_APP: 'no-such-player' } })
const w = await app.firstWindow()
await w.evaluate(() => localStorage.removeItem('hibiq.lastSource'))
await w.reload()
await w.waitForTimeout(1200)
await w.getByRole('button', { name: 'More ways to connect' }).click()
const opts = await w.evaluate(() => [...document.querySelectorAll('.start-way h2')].map((h) => h.textContent))
console.log('start screen options:', JSON.stringify(opts))
await w.screenshot({ path: 'reference/screens/v2/electron-start.png' })
await w.getByRole('button', { name: 'Follow this PC' }).click()
await w.waitForTimeout(2500)
console.log('after follow:', JSON.stringify(await w.evaluate(() => { const p = window.__hibiqProbe(); return { mode: p.mode, title: p.title } })))
await app.close()
