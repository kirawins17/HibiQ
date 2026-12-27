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
const m = (sel) => w.evaluate((s) => [...document.querySelectorAll(s)].map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }), sel)
for (const [W, H] of [[1280, 800], [900, 600], [600, 900], [600, 420]]) {
  await w.setViewportSize({ width: W, height: H }); await sleep(600)
  await w.mouse.move(W / 2, H / 2)
  console.log(`--- ${W}x${H}`, 'ask', JSON.stringify(await m('.mash-ask')), 'yes', JSON.stringify(await m('.mash-yes')), 'no', JSON.stringify(await m('.mash-no')))
  console.log('   dock', JSON.stringify(await m('.dock, .player-bar, [class*=dock]:not([class*=dock-])')).slice(0, 300), 'tile', JSON.stringify(await m('.yt-win')), 'viewport', await w.evaluate(() => [innerWidth, innerHeight]))
  const ob = await w.evaluate(() => { const a = document.querySelector('.mash-ask'); if (!a) return 'gone'; const r = a.getBoundingClientRect(); return { sw: a.scrollWidth, cw: a.clientWidth, right: Math.round(r.right), bottom: Math.round(r.bottom) } })
  console.log('   fit', JSON.stringify(ob))
  await w.screenshot({ path: `${OUT}mashup-${W}x${H}.png` })
}
// does the toast stay if the song is skipped? then 'No' remembered?
console.log('errors', JSON.stringify([...new Set(errs)]))
await app.close()
