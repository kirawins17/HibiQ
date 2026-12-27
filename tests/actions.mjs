// Actions shown where they happen: small jobs pop a mark at the press, a queued song's cover flies into the queue button,
// repeats never pile up, and the stay loyal line needs Spotify itself.   node tests/actions.mjs http://127.0.0.1:5341 [outdir]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const out = process.argv.slice(2).find((a) => !/^https?:/.test(a)) ?? 'reference/3.17/actions'
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['clipboard-read', 'clipboard-write'] })
const p = await ctx.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(String(e)))
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
await demo(p).click(); await p.waitForTimeout(2500)
const mod = (path) => p.evaluateHandle((path) => { const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes(path)).pop() ?? path; return import(u) }, path)
const toasts = () => p.locator('.toast').count()
// lyric timing, pressed fast
await p.mouse.move(683, 700)
for (let i = 0; i < 6; i++) { await p.keyboard.press(']'); await p.waitForTimeout(60) }
ok(await p.locator('.afx-mark').count() === 1, 'six quick timing presses show one mark, not six')
ok((await p.locator('.afx-mark').textContent()).trim() === '+300 ms', `it shows the total (${(await p.locator('.afx-mark').textContent()).trim()})`)
ok(await toasts() === 0, 'and no pop-up at the top')
await p.screenshot({ path: `${out}/timing.png` })
await p.waitForTimeout(1500); ok(await p.locator('.afx-mark').count() === 0, 'and it is gone after a moment')
// like, from the bar
const like = p.getByRole('button', { name: 'Like', exact: true }).first()
await like.click(); await p.waitForTimeout(400)
const m = await p.evaluate(() => { const r = document.querySelector('.afx-mark').getBoundingClientRect(), l = document.querySelector('.like').getBoundingClientRect(); return { dx: Math.abs((r.left + r.right) / 2 - (l.left + l.right) / 2), above: r.bottom <= l.bottom } })
ok(m.dx < 40 && m.above && await toasts() === 0, `Like shows its mark at the heart (${m.dx.toFixed(0)} px aside)`)
await p.screenshot({ path: `${out}/like.png` })
await p.waitForTimeout(1400)
// a cover flies from where it is to the queue button
const fx = await mod('/src/state/actionFx.ts')
await p.mouse.move(683, 690); await p.waitForTimeout(300)
await fx.evaluate((x) => { const s = document.createElement('div'); s.id = 'from'; s.style.cssText = 'position:fixed;left:380px;top:180px;width:48px;height:48px'; document.body.append(s); x.flyToQueue({ title: 'Test', art: document.querySelector('.transport img')?.src }, 'queue', s) })
const path = []
for (let i = 0; i < 16; i++) { path.push(await p.evaluate(() => { const r = document.querySelector('.afx-cover')?.getBoundingClientRect(); return r && [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2), Math.round(r.width)] })); if (i === 4) await p.screenshot({ path: `${out}/fly.png` }); await p.waitForTimeout(45) }
const q = await p.evaluate(() => { const r = document.querySelector('[data-queue]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })
const seen = path.filter(Boolean), last = seen[seen.length - 1]
ok(Math.min(...seen.map((s) => s[1])) < 200 && Math.hypot(last[0] - q[0], last[1] - q[1]) < 30, `the cover lifts, then lands on the queue button (${seen[0]} to ${last}, button ${q.map(Math.round)})`)
await p.waitForTimeout(1500)
await fx.evaluate((x) => x.flyToQueue({ title: 'Test', art: document.querySelector('.transport img')?.src }, 'queue', document.getElementById('from')))
const says = await p.waitForFunction(() => { const e = document.querySelector('.afx-tag'); if (!e || +getComputedStyle(e).opacity < .9) return null; const r = e.getBoundingClientRect(), q = document.querySelector('[data-queue]').getBoundingClientRect(); return { t: e.textContent, above: r.bottom <= q.top + 2, dx: Math.abs((r.left + r.right) / 2 - (q.left + q.right) / 2) } }, null, { timeout: 4000 }).then((h) => h.jsonValue()).catch(() => null)
ok(says?.t === 'In the queue' && says.above && says.dx < 6, `and the button says so (${JSON.stringify(says)})`); await p.screenshot({ path: `${out}/landed.png` })
await p.waitForTimeout(1600); ok(await p.locator('.afx-x, .afx-tag').count() === 0, 'nothing is left behind')
await fx.evaluate((x) => { for (let i = 0; i < 12; i++) x.flyToQueue({ title: `S${i}` }, 'queue', document.getElementById('from')) })
ok(await p.locator('.afx-x').count() <= 5, 'twelve songs at once never fill the screen'); await p.waitForTimeout(3000)
// the same words twice: one pop-up
const t = await mod('/src/state/toast.ts')
await t.evaluate((x) => { x.showToast('Same words'); x.showToast('Same words'); x.showToast('Same words') }); await p.waitForTimeout(700)
ok(await toasts() === 1, 'the same pop-up asked for three times shows once')
ok(!errs.length, `no page errors ${errs.join(' | ')}`)
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
