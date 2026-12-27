// Everything is in the exe: with an empty data folder and no internet, every style, Vespera and the clips of both films open.
//   node tests/bundled-exe.mjs <exe> [a|b|rest] [pictures]      the styles in two halves; "rest" is Vespera and the films
import { readFileSync, readdirSync, mkdirSync } from 'node:fs'
import { demo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, part = 'a', pics] = process.argv.slice(2); let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
if (pics) mkdirSync(pics, { recursive: true })
const ids = [...readFileSync('src/state/settings.ts', 'utf8').match(/STYLE_IDS = \[([\s\S]*?)\]/)[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1])
const app = await launch(exe), w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)), errs = [], missing = []
try {
  await w.route((u) => !/(^|\.)localhost$/.test(u.hostname) && /^http/.test(u.protocol), (r) => r.abort('internetdisconnected'))
  w.on('response', (r) => r.status() >= 400 && /localhost/.test(r.url()) && missing.push(r.url())); w.on('pageerror', (e) => errs.push(e.message))
  await w.evaluate(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false }, version: 6 }))); await w.reload()
  await demo(w).waitFor({ timeout: 60000 })
  if (part === 'a') {
    ok(await w.evaluate(() => Object.keys(window.hibiq.packs?.all ?? {}).length === 0), 'nothing is listed as a download')
    ok(await w.locator('.topo[data-home]').count() === 1 && await w.locator('.edge-under').count() > 0 && await w.locator('.connect-mark img').evaluate((i) => i.naturalWidth > 0), 'the start page: logo, height lines, a ring of light')
    ok(!/account|client id/i.test(await w.locator('main.start').innerText()), 'no Spotify account')
    if (pics) await w.screenshot({ path: `${pics}/start.png` })
  }
  await demo(w).click(); await sleep(2500)
  if (part !== 'rest') for (const id of ids.filter((_, i) => i % 2 === (part === 'a' ? 0 : 1))) {
    await w.evaluate((s) => window.__hibiqSetStyle(s), id)
    await w.waitForFunction((s) => document.querySelector('.app').dataset.style === s && !document.querySelector('.sl[data-on]'), id, { timeout: 40000 }); await sleep(1300)
    const dead = await w.evaluate(() => [...document.querySelectorAll('.stage img')].filter((i) => i.complete && !i.naturalWidth && !i.hidden && i.src.includes('localhost')).length)
    ok(!dead && !(await w.getByRole('button', { name: 'Switch to Karaoke' }).count()), `${id} opens`); if (pics) await w.screenshot({ path: `${pics}/${id}.png` })
  }
  else {
    for (const dir of readdirSync('public', { recursive: true }).map(String).filter((f) => /\.(webm|mp4)$/.test(f)).reduce((m, f) => m.set(f.split(/[\\/]/)[0], [...(m.get(f.split(/[\\/]/)[0]) ?? []), f.replaceAll('\\', '/')]), new Map())) {
      const lost = await w.evaluate(async (l) => { const o = []; for (const f of l) { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; const good = await new Promise((r) => { v.onloadeddata = () => r(true); v.onerror = () => r(false); setTimeout(r, 8000, false); v.src = `/${f}` }); if (!good) o.push(f); v.removeAttribute('src'); v.load() } return o }, dir[1])
      ok(!lost.length, `${dir[0]}: ${dir[1].length} videos play ${lost.slice(0, 3)}`)
    }
    await w.evaluate(() => window.__hibiqSetStyle('ipod')); await w.locator('.ipod-menu').waitFor({ timeout: 40000 }); await sleep(1500); await w.locator('.ipod-menu').click()
    const f = await (await w.waitForSelector('iframe[title*="Vespera"]', { timeout: 40000 })).contentFrame()
    await f.locator('#g-med').click({ timeout: 40000 }); await f.waitForFunction(() => window.vespera?.on, null, { timeout: 60000 }); await sleep(3000)
    ok(await f.evaluate(() => !!document.querySelector('canvas')), 'Vespera opens'); if (pics) await w.screenshot({ path: `${pics}/vespera.png` })
  }
  ok(!missing.length, `no file is missing ${[...new Set(missing)].slice(0, 4)}`); ok(!errs.length, `no page errors ${[...new Set(errs)].slice(0, 3)}`)
} catch (e) { ok(false, e.message.split('\n')[0]) }
await app.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
