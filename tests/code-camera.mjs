// The Regular / Zoom switch on the Code style: where it sits, that it works by mouse and keyboard, and
// that it and the menu's Camera control always agree.  BASE=http://127.0.0.1:5491 node tests/code-camera.mjs [folder]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE, args } from './url.mjs'
const out = args[0]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
let bad = 0
const check = (ok, what) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what) }
for (const [width, height] of [[1280, 800], [900, 600], [600, 900]]) {
  const p = await (await b.newContext({ viewport: { width, height } })).newPage()
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'code', startupIntro: false }, version: 5 })))
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await demo(p).click({ timeout: 90000 })
  await p.waitForSelector('.code-cam', { timeout: 60000 })
  const wake = async () => { await p.mouse.move(width / 2, height / 2); await p.mouse.move(width / 2 + 6, height / 2); await sleep(700) }
  await wake()
  const at = `${width}x${height}`
  const zoomed = () => p.evaluate(() => !!document.querySelector('.code.zoom'))
  const pressed = () => p.locator('.code-cam [aria-pressed=true]').innerText()
  check(!(await zoomed()) && (await pressed()) === 'Regular', `${at} opens on Regular`)
  const hits = await p.evaluate(() => {
    const r = (e) => e.getBoundingClientRect(), a = r(document.querySelector('.code-cam'))
    return [...document.querySelectorAll('.transport, .dock-nav, [class*="dial"], .ide')].filter((e) => { const x = r(e); return x.width && a.left < x.right && a.right > x.left && a.top < x.bottom && a.bottom > x.top }).map((e) => e.className)
  })
  check(!hits.length, `${at} touches nothing ${hits.join()}`)
  if (out) await p.screenshot({ path: `${out}/code-regular-${at}.png` })
  await p.locator('.code-cam').getByRole('button', { name: 'Zoom' }).click(); await sleep(900)
  check(await zoomed(), `${at} Zoom by mouse`)
  if (out) await p.screenshot({ path: `${out}/code-zoom-${at}.png` })
  await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Enter'); await sleep(300)
  check(!(await zoomed()), `${at} Regular by keyboard`)
  if (width === 1280) {
    await wake(); await p.locator('#menu-btn').click(); await sleep(1200); await p.locator('[role=tab]').nth(2).click(); await sleep(700)
    const cam = p.locator('#hibiq-menu')
    await cam.getByText('Zoom', { exact: true }).last().click(); await sleep(400)
    check((await zoomed()) && (await p.evaluate(() => document.querySelector('.code-cam [aria-pressed=true]').textContent)) === 'Zoom', 'the menu moves the switch')
    check(await cam.getByText('Regular', { exact: true }).count() === 1 && await cam.getByText('Normal', { exact: true }).count() === 0, 'the menu says Regular too')
    await p.keyboard.press('Escape'); await sleep(1200)
    await p.waitForFunction(() => document.querySelector('.app.idle') && getComputedStyle(document.querySelector('.code-cam')).opacity === '0', null, { timeout: 20000 }).then(() => check(true, 'hides with the other controls'), () => check(false, 'hides with the other controls'))
  }
  await p.context().close()
}
{
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })).newPage()
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'code', startupIntro: false, overrides: { code: { codeZoom: true } } }, version: 5 })))
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await demo(p).click({ timeout: 90000 })
  await p.waitForSelector('.code', { timeout: 60000 }); await sleep(800)
  check(await p.locator('.code-cam').count() === 0 && await p.locator('.code.zoom').count() === 0, 'reduced motion: Regular, and no switch that would do nothing')
}
await b.close(); process.exit(bad ? 1 : 0)
