// The Pest control form end to end against a test project (never the live one): fill in, send, stamp, list.
//   PEST_LIVE_REF=<project ref> makes sure that one project is never asked
//   VITE_PEST_URL=https://<ref>.supabase.co npx vite --port 5343, then node tests/pest-form.mjs [url] [picture folder]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
const [url = 'http://127.0.0.1:5343', pics = 'reference/pest'] = process.argv.slice(2); mkdirSync(pics, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] }), ctx = await b.newContext({ viewport: { width: 1280, height: 860 } }), p = await ctx.newPage(), errs = []
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
p.on('pageerror', (e) => errs.push(e.message)); await p.route(/__nowplaying/, (r) => r.abort()); if (process.env.PEST_LIVE_REF) await p.route((u) => u.href.includes(process.env.PEST_LIVE_REF), (r) => { errs.push('asked the live project'); return r.abort() })
await p.addInitScript(() => { localStorage.setItem('hibiq.welcomed', '1'); if (!localStorage.getItem('hibiq.settings')) localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false }, version: 6 })) })
const enter = async () => { await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }); await demo(p).click(); await p.waitForTimeout(2500); await p.mouse.move(600, 400); await p.mouse.move(640, 410, { steps: 3 }); await p.waitForTimeout(400); await p.click('#menu-btn'); await p.waitForTimeout(1300); await p.getByRole('button', { name: /pest control/i }).or(p.getByRole('tab', { name: /pest control/i })).first().click(); await p.waitForTimeout(900) }
await enter(); const F = p.locator('.pest')
ok(await F.locator('.pest-kind').count() === 4 && await F.locator('.pest-field').count() === 3, 'four tiles, and for a bug title, words and steps'); await p.screenshot({ path: `${pics}/form.png` })
await F.getByRole('button', { name: 'Send it' }).click(); ok(/short title/.test(await F.locator('.pest-error').innerText()), 'without a title it says so, and nothing goes out')
await F.locator('.pest-kind').nth(0).click(); await p.keyboard.press('ArrowRight'); ok(await F.locator('input[value=look]').isChecked(), 'the tiles work with the arrow keys'); await F.locator('.pest-kind').nth(3).click()
ok(await F.getByText('HibiQ may show this').count() === 1 && await F.locator('.pest-field').count() === 3, 'fan art asks for a name and permission, not for steps')
await F.locator('.pest-field input').first().fill('Test: a drawn Q'); await F.locator('textarea').first().fill('Größe, 歌 and a "quote"')
// a picture with a place hidden in it
const jpg = await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#c00'; g.fillRect(0, 0, 900, 600); g.fillStyle = '#fff'; g.font = '700 400px serif'; g.fillText('Q', 300, 450); const u = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg'))).arrayBuffer()); return [...u] })
const secret = Buffer.from('Exif\0\0SECRETPLACE 43.65N 79.38W'), seg = Buffer.concat([Buffer.from([0xff, 0xe1, 0, secret.length + 2]), secret]), withPlace = Buffer.concat([Buffer.from(jpg.slice(0, 2)), seg, Buffer.from(jpg.slice(2))]); writeFileSync(`${pics}/in.jpg`, withPlace)
await F.locator('input[type=file]').setInputFiles(`${pics}/in.jpg`); await F.locator('.pest-image img').waitFor({ timeout: 10000 }); const out = await F.locator('.pest-image img').evaluate(async (i) => new TextDecoder('latin1').decode(await (await fetch(i.src)).arrayBuffer())); ok(withPlace.includes('SECRETPLACE') && !out.includes('SECRETPLACE'), 'the place hidden in the picture is gone before it is sent')
await F.locator('summary').click(); await p.waitForTimeout(300); ok(/HQ-/.test(await F.locator('dl').innerText()), 'everything that is sent can be seen'); await p.screenshot({ path: `${pics}/filled.png` })
await enter(); ok(await F.locator('.pest-field input').first().inputValue() === 'Test: a drawn Q', 'an unsent report is still there after a restart'); await F.locator('input[type=file]').setInputFiles(`${pics}/in.jpg`); await F.locator('.pest-image img').waitFor()
await ctx.setOffline(true); await F.getByRole('button', { name: 'Send it' }).click(); await F.locator('.pest-error').waitFor(); ok(/No connection/.test(await F.locator('.pest-error').innerText()), 'offline it says so and keeps it'); await ctx.setOffline(false)
await F.getByRole('button', { name: 'Send it' }).click(); await F.locator('.pest-stamp').waitFor({ timeout: 30000 }); ok(/caught it/i.test(await F.locator('.pest-stamp').innerText()) && !/picture did not/.test(await F.locator('.pest-sent').innerText()), 'sent: the stamp, with the report ID')
await F.locator('.pest-mine li').waitFor({ timeout: 15000 }); ok(/Test: a drawn Q[\s\S]*Received/.test(await F.locator('.pest-mine').innerText()), 'and My reports shows it as Received'); await p.waitForTimeout(700); await p.screenshot({ path: `${pics}/sent.png` })
await p.setViewportSize({ width: 640, height: 800 }); await p.waitForTimeout(600); ok(await F.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'it fits a narrow window'); await p.setViewportSize({ width: 1280, height: 860 })
writeFileSync(`${pics}/id.json`, await p.evaluate(() => JSON.stringify({ id: localStorage.getItem('hibiq.pest.id'), key: localStorage.getItem('hibiq.pest.key') })))
await ctx.storageState({ path: `${pics}/state.json` }); ok(!errs.length, `no errors ${errs.join(' | ')}`); await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
