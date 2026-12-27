// Round 3 shell-features: mashup question per corner, question raised AFTER the resize (so it cannot expire), plus a few settle times
import { launch, sleep } from '../tauri-launch.mjs'
const OUT = 'reference/3.9-rounds/round-3/shell-features/'
const app = await launch('src-tauri/target/release/hibiq.exe', { env: { HIBIQ_TEST_HOOKS: '1' } })
process.on('uncaughtException', async (e) => { console.log('ERR', String(e.message).slice(0, 200)); await app.close(); process.exit(1) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
const yt = (id, title, artist, durationMs) => ({ videoId: id, title, artist, rawTitle: `${artist} - ${title}`, channel: artist, thumb: '', durationMs })
const SONG = yt('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa', 230000)
const PARTNER = yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000)
const MASH = { ...yt('JGwWNGJdvx8', 'Levitating (mashup)', 'Mashup Channel', 200000), rawTitle: 'Levitating x Dance The Night mashup' }
const rects = () => w.evaluate(() => { const g = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) }; const t = document.querySelector('.yt-win').getBoundingClientRect(); const hit = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h && t.width ? (document.querySelector('.yt-win').contains(h) ? 'TILE' : (e.contains(h) ? 'self' : 'other')) : 'n/a' }; return { vp: [innerWidth, innerHeight], ask: g('.mash-ask'), yes: g('.mash-yes'), no: g('.mash-no'), tile: g('.yt-win'), corner: document.documentElement.dataset.ytCorner, hitYes: hit('.mash-yes'), hitNo: hit('.mash-no') } })
for (const corner of ['br', 'bl', 'tr', 'tl']) {
  await w.evaluate((c) => { localStorage.setItem('hibiq.yt-corner', c); localStorage.removeItem('hibiq.yt-tile'); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { djMix: true, autoTransitions: true, startupIntro: false }, version: 5 })) }, corner)
  await w.setViewportSize({ width: 1280, height: 800 }); await w.reload(); await w.waitForLoadState('load'); await sleep(2500)
  await w.evaluate(([m, p]) => {
    window.__hibiqTransitions = { findMashup: async () => ({ mashup: m, partner: p }), findTransition: async () => null }
    window.__hibiqEndlessSources = { related: async () => Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, title: `Stand-in ${i}`, artist: `Artist ${i}`, durationMs: 200000, rank: 900000 - i })) }
    window.__hibiqEndlessResolve = async () => ({ videoId: '60ItHLz5WEA', title: 'Faded', artist: 'Alan Walker', rawTitle: 'Alan Walker - Faded', channel: 'Alan Walker', thumb: '', durationMs: 212000 })
  }, [MASH, PARTNER])
  await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
  const end = Date.now() + 20000
  while (Date.now() < end && !(await w.evaluate(() => document.body.dataset.ytOn === '1'))) await sleep(200)
  await sleep(2000)
  for (const [W, H] of [[600, 420], [900, 600]]) {
    await w.setViewportSize({ width: W, height: H }); await sleep(1500)
    await w.mouse.move(W / 2, H / 2); await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG); await sleep(4000)
    await w.evaluate(() => window.__hibiqSearch.extend())
    await w.waitForSelector('.mash-ask', { timeout: 15000 }).catch(() => {})
    for (const t of [300, 1200]) { await sleep(t); console.log(corner, `${W}x${H}`, `+${t}ms`, JSON.stringify(await rects())) }
    await w.screenshot({ path: `${OUT}r3-mashup-${corner}-${W}x${H}.png` })
    // dismiss: click No if present
    await w.evaluate(() => document.querySelector('.mash-no')?.click()); await sleep(800)
  }
}
await app.close()
