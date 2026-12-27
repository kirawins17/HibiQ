// Drive & Listen: the credit card plays only when you switch to the style (not on launch), a real
// drive video, three cities through the picker, the local radio (on, island, pause with the song,
// off, off when leaving the style), the persistent credit, and the offline fallback.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const errs = []
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const open = async (style, block = false) => {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
  p.on('pageerror', (e) => errs.push(String(e)))
  if (block) await p.route(/youtube\.com|ytimg|googlevideo/, (r) => r.abort())
  await p.addInitScript((style) => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style }, version: 5 })) } }, style)
  await p.goto('http://127.0.0.1:5173')
  await demo(p).click()
  return p
}
const radio = (p) => p.evaluate(() => window.__radio.useRadio.getState().status)

// launching straight into Drive & Listen: no intro
const l = await open('drive')
await l.waitForTimeout(1200)
ok((await l.locator('.drive-intro').count()) === 0, 'no credit card when the app opens on Drive & Listen')
await l.close()

// switching to it: intro once
const p = await open('reel')
await p.waitForTimeout(1500)
await p.keyboard.press('4') // the 4th style is Drive & Listen
await p.waitForTimeout(700)
ok(await p.locator('.drive-intro').isVisible(), 'credit card shows when you switch to it')
ok((await p.locator('.drive-intro').textContent()).includes('Erkam Şeker'), 'card names Drive & Listen and its maker')
await p.waitForTimeout(3000)
ok((await p.locator('.drive-intro').count()) === 0, 'card gone after 3 s')
ok((await p.locator('.drive-credit').textContent()).includes('Drive & Listen'), 'credit stays on screen')
await p.waitForSelector('.drive.rolling', { timeout: 15000 }).catch(() => {})
ok(await p.locator('.drive.rolling').count(), 'a drive video is playing')

// radio
await p.mouse.move(400, 300)
await p.locator('.dc-radio', { hasText: 'radio' }).first().click()
await p.waitForTimeout(600)
ok(await p.locator('.island').isVisible(), 'radio on: island drops in')
let st = ''
for (let i = 0; i < 30 && !['playing', 'error'].includes(st); i++) { await p.waitForTimeout(500); st = await radio(p) }
console.log('  radio status after tuning:', st, await p.evaluate(() => window.__radio.useRadio.getState().station?.n))
ok(st === 'playing' || st === 'error', 'radio either plays or reports it is unavailable (never silent)')
await p.screenshot({ path: 'reference/drive-island.png' })
if (st === 'playing') {
  await p.keyboard.press('Space')
  await p.waitForTimeout(500)
  ok((await radio(p)) === 'paused', 'pausing the song pauses the radio')
  await p.keyboard.press('Space')
  await p.waitForTimeout(2500)
  ok(['playing', 'loading'].includes(await radio(p)), 'playing the song resumes it')
}
await p.locator('.island').hover()
await p.waitForTimeout(400)
await p.screenshot({ path: 'reference/drive-island-open.png' })
await p.getByRole('button', { name: 'Turn local radio off' }).first().click()
await p.waitForTimeout(800)
ok((await radio(p)) === 'off' && (await p.locator('.island').count()) === 0, 'stop turns it off and the island leaves')
await p.mouse.move(400, 300)
await p.locator('.dc-radio', { hasText: 'radio' }).first().click()
await p.waitForTimeout(500)
await p.keyboard.press('1')
await p.waitForTimeout(800)
ok((await radio(p)) === 'off', 'leaving the style turns the radio off')
await p.keyboard.press('4')
await p.waitForTimeout(4200)

for (const name of ['Tokyo', 'Paris', 'New York City']) {
  await p.mouse.move(400, 300)
  await p.locator('.dc-city').click()
  await p.getByRole('textbox', { name: 'Search cities' }).fill(name)
  await p.locator('.dp-list button', { hasText: name }).first().click()
  await p.waitForTimeout(400)
  ok((await p.locator('.dc-city b').textContent()) === name, `picked ${name}`)
  await p.waitForSelector('.drive.rolling', { timeout: 15000 }).catch(() => {})
  ok((await p.locator('.drive.rolling').count()) > 0, `${name} drive loaded`)
  ok((await p.locator('.drive-intro').count()) === 0, `no intro on a city change`)
}
ok(JSON.parse(await p.evaluate(() => localStorage.getItem('hibiq.drive'))).city === 'New York City', 'city remembered')
await p.close()

const q = await open('drive', true)
await q.waitForTimeout(12000)
ok(await q.locator('.drive-fallback').isVisible(), 'offline: quiet night-road fallback instead of a broken player')
await q.close()
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no page errors')
await b.close()
process.exit(fails ? 1 : 0)
