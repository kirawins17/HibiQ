// Low power mode: by hand, on a low battery and from the command palette. No glass, no decorative motion, less work done;
// the lyrics keep going.   node tests/low-power.mjs http://127.0.0.1:5341 [outdir]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const out = process.argv.slice(2).find((a) => !/^https?:/.test(a)) ?? 'reference/3.19/low-power'
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1440, height: 860 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => { const e = new EventTarget(); Object.assign(e, { charging: true, level: 1 }); window.__battery = (c, l) => { e.charging = c; e.level = l; e.dispatchEvent(new Event('chargingchange')); e.dispatchEvent(new Event('levelchange')) }; navigator.getBattery = async () => e })
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
await demo(p).click(); await p.waitForTimeout(3000)
const lite = () => p.evaluate(() => document.documentElement.hasAttribute('data-lite'))
const cdp = await p.context().newCDPSession(p); await cdp.send('Performance.enable')
const cost = async () => { const g = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])); await p.mouse.move(720, 700); const a = await g(); await p.waitForTimeout(4000); const z = await g(); return (z.TaskDuration - a.TaskDuration) / 4 * 100 }
ok(!(await lite()), 'plugged in: full effects'); await p.screenshot({ path: `${out}/full.png` }); const full = await cost()
await p.evaluate(() => window.__battery(false, .8)); await p.waitForTimeout(300); ok(!(await lite()), 'on battery with 80 percent: still full effects')
await p.evaluate(() => window.__battery(false, .2)); await p.waitForTimeout(700); ok(await lite(), 'at 20 percent it comes on by itself'); ok(await p.locator('.toast', { hasText: 'Battery is low' }).count() === 1, 'and says so once')
await p.waitForTimeout(6000)
const s = await p.evaluate(() => { const vis = [...document.querySelectorAll('*')].filter((e) => e.getClientRects().length); return { glass: vis.filter((e) => getComputedStyle(e).backdropFilter !== 'none').map((e) => e.className).slice(0, 4), moving: document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).map((a) => a.animationName + ':' + a.effect.target?.className).slice(0, 8) } })
ok(!s.glass.length, `no glass blur anywhere (${s.glass})`); console.log('     endless animations left:', JSON.stringify(s.moving))
await p.screenshot({ path: `${out}/lite.png` }); const low = await cost(); ok(low < full * .7, `the page does clearly less work: ${full.toFixed(1)} percent of a core, then ${low.toFixed(1)}`)
const words = () => p.evaluate(() => document.querySelector('.style-wrap')?.innerText.length ?? 0); const w1 = await p.evaluate(() => window.__hibiqProbe().position); await p.waitForTimeout(1500); ok(await words() > 0 && await p.evaluate(() => window.__hibiqProbe().position) > w1 + 1000, 'the lyrics keep going')
await p.evaluate(() => window.__battery(true, .2)); await p.waitForTimeout(500); ok(!(await lite()), 'the charger brings the effects back')
await p.keyboard.press('Control+k'); await p.waitForTimeout(500); await p.keyboard.type('battery'); await p.waitForTimeout(400); await p.keyboard.press('Enter'); await p.waitForTimeout(700); ok(await lite(), 'the command palette turns it on')
await p.keyboard.press('Escape'); await p.waitForTimeout(1500); if (!(await p.locator('#hibiq-menu.open').count())) { await p.keyboard.press('Escape'); await p.waitForTimeout(1500) }
await p.locator('.ks-strip').click(); await p.waitForTimeout(1600); await p.screenshot({ path: `${out}/menu.png` }); await p.locator('.ks-link', { hasText: 'App' }).click(); await p.waitForTimeout(1200); await p.locator('.ks-strip').click(); await p.waitForTimeout(1600); await p.locator('.ks-part', { hasText: 'Player' }).click(); await p.waitForTimeout(1000)
const row = p.getByRole('radiogroup', { name: 'Low power mode' }).or(p.getByRole('group', { name: 'Low power mode' })); await row.first().scrollIntoViewIfNeeded(); await p.screenshot({ path: `${out}/setting.png` })
await row.getByText('Off', { exact: true }).click(); await p.waitForTimeout(500); ok(!(await lite()), 'the menu turns it off'); await p.evaluate(() => window.__battery(false, .05)); await p.waitForTimeout(400); ok(!(await lite()), 'and Off stays off on a low battery')
ok(!errs.length, `no page errors ${errs.join(' | ')}`); await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
