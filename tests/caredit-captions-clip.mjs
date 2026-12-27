// Records ~12 s of Car edit (Still) with the Tokyo Drift fixture: reference/clips/caredit-captions/
import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
const b = await chromium.launch({ channel: 'chromium', args: ['--mute-audio'] })
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: 'reference/clips/caredit-captions', size: { width: 1280, height: 720 } } })
const p = await ctx.newPage()
await p.addInitScript(() => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'caredit', romanize: true }, version: 5 })); localStorage.setItem('hibiq.caredit.mode', 'still') })
await p.goto(process.env.URL ?? 'http://127.0.0.1:5180')
const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'More ways to connect' }).click().then(() => p.getByRole('button', { name: 'Choose files' }).click())])
await ch.setFiles([resolve('tests/fixtures/tokyo-drift.lrc')])
await p.waitForTimeout(6000)
await p.mouse.move(700, 400); await p.mouse.move(60, 40); await p.locator('.ce-refresh').click()
await p.waitForTimeout(8000)
await ctx.close(); await b.close()
