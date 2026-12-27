// The style wheel (nothing loads while it turns, ticks, notch), press feedback on get, remove and uninstall, scrolling the
// picker, and Constellation's water (blur that moves, a ring for the biggest word only).
//   node tests/feel.mjs [wheel|press|scroll|water] [shots folder]      URL=http://127.0.0.1:5341
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { boot, play } from './kulosa-lib.mjs'
const [part = 'all', OUT = 'tests/shots/feel'] = process.argv.slice(2); mkdirSync(OUT, { recursive: true })
const U = process.env.URL ?? 'http://127.0.0.1:5341'
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const SONG = { id: 'test:feel', title: 'Glasshouse Hours', artist: 'HibiQ demo', album: 'Test', durationMs: 146_000, artUrl: '/egg/kulosa/night.webp' }
const open = async (more = {}, packs = false) => {
  const p = await b.newPage({ viewport: { width: 1440, height: 860 } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && /Error:/.test(m.text()) && p.errs.push(m.text().slice(0, 300)))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(({ more, packs }) => {
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, welcomed: true, ...more }, version: 6 }))
    window.__osc = []; const mk = AudioContext.prototype.createOscillator
    AudioContext.prototype.createOscillator = function () { const o = mk.call(this); window.__osc.push({ at: performance.now(), o }); return o }
    if (!packs) return
    const all = { neon: { size: 3e6, left: 0, want: true, have: true }, vinyl: { size: 4e6, left: 4e6, want: false, have: false } }
    window.__calls = []
    window.hibiq = new Proxy({ packs: { all, on: () => () => {}, get: (id, cb) => new Promise((r) => { let n = 0; const t = setInterval(() => { n += 5e5; cb(n); if (n >= 4e6) { clearInterval(t); r() } }, 90) }), drop: async (id) => { window.__calls.push(`drop ${id}`); window.__have = false } }, uninstall: async (a) => { window.__calls.push(a); return true } }, { get: (o, k) => o[k] ?? (k === 'then' ? undefined : () => { const f = () => {}; f.then = f.catch = f.finally = () => f; return f }) }) // the rest of the shell never answers
  }, { more, packs })
  await p.goto(U); await p.waitForTimeout(2200); await boot(p); return p
}
const style = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('hibiq.settings')).state.style)

