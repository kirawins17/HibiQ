// The menu of 22 December: after a pick its panel tucks away by itself, pages stand in columns.
// node tests/menu-319.mjs [url] [chromium|webkit] [picture folder]
import { demo } from './_demo.mjs'
import * as pw from 'playwright'
const [url = 'http://127.0.0.1:5341', engine = 'chromium', pics] = process.argv.slice(2)
const b = await pw[engine].launch(engine === 'chromium' ? { args: ['--mute-audio'] } : {})
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const errs = []
async function start(state, w = 1440, h = 900) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => { for (const e of ['click', 'keydown']) addEventListener(e, () => { window.__pick = performance.now() }, true) })
  p.on('pageerror', (e) => (engine === 'webkit' && /AudioContext/.test(e)) || errs.push(String(e).slice(0, 200)))
  await p.addInitScript((s) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, ...s }, version: 6 })), state)
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await demo(p).click()
  await p.waitForTimeout(3000)
  await p.mouse.move(w / 2, h / 2); await p.mouse.move(w / 2 + 40, h / 2 + 9, { steps: 3 }); await p.waitForTimeout(400)
  await p.click('#menu-btn'); await p.waitForTimeout(1300)
  return p
}
const out = (p) => p.locator('.ks[data-open]').count()
const names = async (p) => { await p.click('.ks-strip'); await p.waitForTimeout(2200) }
const link = (id) => `.ks-link[aria-controls="ks-${id}"]`
// counted in the page, from the pick itself: a slow click must not eat into it
const closes = async (p) => { await p.waitForFunction(() => !document.querySelector('.ks[data-open]'), null, { timeout: 9000 }).catch(() => {}); return p.evaluate(() => Math.round(performance.now() - window.__pick)) }

const p = await start({ lowPower: 'off', reducedMotion: 'off' })
await names(p); await p.waitForTimeout(2500)
ok(await out(p) === 1, 'the panel waits as long as nothing is picked')
await p.hover(link('text')); await p.waitForTimeout(1300)
ok(await p.evaluate(() => !document.querySelector('.ks filter') && [...document.querySelectorAll('.ks-word, .ks-menu')].every((e) => !e.style.filter)), 'nothing melts')
if (pics) await p.screenshot({ path: `${pics}/${engine}-hover.png` })
await p.click(link('text'))
let ms = await closes(p)
ok(ms > 350 && ms < 900, `a pick tucks the panel away by itself (${ms} ms)`)
await p.waitForTimeout(1200)
ok(await p.evaluate(() => document.querySelector('#hibiq-menu').classList.contains('open') && !!document.querySelector('.mn-card[data-state=active] [data-part=text]')), 'and Words is on show, the menu still open')
if (pics) await p.screenshot({ path: `${pics}/${engine}-words.png` })
await names(p); await p.click(link('light')); await p.waitForTimeout(150)
await p.hover('#ks-light .ks-part >> nth=1', { force: true }); ms = await closes(p)
ok(ms < 700, `a pointer going on over its parts does not hold it open (${ms} ms)`)
await names(p)
await p.click('#ks-light .ks-part >> nth=1', { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(400)
ok(await out(p) === 0, 'a part closes at once')
await names(p); await p.click(link('light')); ms = await closes(p)
ok(ms < 1300, `the name that is already open closes it too (${ms} ms)`)
await names(p); await p.click(link('app')); if (await out(p)) await p.keyboard.press('Escape'); await p.waitForTimeout(400)
if (!(await p.locator('#hibiq-menu.open').count())) { await p.mouse.move(700, 400); await p.waitForTimeout(400); await p.click('#menu-btn'); await p.waitForTimeout(1300) } // a slow machine: the panel was gone already, so Esc closed the menu
await names(p); await p.waitForTimeout(600)
ok(await out(p) === 1, 'no old count closes a panel that was opened again')
await p.focus(link('style')); await p.keyboard.press('Enter'); ms = await closes(p)
const late = await p.evaluate(async () => { const t = performance.now(); while (!document.activeElement?.classList.contains('ks-strip')) { if (performance.now() - t > 500) return 999; await new Promise(requestAnimationFrame) } return Math.round(performance.now() - t) }) // the focus follows just after the panel shuts
ok(ms < 1300 && late < 100, `by keyboard too, and the focus lands on the strip (${ms} ms, ${late} ms later)`)
await p.waitForTimeout(900)

for (const [w, h, cols] of [[2560, 1300, 3], [1440, 900, 3], [1100, 720, 2], [700, 800, 1]]) {
  await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(500)
  for (const [id, sel] of [['light', 'edge'], ['text', 'sync'], ['together', 'together'], ['app', 'game']]) {
    await p.click('.ks-strip'); await p.waitForTimeout(1500); await p.click(link(id)); await closes(p); await p.waitForTimeout(700)
    const r = await p.evaluate(() => {
      const c = document.querySelector('.mn-card[data-state=active]'), k = c.getBoundingClientRect()
      const ps = [...c.querySelectorAll(':scope > .mn-part')].map((n) => n.getBoundingClientRect())
      const over = ps.some((a, i) => ps.some((q, j) => j > i && a.left < q.right - 1 && q.left < a.right - 1 && a.top < q.bottom - 1 && q.top < a.bottom - 1))
      const spill = [...c.querySelectorAll('*')].filter((n) => n.getClientRects().length && n.getBoundingClientRect().right > k.right + 2).length
      return { cols: new Set(ps.filter((x) => Math.abs(x.top - ps[0].top) < 3).map((x) => Math.round(x.left))).size, over, spill, wide: c.scrollWidth > c.clientWidth + 1, used: Math.max(...ps.map((x) => x.right)) - ps[0].left, room: k.width }
    })
    const want = id === 'app' ? Math.min(cols, 2) : cols
    ok(r.cols === want && !r.over && !r.spill && !r.wide, `${w}x${h} ${id}: ${r.cols} beside each other, nothing overlaps or sticks out ${r.cols === want && !r.over && !r.spill && !r.wide ? '' : JSON.stringify(r)}`)
    if (pics) await p.screenshot({ path: `${pics}/${engine}-${w}-${id}.png` })
  }
}
await p.close()

const q = await start({ lowPower: 'on' }, 1280, 720)
await names(q)
await q.click(link('text')); ms = await closes(q)
ok(ms < 1300, 'and the panel still tucks itself away')
await q.close()
ok(!errs.length, `no page errors ${errs.join(' | ')}`)
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
