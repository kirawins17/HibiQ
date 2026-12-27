// CapCut edit: screenshots across a test song, to judge the look by eye.
import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
const OUT = process.env.OUT ?? 'reference/capcut/now'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.addInitScript(() => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'kinetic' }, version: 5 })) })
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5175}`)
const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'More ways to connect' }).click().then(() => p.getByRole('button', { name: 'Choose files' }).click())])
await ch.setFiles([resolve(process.env.LRC ?? 'tests/fixtures/stickers.lrc')])
const at = (process.env.AT ?? '3,7,31,32.2,35,39,43').split(',').map(Number)
for (const s of at) {
  await p.waitForFunction((ms) => window.__hibiqProbe().position > ms, s * 1000, { timeout: 120000 })
  await p.screenshot({ path: `${OUT}-${s}.png` })
}
console.log(errs.join('|') || 'no errors')
await b.close()
