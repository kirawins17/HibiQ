// Pictures of the start page, the player bar and every panel, for looking at. SET=<copy of a saved look, json>
//   node tests/look-ui.mjs <out> [url] [start|following|small|bar|youtube|players|menu]
import { chromium } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { boot, play } from './kulosa-lib.mjs'
const [OUT, U = 'http://127.0.0.1:5341', only] = process.argv.slice(2); mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] })
const open = async (set = {}, ls = {}) => {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); p.on('pageerror', (e) => console.log('ERR', e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(([s, l]) => { localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, welcomed: true, player: 'bar', ...s }, version: 6 })); for (const k in l) localStorage.setItem(k, l[k]) }, [set, ls])
  await p.goto(U); await p.waitForTimeout(2500); await boot(p); return p
}
const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png` })
const nudge = async (p) => { await p.mouse.move(700, 300); await p.mouse.move(740, 330); await p.waitForTimeout(500) }
const art = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7a3c"/><stop offset="1" stop-color="#3b1d8f"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="150" cy="140" r="70" fill="#ffd9a0"/></svg>')}`
const SONG = { id: 't', title: 'Glasshouse Hours', artist: 'HibiQ demo', album: 'Test', durationMs: 2e5, artUrl: art }
const OWNER = process.env.SET ? JSON.parse(readFileSync(process.env.SET, 'utf8')).state : { style: 'branches' } // a saved look, read from a copy
const queue = (p) => p.evaluate(() => {
  const S = (id, title, artist, more) => ({ videoId: id, title, artist, rawTitle: title, channel: artist, durationMs: 200000, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, ...more })
  const s = window.__hibiqSearch; s.playNow(S('60ItHLz5WEA', 'Faded', 'Alan Walker'))
  for (const x of [S('fJ9rUzIMcZQ', 'Bohemian Rhapsody', 'Queen'), S('kXYiU_JCYtU', 'Numb', 'Linkin Park'), S('YQHsXMglC9A', 'Hello', 'Adele', { mix: true, why: 'same mood' }), S('JGwWNGJdvx8', 'Shape of You', 'Ed Sheeran', { mix: true })]) s.addToQueue(x)
})
const T = {
  async start() { let p = await open(); await shot(p, 'start'); await p.click('.start-more'); await p.waitForTimeout(600); await shot(p, 'start-more'); await p.click('.start-credits'); await p.waitForTimeout(500); await shot(p, 'credits-opening'); await p.waitForTimeout(1500); await shot(p, 'credits')
    for (const n of ['Songs and art', 'Sounds', 'Type and code']) { await p.getByRole('button', { name: n }).click(); await p.waitForTimeout(900); await shot(p, `credits-${n.split(' ')[0]}`) } await p.keyboard.press('Escape'); await p.waitForTimeout(900); await shot(p, 'credits-closed'); await p.close() },
  async following() { const p = await open(OWNER, { 'hibiq.lastSource': 'desktop' }); await p.waitForTimeout(1500); await shot(p, 'start-following'); await nudge(p); await p.getByRole('button', { name: 'Follow this PC' }).click(); await p.waitForTimeout(500); await shot(p, 'start-pressed'); await p.close() },
  async small() { const p = await open(OWNER, { 'hibiq.lastSource': 'desktop' }); await p.setViewportSize({ width: 1366, height: 768 }); await p.waitForTimeout(900); await nudge(p); await p.click('.start-more'); await p.waitForTimeout(700); await shot(p, 'small-start'); await p.click('.start-credits'); await p.waitForTimeout(1900); await shot(p, 'small-credits'); await p.keyboard.press('Escape'); await p.waitForTimeout(700); await queue(p); await p.waitForTimeout(2500); await nudge(p); await p.keyboard.press('q'); await p.waitForTimeout(1700); await p.click('.q-mix'); await p.waitForTimeout(800); await shot(p, 'small-mix'); await p.close() },
  async bar() { const p = await open({ style: 'karaoke' }); await play(p, SONG, 20); await p.waitForTimeout(1500); await nudge(p); await shot(p, 'bar'); await p.click('.fan-main'); await p.waitForTimeout(900); await shot(p, 'bar-fan'); await p.keyboard.press('Escape'); await p.waitForTimeout(500)
    await p.hover('.transport [data-queue]'); await p.waitForTimeout(500); await shot(p, 'bar-drop'); await p.keyboard.press('/'); await p.waitForTimeout(800); await p.keyboard.type('hello'); await p.waitForTimeout(3000); await shot(p, 'search'); await p.close() },
  async youtube() { const p = await open({ ...OWNER, djMix: true }); await queue(p); await p.waitForTimeout(3500); await nudge(p); await shot(p, 'yt'); await p.click('.tp-video'); await p.waitForTimeout(1500); await nudge(p); await shot(p, 'yt-tucked'); await p.keyboard.press('q'); await p.waitForTimeout(1900); await shot(p, 'queue'); await p.click('.q-mix'); await p.waitForTimeout(900); await shot(p, 'mix'); await p.keyboard.press('Escape'); await p.waitForTimeout(400); console.log('queue still open after Esc in Mix:', await p.locator('.sp-queue.open').count()); await p.close() },
  async players() { for (const [n, more] of [['circle', { player: 'circle' }], ['retro', { player: 'retro' }], ['low', { lowPower: 'on' }], ['white', { style: 'kinetic', player: 'bar', lowPower: 'off' }]]) { const p = await open({ ...OWNER, djMix: true, ...more }); await p.setViewportSize({ width: 1920, height: 1080 }); await queue(p); await p.waitForTimeout(3500); await nudge(p); await p.keyboard.press('q'); await p.waitForTimeout(1900); await shot(p, `p-${n}`); if (await p.locator('.q-mix').count()) { await p.click('.q-mix'); await p.waitForTimeout(800); await shot(p, `p-${n}-mix`) } else console.log(n, 'no Mix button'); await p.close() } },
  async menu() { const p = await open({ style: 'karaoke' }); await play(p, SONG, 20); await p.waitForTimeout(1000); await nudge(p); await p.click('#menu-btn'); await p.waitForTimeout(1600); await shot(p, 'menu')
    for (const id of ['style', 'light', 'text', 'together', 'sync', 'app', 'store', 'achievements', 'credits']) { await p.evaluate(async (id) => { const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /state\/intents\.ts/.test(n)).pop(); (await import(u)).requestMenuSection(id) }, id); await p.waitForTimeout(1000); await shot(p, `menu-${id}`) } await p.close() },
}
await Promise.all(Object.keys(T).filter((k) => !only || k === only).map((k) => T[k]().catch((e) => console.log('FAIL', k, e.message.split('\n')[0]))))
await b.close()
