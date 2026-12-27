// HibiQ 3.4 features in a plain browser (no desktop shell): no shortcut or mini sections, source
// order and Save .lrc (download) in Lyrics, Export/Import settings in Presets, mini capsule hover.
//   BASE=http://127.0.0.1:5192 node tests/features34-browser.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { BASE } from './url.mjs'
let bad = 0
const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m, x) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(BASE)
await demo(p).click()
await p.waitForTimeout(3000)
const tab = async (name) => {
  if (!(await p.locator('.menu-reveal.open').count())) { await p.mouse.move(300, 300); await p.locator('#menu-btn').click(); await p.waitForTimeout(1300) }
  await p.getByRole('tab', { name }).click()
  await p.waitForTimeout(600)
}
await tab('App')
ok((await p.locator('section[aria-label="System-wide shortcuts"], section[aria-label="Mini player"]').count()) === 0, 'no desktop-only sections in the browser')
await tab('Words')
ok((await p.locator('.fx-order li').count()) === 3, 'three lyric sources listed')
const dl = p.waitForEvent('download')
await p.getByRole('button', { name: 'Save lyrics as .lrc' }).click()
const d = await dl
const lrc = readFileSync(await d.path(), 'utf8')
ok(d.suggestedFilename().endsWith('.lrc') && /\[ti:Glasshouse Hours\]/.test(lrc), 'Save .lrc downloads in the browser', d.suggestedFilename())
await tab('Look')
const dl2 = p.waitForEvent('download')
await p.getByRole('button', { name: 'Export settings' }).click()
const j = JSON.parse(readFileSync(await (await dl2).path(), 'utf8'))
ok(j.schema === 1 && !j.shell, 'browser export has settings only', JSON.stringify(Object.keys(j)))
const chooser = p.waitForEvent('filechooser')
await p.getByRole('button', { name: 'Import settings' }).click()
await (await chooser).setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('not json') })
await p.waitForTimeout(400)
ok((await p.locator('.toast').allTextContents()).some((t) => /not valid JSON/.test(t)), 'bad file message')
// mini capsule in a browser: CSS hover path
const m = await ctx.newPage()
await m.setViewportSize({ width: 436, height: 112 })
await m.goto(BASE + '/#mini')
await m.waitForTimeout(1500)
const op = () => m.evaluate(() => getComputedStyle(document.querySelector('.mini-controls')).opacity)
ok((await op()) === '0', 'mini controls hidden at rest')
await m.mouse.move(200, 56)
await m.waitForTimeout(700)
ok((await op()) === '1', 'mini controls on hover')
ok(!errs.length, 'no page errors', errs.join(' | '))
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
