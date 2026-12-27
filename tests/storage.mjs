// The Storage section of the App page, with a stand-in shell: size, clearing, failure. node tests/storage.mjs [base]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'tests/shots/cache-bar'
mkdirSync(OUT, { recursive: true })
const base = process.argv[2] ?? process.env.URL ?? 'http://127.0.0.1:5341'
const link = (id) => `.ks-link[aria-controls="ks-${id}"]`
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] })
let bad = 0
const ok = (n, v) => { console.log(v ? 'PASS' : 'FAIL', n); if (!v) bad++ }
for (const fail of [false, true]) {
  const p = await b.newPage({ viewport: { width: 1153, height: 673 } })
  await p.addInitScript((fail) => {
    let size = 91 << 20
    const no = () => () => {}
    window.hibiq = {
      shell: true, onNowPlaying: no, command: async () => true, toggleMini() {}, expand() {}, publishStyles() {}, onShell: no, onDisplay: no, onShellPrefs: no,
      displayInfo: async () => null,
      shellPrefs: async () => ({ hotkeys: false, hotkeyList: [], mini: { size: 'medium', opacity: 0.9, snap: true } }),
      setShellPrefs: async () => null,
      webCache: (clear) => new Promise((yes, no) => setTimeout(() => { if (!clear) return yes(size); if (fail) return no(new Error('x')); size = 2 << 20; yes(size) }, clear ? 400 : 0)),
    }
  }, fail)
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(base)
  await demo(p).click()
  await p.waitForTimeout(2500); await p.mouse.move(600, 300); await p.mouse.move(640, 310, { steps: 3 }); await p.waitForTimeout(400) // the controls hide when nothing moves
  await p.click('#menu-btn'); await p.waitForTimeout(1300)
  await p.click('.ks-strip'); await p.waitForTimeout(2200)
  await p.click(link('app')); await p.waitForTimeout(900)
  const box = p.locator('section[aria-label="Storage"]')
  await box.waitFor({ timeout: 8000 }).catch(async () => { console.log(await p.evaluate(() => [...document.querySelectorAll('.mn h3, .mn [id]')].map((e) => e.id || e.textContent).join(' | '))); await p.screenshot({ path: 'tests/shots/storage-missing.png' }); process.exit(1) })
  await box.scrollIntoViewIfNeeded()
  const bar = box.locator('.cache-bar')
  await bar.waitFor()
  await p.waitForTimeout(2600)
  const shot = async (n) => { if (fail) return; const r = await bar.boundingBox(); await p.screenshot({ path: `${OUT}/${n}.png`, clip: { x: r.x - 24, y: r.y - 50, width: r.width + 48, height: 190 } }) }
  const px = () => bar.locator('canvas').evaluate((c) => c.toDataURL())
  ok('shows how full it is', (await bar.innerText()).includes('91 out of 100 MB'))
  await shot('rest')
  if (!fail) {
    const a = await px(); await p.waitForTimeout(500)
    ok('stands still when nothing touches it', a === await px())
    await bar.hover(); await p.waitForTimeout(500)
    ok('pointing at it asks to clear', await bar.getAttribute('data-asks') !== null)
    await shot('ask')
    await p.mouse.move(640, 12); await p.waitForTimeout(90); await shot('swing')
    const c = await px(); await p.waitForTimeout(120)
    ok('swings when the pointer leaves', c !== await px())
    await p.waitForTimeout(5000)
    const d = await px(); await p.waitForTimeout(400)
    ok('and comes to rest', d === await px())
    ok('pointing alone clears nothing', (await bar.innerText()).includes('91 out of 100 MB') && await bar.getAttribute('data-asks') === null)
  }
  await p.keyboard.press('Shift'); await bar.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(60)
  if (!(await bar.innerText()).includes('Clearing')) { await p.keyboard.press('Enter'); await p.waitForTimeout(60) }
  ok('Enter clears, and it says it is busy', (await bar.innerText()).includes('Clearing'))
  await p.waitForTimeout(3200)
  ok(fail ? 'says it failed' : 'drains to the new size', (await box.innerText()).includes(fail ? 'did not work' : '2 out of 100 MB'))
  await p.mouse.move(640, 12); await bar.blur(); await p.waitForTimeout(700); await shot('cleared')
  await p.close()
}
await b.close()
process.exit(bad ? 1 : 0)
