// Everything hides by itself after 3 s, with H, and Esc opens the menu: also after F-67 Sim was opened once, for
// all three players, over the album view and on the page without a song.
//   node tests/hide-idle.mjs [url] [picture folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { boot, play } from './kulosa-lib.mjs'
const [url = 'http://127.0.0.1:5341', pics = 'reference/hide-idle'] = process.argv.slice(2)
mkdirSync(pics, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const SHOWN = ['.dock-nav', '.transport', '.circle-player', '.retro-deck', '.qdial', '.group-icon .gi-btn', '.room-chip']
/** what of the controls can still be seen */
const seen = (p) => p.evaluate((qs) => qs.filter((q) => [...document.querySelectorAll(q)].some((e) => e.checkVisibility() && (() => { let o = 1; for (let n = e; n; n = n.parentElement) o *= +getComputedStyle(n).opacity; return o > 0.05 })())), SHOWN)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const nudge = async (p) => { await p.mouse.move(700, 260); await p.mouse.move(720, 270, { steps: 3 }) }
const rest = async (p) => { await nudge(p); await wait(4400) }

async function run(player, sim) {
  const at = `${player}${sim ? ' after the sim' : ''}`
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((player) => { if (parent === window) localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, player, autoHide: true }, version: 6 })) }, player)
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await p.waitForFunction(() => window.__playback, null, { timeout: 60000 })
  await wait(1500)
  await boot(p)
  await play(p, { id: `test:hide-${player}`, title: 'Paper Boats', artist: 'Lumo', album: 'Test', durationMs: 150_000 }, 20)
  if (sim) { await nudge(p); await p.keyboard.press('g'); await wait(1500); await p.keyboard.press('Escape'); await wait(1200); ok(await p.evaluate(() => document.querySelector('.game-layer').inert), `${at}: Esc puts the sim away while it still loads`) }
  await nudge(p); await wait(700)
  ok((await seen(p)).length >= 2, `${at}: the controls are there while the mouse moves`)
  await rest(p)
  let left = await seen(p)
  ok(!left.length, `${at}: all hidden after 3 s ${left.join(' ')}`)
  await p.screenshot({ path: `${pics}/${player}${sim ? '-sim' : ''}.png` })
  await nudge(p); await wait(700)
  ok((await seen(p)).length >= 2, `${at}: back with the mouse`)
  await p.keyboard.press('v'); await wait(1800); await rest(p)
  left = await seen(p)
  ok(!left.length && await p.locator('.album-view').count() === 1, `${at}: hidden over the album too ${left.join(' ')}`)
  await p.screenshot({ path: `${pics}/${player}${sim ? '-sim' : ''}-album.png` })
  await nudge(p); await p.keyboard.press('v'); await wait(1800)
  await p.keyboard.press('h'); await wait(900); await nudge(p); await wait(500)
  left = await seen(p)
  ok(!left.length, `${at}: H hides all, the mouse does not bring it back ${left.join(' ')}`)
  await p.keyboard.press('h'); await wait(700)
  ok((await seen(p)).length >= 2, `${at}: H brings it back`)
  await p.keyboard.press('Escape'); await wait(900)
  ok(await p.evaluate(() => !!document.querySelector('.menu-reveal.open')), `${at}: Esc opens the menu`)
  await p.keyboard.press('Escape'); await wait(900)
  // a title bar drag never gives the button's release back to the page
  await p.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, buttons: 1 })))
  await rest(p)
  left = await seen(p)
  ok(!left.length, `${at}: hidden after the window was dragged ${left.join(' ')}`)
  // no song: the page that says so
  await p.evaluate(() => window.__playback.getState().set({ track: null, playing: false, lyrics: { status: 'none' } }))
  await rest(p)
  left = await seen(p)
  ok(!left.length, `${at}: hidden with no song on ${left.join(' ')}`)
  ok(!errs.length, `${at}: no page errors ${errs.slice(0, 2).join(' | ')}`)
  await p.close()
}
await Promise.all([run('bar', false), run('bar', true), run('circle', true)])
await Promise.all([run('circle', false), run('retro', true)])
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
