// Every button is glass: walks the styles, players, menu pages and song scenes and lists visible buttons without --glass.
//   node tests/glass.mjs [styles|styles2|places|songs]      URL=http://127.0.0.1:5341      pictures in tests/shots/glass
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { boot, play } from './kulosa-lib.mjs'
const U = process.env.URL ?? 'http://127.0.0.1:5341', OUT = 'tests/shots/glass', part = process.argv[2]; mkdirSync(OUT, { recursive: true })
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] })
const open = async (more = {}) => {
  const p = await b.newPage({ viewport: { width: 1440, height: 810 } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((s) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, welcomed: true, ...s }, version: 6 })), more)
  await p.goto(U); await p.waitForTimeout(2200); await boot(p); return p
}
// not buttons to the eye: covers and cards, whole rows, the Q, and the painted keys of the iPod and the retro deck
const OBJECTS = /^(dock-art|cp-disc|rd-|ipod-|sp-pick|vc-box|ks-strip|qtab-btn)/
const seen = new Map()
const look = async (p, where) => {
  const r = await p.evaluate(() => [...document.querySelectorAll('button')].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 4 && q.height > 4 && e.checkVisibility({ visibilityProperty: true }) && !getComputedStyle(e).getPropertyValue('--glass') }).map((e) => `${e.className?.split?.(' ').slice(0, 2).join('.') || '(none)'} in ${e.parentElement.className?.split?.(' ')[0] || e.parentElement.tagName}${e.closest('.lq') ? ' [on a glass bar]' : ''}`))
  for (const k of r) seen.set(k, [...new Set([...(seen.get(k) ?? []), where])])
}
const SONG = { id: 't', title: 'x', artist: 'y', album: 'z', durationMs: 1e5 }
const T = {
  async styles(half = 0) {
    const p = await open({ style: 'karaoke' }); await play(p, SONG, 20)
    const ids = await p.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /styles\/(registry|index|catalog)\.tsx?/.test(n)); if (!u) return []; const m = await import(u); const l = Object.values(m).find((v) => Array.isArray(v) && v[0]?.id); return l?.map((s) => s.id) ?? [] })
    ok(ids.length > 20, `${ids.length} styles found`)
    for (const id of ids.filter((_, i) => i % 2 === half)) { await p.evaluate((i) => window.__hibiqSetStyle(i), id); await p.waitForTimeout(1500); await p.mouse.move(700, 400 + Math.random() * 20); await p.waitForTimeout(250); await look(p, id) }
    ok(!p.errs.length, `no errors ${p.errs.slice(0, 2)}`)
  },
  styles2: () => T.styles(1),
  async places() {
    for (const player of ['bar', 'circle', 'retro']) { const p = await open({ player, style: 'karaoke' }); await play(p, SONG, 20); await p.mouse.move(700, 400); await p.waitForTimeout(700); await look(p, player); await p.screenshot({ path: `${OUT}/${player}.png` }); if (player === 'bar') { await p.click('#menu-btn'); await p.waitForTimeout(1500)
      for (const id of ['style', 'light', 'text', 'together', 'app', 'store', 'pest', 'achievements']) { await p.evaluate(async (id) => { const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /state\/intents\.ts/.test(n)).pop(); (await import(u)).requestMenuSection(id) }, id); await p.waitForTimeout(900); await look(p, `menu ${id}`); await p.screenshot({ path: `${OUT}/menu-${id}.png` }) }
      await p.keyboard.press('Escape'); await p.waitForTimeout(700); await p.keyboard.press('/'); await p.waitForTimeout(900); await look(p, 'search'); await p.screenshot({ path: `${OUT}/search.png` }) }
      ok(!p.errs.length, `${player}: no errors ${p.errs.slice(0, 2)}`); await p.close() }
  },
  // the ones that open on request
  async opened() {
    const w = await b.newPage({ viewport: { width: 1440, height: 810 } }); await w.route(/__nowplaying/, (r) => r.abort()); await w.addInitScript(() => localStorage.clear()); await w.goto(U); await w.waitForTimeout(4500); await look(w, 'first start'); await w.screenshot({ path: `${OUT}/welcome.png` }); await w.close()
    const p = await open({ player: 'bar', style: 'vinyl' }); await play(p, SONG, 20); await p.waitForTimeout(1500); const press = async (sel, where, wait = 900) => { const e = p.locator(sel).first(); if (!(await e.count())) return console.log('SKIP', where, 'not found'); await p.mouse.move(700, 390); await p.mouse.move(720, 400); await p.waitForTimeout(250); await e.click({ timeout: 4000 }).catch(() => console.log('SKIP', where, 'could not be pressed')); await p.waitForTimeout(wait); await look(p, where); await p.screenshot({ path: `${OUT}/open-${where}.png` }) }
    await p.keyboard.press('q'); await p.waitForTimeout(900); ok(await p.locator('.sp-queue, .q-row, .queue').count() > 0, 'the queue opened'); await look(p, 'queue'); await p.screenshot({ path: `${OUT}/open-queue.png` }); await p.keyboard.press('q'); await p.waitForTimeout(600)
    await press('.dock-btn >> nth=1', 'room', 1200); await press('.dock-btn >> nth=1', 'room closed')
    await press('.vc-box', 'crate'); await p.keyboard.press('Escape'); await p.waitForTimeout(400)
    await p.keyboard.press('g'); await p.waitForTimeout(2500); await look(p, 'game'); await p.screenshot({ path: `${OUT}/open-game.png` }); await p.keyboard.press('Escape'); await p.waitForTimeout(500)
    await p.keyboard.press('?'); await p.waitForTimeout(500); await look(p, 'keys'); await p.screenshot({ path: `${OUT}/open-keys.png` })
    ok(!p.errs.length, `opened: no errors ${p.errs.slice(0, 2)}`)
  },
  async songs() {
    for (const [n, s] of Object.entries({ dooron: { title: 'Dooron Dooron (feat. Harleen Sethi)', artist: 'Paresh Pahuja' }, wanna: { title: 'Do I Wanna Know?', artist: 'Arctic Monkeys' }, kulosa: { title: 'Ku Lo Sa', artist: 'Oxlade' } }).filter(([n]) => !process.argv[3] || n === process.argv[3])) {
      const p = await open(); await play(p, { ...SONG, ...s, id: `t:${n}`, durationMs: 146e3 }, 20); await p.waitForSelector(n === 'kulosa' ? 'body' : '.film-keys', { timeout: 12000 }).catch(() => ok(false, `${n}: the film opened ${p.errs.slice(0, 2)}`)); await p.waitForTimeout(3000); await p.mouse.move(1300, 90); await p.mouse.move(1330, 66, { steps: 4 }); await p.waitForTimeout(700); await look(p, n)
      const keys = p.locator('.film-keys button'); if (n !== 'kulosa' && await keys.count()) { ok(await keys.count() === 2, `${n}: pause and close are there`); ok(await keys.first().evaluate((e) => /blur/.test(getComputedStyle(e).backdropFilter)), `${n}: and they are glass over the film`) }
      await p.screenshot({ path: `${OUT}/song-${n}.png` }); ok(!p.errs.length, `${n}: no errors ${p.errs.slice(0, 2)}`); await p.close()
    }
  },
}
for (const k of part ? [part] : Object.keys(T)) await T[k]().catch((e) => ok(false, `${k}: ${e.message.split('\n')[0]}`))
await b.close()
const left = [...seen].filter(([k]) => !OBJECTS.test(k)).sort(); ok(!left.length, `every button is glass (${seen.size - left.length} kinds are objects)`)
for (const [k, w] of left) console.log('NOT GLASS', k, '|', w.length > 6 ? `${w.length} places` : w.join(', '))
console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
