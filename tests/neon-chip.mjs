// Neon: screenshot with the Bass + space pop-up open. Usage: node tests/neon-chip.mjs [port]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage()
await p.addInitScript(() => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'neon' }, version: 5 })) })
await p.goto(`http://127.0.0.1:${process.argv[2] ?? 5178}`)
await demo(p).click(); await p.waitForTimeout(3000)
await p.mouse.move(600, 300); await p.waitForTimeout(500); await p.click('.sfx-more'); await p.waitForTimeout(1000)
await p.screenshot({ path: 'reference/neon-room-chip.png' }); await b.close()