const openMenu = async (p, id) => {
  if (!(await p.locator('#hibiq-menu.open').count())) { await p.mouse.move(700, 400); await p.waitForTimeout(300); await p.click('#menu-btn', { timeout: 5000 }).catch(async (e) => { await p.screenshot({ path: `${OUT}/stuck.png` }); throw new Error(`${e.message.split('\n')[0]} ${p.errs[0]}`) }); await p.waitForTimeout(1300) }
  await p.evaluate(async (id) => { const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /state\/intents\.ts/.test(n)).pop(); (await import(u)).requestMenuSection(id) }, id)
  await p.waitForSelector('.mn-card[data-state=active]', { timeout: 6000 }); await p.waitForTimeout(1400)
}
const T = {
  async wheel() {
    const p = await open({ style: 'karaoke' }); await play(p, SONG, 20); await p.waitForTimeout(1500)
    await p.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /state\/intents\.ts/.test(n)).pop(); (await import(u)).setWheelOpen(true); const s = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /state\/settings\.ts/.test(n)).pop(); window.__sets = []; (await import(s)).useSettings.subscribe((a, z) => a.style !== z.style && window.__sets.push(a.style)) })
    await p.waitForSelector('.style-wheel'); await p.waitForTimeout(700); await p.mouse.move(1300, 420)
    const n0 = await p.evaluate(() => window.__osc.length); let seen = 0
    for (let i = 0; i < 9; i++) { await p.mouse.wheel(0, 100); await p.waitForTimeout(i % 2 ? 420 : 130); seen = await p.evaluate(() => window.__sets.length); if (seen) break }
    ok(seen === 0, 'slow and quick scrolling past nine names loads nothing')
    ok((await p.evaluate(() => window.__osc.length)) - n0 >= 12, 'it ticks as the names pass')
    await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/wheel-land.png` })
    await p.waitForTimeout(900); ok((await p.evaluate(() => window.__sets.length)) === 1, 'it stops: one style loads')
    const low = await p.evaluate(() => window.__osc.filter((x) => x.o.frequency.value < 200).length); ok(low === 1, `one click into the notch (${low})`)
    const before = await p.evaluate(() => window.__sets.length)
    await p.mouse.down(); await p.mouse.move(1300, 300, { steps: 6 }); await p.waitForTimeout(1500); ok((await p.evaluate(() => window.__sets.length)) === before, 'held still in a drag, nothing loads')
    await p.mouse.up(); await p.waitForTimeout(1200); ok((await p.evaluate(() => window.__sets.length)) === before + 1, 'let go: it loads')
    for (let i = 0; i < 6; i++) { await p.keyboard.press('ArrowDown'); await p.waitForTimeout(150) }
    ok((await p.evaluate(() => window.__sets.length)) === before + 1, 'arrow keys pass names without loading'); await p.keyboard.press('Escape'); await p.waitForTimeout(700)
    ok((await style(p)) === 'karaoke' && !(await p.locator('.style-wheel').count()), 'Escape puts the first style back and nothing loads after'); ok(!p.errs.length, `no errors ${p.errs[0] ?? ''}`)
  },
  async press() {
    const p = await open({ style: 'karaoke' }, true); await play(p, SONG, 20); await p.waitForTimeout(800)
    await openMenu(p, 'style')
    const drop = p.locator('.sp-drop').first(); await drop.scrollIntoViewIfNeeded(); await drop.hover(); await drop.click(); await p.waitForTimeout(160)
    ok((await p.locator('.sp-card.going').count()) === 1 && (await p.locator('.sp-going').innerText()) === 'Removing', 'remove: the card says Removing at once'); await p.screenshot({ path: `${OUT}/remove.png` })
    await p.waitForTimeout(900); ok(!(await p.locator('.sp-card.going').count()) && (await p.evaluate(() => window.__calls.filter((x) => x === 'drop neon').length)) === 1, 'and ends with one removal')
    await p.click('.mn-tool[aria-label^="Get styles"]', { timeout: 5000 }); await p.waitForTimeout(700); const get = p.locator('.st-get').first(); await get.click({ timeout: 5000 }); await p.waitForTimeout(60); const s0 = await p.locator('.st-state').first().innerText()
    ok(/Starting|%/.test(s0), `get: it answers at once (${s0})`); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/get.png` })
    ok(await p.evaluate(() => { const m = document.querySelector('#hibiq-menu'); m.scrollTop = 200; return m.scrollTop === 0 && document.documentElement.scrollTop === 0 }), 'nothing can slide the whole menu, so its heading stays in view')
    await p.waitForSelector('.st-state.in', { timeout: 5000 }); ok((await p.locator('.st-state.in').innerText()).trim() === 'Installed', 'and says Installed when it is in'); await p.screenshot({ path: `${OUT}/got.png` }); await p.waitForTimeout(1800)
    ok(!(await p.locator('.st-item').count()) && (await p.locator('.st-restart').count()) === 1, 'then it leaves the list and a restart is offered')
    await p.click('.mn-tool[aria-label^="Get styles"]', { timeout: 5000 }); await p.waitForTimeout(500); await openMenu(p, 'app'); const red = p.locator('.un-box .un-red'); await red.scrollIntoViewIfNeeded(); await red.click(); await p.waitForTimeout(90); await p.screenshot({ path: `${OUT}/un-press.png` })
    await p.waitForSelector('.un-keys'); await p.waitForTimeout(500)
    ok(await p.evaluate(() => { document.querySelector('.un-keep').click(); return true }), 'keep closes it'); await p.waitForTimeout(500); ok(!(await p.locator('.un').count()), 'nothing was uninstalled by looking')
    await red.click(); await p.waitForSelector('.un-keys'); await p.waitForTimeout(500); const go = p.locator('.un-keys .un-red'); await go.dblclick(); await p.waitForTimeout(150)
    ok((await go.innerText()) === 'Uninstalling' && (await p.locator('.un-keep').isDisabled()), 'uninstall says Uninstalling at once'); await p.screenshot({ path: `${OUT}/un-go.png` })
    ok(await p.locator('.un-red[data-hit]').first().evaluate((e) => /207, 15, 26/.test(getComputedStyle(e).backgroundImage)), 'and it runs red while it works')
    await p.waitForSelector('.un-work[data-done]', { timeout: 9000 }); await p.locator('.un-close').dblclick(); await p.waitForTimeout(100)
    const c = await p.evaluate(() => window.__calls); ok(c.filter((x) => x === 'clean').length === 1 && c.filter((x) => x === 'go').length === 1, `a double click still does each step once (${c})`)
    ok((await p.locator('.un-close').innerText()) === 'Closing', 'close says Closing'); ok(!p.errs.length, `no errors ${p.errs[0] ?? ''}`)
  },
  async water() {
    const p = await open({ style: 'constellation' }); await play(p, SONG, 20); await p.waitForSelector('.const-water[data-ready]', { timeout: 20000 }); await p.waitForTimeout(1200)
    for (let i = 0; i < 5; i++) { await p.screenshot({ path: `${OUT}/water-${i}.png` }); await p.waitForTimeout(1900) }
    ok(!p.errs.length, `no errors ${p.errs[0] ?? ''}`)
  },
  async scroll() {
    const p = await open({ style: 'karaoke' }); await play(p, SONG, 20); await p.waitForTimeout(800)
await openMenu(p, 'style'); const card = p.locator('.mn-card[data-state=active]')
    await card.evaluate((c) => { c.scrollTop = 420 }); await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/scroll.png` })
    const o = await p.evaluate(async () => { const c = document.querySelector('.mn-card[data-state=active]'), box = c.getBoundingClientRect(), all = []; for (let y = 300; y < 700; y += 40) { c.scrollTop = y; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); for (const e of c.querySelectorAll('.sp-card')) { const r = e.getBoundingClientRect(); all.push({ top: r.top - box.top, low: box.bottom - r.bottom, o: +getComputedStyle(e).opacity }) } } return all })
    ok(o.filter((x) => x.top > 4 && x.low > 4).every((x) => x.o > 0.97), 'a card that is wholly in view is whole'); ok(o.some((x) => x.low < -60 && x.low > -190 && x.o < 0.8), 'one coming in at the edge is on its way')
    await card.evaluate((c) => { c.scrollTop = 1e6 }); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/scroll-end.png` })
    const end = await card.evaluate((c) => { const box = c.getBoundingClientRect(); return Math.min(1, ...[...c.querySelectorAll('.sp-card')].filter((e) => { const r = e.getBoundingClientRect(); return r.top >= box.top && r.bottom <= box.bottom }).map((e) => +getComputedStyle(e).opacity)) }); ok(end > 0.97, `at the end of the page every card in view is whole (${end})`)
    const f = await card.evaluate((c) => new Promise((r) => { let n = 0; const t0 = performance.now(); const s = () => { n++; const d = performance.now() - t0; c.scrollTop = (Math.sin(d / 500) + 1) * 700; d < 3000 ? requestAnimationFrame(s) : r(Math.round((n * 1000) / d)) }; s() })); ok(f >= 55, `${f} frames a second while it scrolls`)
    ok(!p.errs.length, `no errors ${p.errs[0] ?? ''}`)
  },
}
const run = part === 'all' ? Object.keys(T) : [part]
await Promise.all(run.map((k) => T[k]().catch((e) => ok(false, `${k}: ${e.message.split('\n')[0]}`))))
await b.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
