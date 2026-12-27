// Round 1 features-39: the mashup prompt toast in the real app (stubbed mashup lookup, no network search for it)
import { launch, sleep } from '../tauri-launch.mjs'
const OUT = 'reference/3.9-rounds/round-1/features-39/'
const app = await launch('src-tauri/target/release/hibiq.exe', { env: { HIBIQ_TEST_HOOKS: '1' } })
let w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
await w.evaluate(() => { localStorage.setItem('hibiq.settings', JSON.stringify({ state: { djMix: true, autoTransitions: true, startupIntro: false }, version: 5 })) })
await w.reload(); await w.waitForLoadState('load'); await sleep(2500)
const yt = (id, title, artist, durationMs) => ({ videoId: id, title, artist, rawTitle: `${artist} - ${title}`, channel: artist, thumb: '', durationMs })
const SONG = yt('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa', 230000)
const PARTNER = yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000)
const MASH = { ...yt('JGwWNGJdvx8', 'Levitating (mashup)', 'Mashup Channel', 200000), rawTitle: 'Levitating x Dance The Night mashup' }
const errs = []; w.on('pageerror', (e) => errs.push(e.message.slice(0, 150)))
await w.evaluate(([m, p]) => {
  window.__finds = 0
  window.__hibiqTransitions = { findMashup: async () => (window.__finds++, { mashup: m, partner: p }), findTransition: async () => null }
  window.__hibiqEndlessSources = { related: async () => Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, title: `Stand-in ${i}`, artist: `Artist ${i}`, durationMs: 200000, rank: 900000 - i })) }
  window.__hibiqEndlessResolve = async () => ({ videoId: '60ItHLz5WEA', title: 'Faded', artist: 'Alan Walker', rawTitle: 'Alan Walker - Faded', channel: 'Alan Walker', thumb: '', durationMs: 212000 })
}, [MASH, PARTNER])
await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
await sleep(6000)
console.log('settings', await w.evaluate(() => localStorage.getItem('hibiq.settings')))
await w.evaluate(() => window.__hibiqSearch.extend())
await w.waitForSelector('.mash-ask', { timeout: 20000 })
// DJ mix switched off while the question is up: is the question withdrawn? does Yes still queue a mashup?
await w.evaluate(() => window.__hibiqSearchPlayer && document.querySelector('[title="Up next"], [aria-label="Up next"], [aria-label^="Queue"], [title^="Queue"]')?.click()); await sleep(900)
await sleep(800)
const sw = w.getByRole('switch', { name: /^DJ mix/ })
console.log('dj switch count', await sw.count())
if (await sw.count()) { await sw.first().click(); await sleep(600) }
console.log('settings now', await w.evaluate(() => JSON.parse(localStorage.getItem('hibiq.settings')).state.djMix))
console.log('ask still up after DJ off:', await w.locator('.mash-ask').count())
await w.screenshot({ path: OUT + 'mashup-after-dj-off.png' })
await w.evaluate(() => document.querySelector('.mash-yes')?.click())
await sleep(500)
console.log('queue after Yes with DJ off:', JSON.stringify(await w.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return s.queue.slice(s.index + 1).map((x) => ({ t: x.title, tr: !!x.transition, s: !!x.surprise })) })))
// does the toast stay if the song is skipped? then 'No' remembered?
console.log('errors', JSON.stringify([...new Set(errs)]))
await app.close()
