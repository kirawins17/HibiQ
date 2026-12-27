// Capture the Reel style at the same beat as the reference (line just completed, ring on) with the notch on.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--use-gl=angle'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'reel', overrides: { reel: { border: { notch: true } } } }, version: 1 })))
await p.goto('http://127.0.0.1:5173')
await demo(p).click()
await p.mouse.move(700, 450)
// "I count the windows, every one a moon": last word ends ~9.6 s; ring shows for ~0.9 s
await p.waitForTimeout(9750)
await p.screenshot({ path: 'reference/screens/reel-ring-notch.png' })
await p.waitForTimeout(3400)
await p.screenshot({ path: 'reference/screens/reel-stack.png' })
await b.close()
