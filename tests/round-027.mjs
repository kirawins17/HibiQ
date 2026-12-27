// The start page, the edge light, achievements, the record crate and the way out, each with a picture.
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { demo } from './_demo.mjs'
import { BASE } from './url.mjs'
const OUT = 'tests/shots/round-027'; mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const open = async (state = {}) => {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  p.setDefaultTimeout(9000)
  p.on('console', (m) => { if (m.type() === 'error' && /Error:|error occurred/.test(m.text())) console.log('  console:', m.text().slice(0, 260)) })
  p.on('pageerror', (e) => { bad++; console.log('FAIL page error', e.message) })
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((s) => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem('hibiq.settings', JSON.stringify({ state: s, version: 6 })) } }, { startupIntro: false, ...state })
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.getByRole('button', { name: 'Follow this PC' }).waitFor({ timeout: 40000 })
  return p
}
const glow = (p) => p.evaluate(() => [...document.querySelectorAll('.edge-light, .edge-light *')].map((e) => e.getAttribute('style') ?? '').join(' ').toLowerCase().includes('255, 43, 43'))
const jobs = {
  start: async () => {
    const p = await open({ border: { on: true, animation: 'chase', colorSource: 'album' } }); await p.waitForTimeout(1200)
    ok(await p.getByRole('button', { name: /demo/i }).count() === 0, 'no demo on the start page')
    ok(await glow(p), 'red to orange while nothing plays'); await p.screenshot({ path: `${OUT}/start.png` })
    await p.getByRole('button', { name: 'Credits' }).click(); await p.locator('.cr-pop .cr-card').first().waitFor(); await p.waitForTimeout(1400); await p.screenshot({ path: `${OUT}/credits.png` })
    ok(/Thank you to everyone/.test(await p.locator('.cr-pop').innerText()) && await p.locator('.cr-pop .cr-card').count() > 28, 'Credits lists everyone and says thank you'); await p.keyboard.press('Escape'); await p.waitForTimeout(900); ok(await p.locator('.cr-pop').count() === 0 && await p.evaluate(() => document.activeElement?.matches('.start-credits') && !document.querySelector('.app [inert]:not(.qdial, .game-layer, .transport, .dock-nav)')), 'Escape closes it, gives the page back and returns to its button')
    await demo(p).click(); await p.waitForTimeout(2500); ok(!(await glow(p)), 'the album colours once a song is on'); await p.screenshot({ path: `${OUT}/playing.png` }); await p.close()
  },
  badge: async () => {
    const p = await open(); await demo(p).click(); await p.waitForTimeout(1500)
    await p.evaluate(async () => { const a = await import('/src/core/achievements.ts'); a.useAchievements.setState({ unlocked: { 'pest-control': Date.now(), 'still-dre': Date.now(), 'tokyo-drift': Date.now() } }); (await import('/src/core/eggs.ts')).useEggStage.setState({ badge: 'tokyo-drift' }) })
    await p.locator('.ach-badge').waitFor(); ok(true, 'the achievement drops in')
    for (const [n, t] of [['1', 250], ['2', 250], ['3', 1500]]) { await p.waitForTimeout(t); await p.screenshot({ path: `${OUT}/badge${n}.png`, clip: { x: 240, y: 0, width: 800, height: 300 } }) }
    await p.locator('.ach-badge').waitFor({ state: 'detached' })
    await p.keyboard.press('p'); await p.waitForTimeout(1200)
    await p.locator('button[aria-label^="Achievements"]').first().click(); await p.waitForTimeout(900); await p.screenshot({ path: `${OUT}/achievements.png` }); ok(await p.locator('.ach-item.on').count() === 3, 'the earned ones are lit'); await p.close()
  },
  vinyl: async () => {
    const p = await open({ style: 'vinyl' }); await demo(p).click(); await p.waitForTimeout(1500)
    await p.evaluate(async () => { const r = await import('/src/state/records.ts'); const ids = ['60ItHLz5WEA', 'dQw4w9WgXcQ', 'fJ9rUzIMcZQ', 'kXYiU_JCYtU', 'hTWKbfoikeg']; r.useRecords.setState({ list: Array.from({ length: 14 }, (_, i) => ({ title: `Song ${i}`, artist: 'Act', art: `https://i.ytimg.com/vi/${ids[i % 5]}/mqdefault.jpg`, at: i })) }) })
    await p.waitForTimeout(2500); await p.screenshot({ path: `${OUT}/vinyl.png` }); const c = await p.locator('.vc-box').boundingBox(); await p.screenshot({ path: `${OUT}/crate.png`, clip: { x: c.x - 30, y: c.y - 30, width: c.width + 90, height: c.height + 70 } })
    await p.locator('.vc-box').click(); await p.waitForTimeout(700); ok(await p.locator('.vc-row').count() === 1, 'the crate opens'); await p.close()
  },
  leave: async () => {
    const p = await open(); await p.evaluate(() => { window.__un = []; window.hibiq = new Proxy({ onNowPlaying: () => () => {}, uninstall: async (s) => (window.__un.push(s), true) }, { get: (o, k) => o[k] ?? (String(k).startsWith('on') ? () => () => {} : undefined) }) }); await demo(p).click(); await p.waitForTimeout(1200)
    await p.evaluate(async () => (await import('/src/state/intents.ts')).requestMenuSection('app')); await p.keyboard.press('p'); await p.waitForTimeout(1300)
    const red = p.locator('.un-box .un-red'); await red.scrollIntoViewIfNeeded(); await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/leave0.png` }); const last = await p.evaluate(() => { const x = document.querySelector('.un-box'); const b = x.getBoundingClientRect(); return [...x.parentElement.children].every((e) => e === x || e.getBoundingClientRect().bottom <= b.top + 2 || e.getBoundingClientRect().height === 0) }); ok(last, 'it is the very last thing in the App tab')
    await red.hover(); await p.waitForTimeout(600); await p.screenshot({ path: `${OUT}/leave1.png` })
    await red.click(); await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/leave2.png` }); ok(await p.evaluate(() => document.activeElement?.textContent) === 'Keep HibiQ', 'Keep HibiQ is the one in focus')
    await p.getByRole('button', { name: 'Keep HibiQ' }).click(); ok((await p.evaluate(() => [...new Set(window.__un)].join())) === 'can' && await p.evaluate(() => localStorage.length > 0), 'keeping it touches nothing')
    await red.click(); await p.locator('.un').waitFor(); await p.keyboard.press('Escape'); await p.waitForTimeout(400); ok(await p.locator('.un').count() === 0, 'Escape backs out')
    await red.click(); await p.locator('.un .un-red').click(); await p.waitForTimeout(1500); await p.screenshot({ path: `${OUT}/leave3.png` }); ok(await p.locator('.un-close').isDisabled(), 'Close waits'); await p.keyboard.press('Escape'); ok(await p.locator('.un').count() === 1, 'no way out half way')
    await p.waitForSelector('.un-work[data-done]'); await p.waitForTimeout(350); await p.screenshot({ path: `${OUT}/leave4.png` }); await p.waitForTimeout(1200); await p.screenshot({ path: `${OUT}/leave5.png` })
    await p.locator('.un-close').click(); ok((await p.evaluate(() => [...new Set(window.__un)].join())) === 'can,clean,go', 'clean, then go'); await p.close()
  },
}
const only = process.argv.slice(2).filter((a) => jobs[a])
await Promise.all((only.length ? only : Object.keys(jobs)).map((k) => jobs[k]().catch(async (e) => { for (const [i, c] of b.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `${OUT}/fail-${k}-${i}.png` }).catch(() => {}); bad++; console.log('FAIL', k, String(e.message).split('\n').slice(0, 3).join(' ')) })))
await b.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
