// An update over what someone already has: settings, achievements and styles made by the old version must still be there in the new one.
//   node tests/upgrade-exe.mjs <old exe> <old packs> <new exe>      a throwaway folder, never the installed app's data
import { demo } from './_demo.mjs'
import { cpSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [oldExe, oldPacks, newExe] = process.argv.slice(2); let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-up-')), page = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u), ready = async (w) => { await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {}) }
cpSync(oldPacks, join(dataDir, 'packs'), { recursive: true })
let app = await launch(oldExe, { dataDir }), w = await app.page(page); await ready(w)
await w.evaluate(() => { const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":6}'); s.state = { ...s.state, startupIntro: false, player: 'circle', style: 'neon', offsets: { 'yt:kept': 250 } }; localStorage.setItem('hibiq.settings', JSON.stringify(s)); localStorage.setItem('hibiq.achievements', JSON.stringify({ kept: 1 })); localStorage.setItem('vespera.gfx', 'low') })
await w.reload(); await ready(w); await sleep(3000); const was = await w.evaluate(() => ({ v: JSON.parse(localStorage.getItem('hibiq.settings')).version, s: JSON.parse(localStorage.getItem('hibiq.settings')).state, a: localStorage.getItem('hibiq.achievements') })); await app.close(); await sleep(2500)
const have = new Set(readdirSync(join(dataDir, 'packs'))); let added = 0; for (const f of readdirSync('release/packs')) if (!have.has(f)) { cpSync(join('release/packs', f), join(dataDir, 'packs', f)); added++ }
console.log(`${added} new style files added to ${have.size}`)
app = await launch(newExe, { dataDir }); w = await app.page(page); await ready(w); await sleep(3000)
const now = await w.evaluate(() => ({ v: JSON.parse(localStorage.getItem('hibiq.settings')).version, s: JSON.parse(localStorage.getItem('hibiq.settings')).state, a: localStorage.getItem('hibiq.achievements') }))
const lost = Object.keys(was.s).filter((k) => JSON.stringify(was.s[k]) !== JSON.stringify(now.s[k])); console.log(`settings version ${was.v} to ${now.v}; different: ${lost.map((k) => `${k} ${JSON.stringify(was.s[k])?.slice(0, 60)} to ${JSON.stringify(now.s[k])?.slice(0, 60)}`).join(' | ') || 'nothing'}`)
ok(now.s.player === 'circle' && now.s.style === 'neon' && now.s.offsets['yt:kept'] === 250, 'player, style and lyric timing are kept'); ok(now.a === was.a, `achievements are kept ${now.a}`)
await demo(w).click(); await sleep(2500); await w.evaluate(() => window.__hibiqSetStyle('ipod')); await w.waitForSelector('.ipod-lcd', { timeout: 60000 }); await sleep(3500); await w.locator('.ipod-menu').click()
const inn = await w.waitForFunction(() => { const x = document.querySelector('.world iframe')?.contentWindow; return x?.vespera?.on && x.document.querySelector('#start').classList.contains('off') }, null, { timeout: 60000 }).then(() => true, () => false)
const seen = await w.evaluate(() => { const c = document.querySelector('.world iframe'), x = c?.contentWindow, d = c?.contentDocument; return { on: !!x?.vespera?.on, start: d?.querySelector('#start')?.className, menu: d?.querySelector('#menu')?.innerText.slice(0, 60), page: document.querySelector('.world')?.innerText.slice(0, 120) } }).catch((e) => e.message); console.log(`Vespera: opened ${inn}`, JSON.stringify(seen))
const running = await w.evaluate(async () => { const x = document.querySelector('.world iframe').contentWindow; return (await x.fetch(new URL('app.js', x.location.href))).text() }).catch((e) => e.message)
ok(inn && running === readFileSync('public/vespera/app.js', 'utf8'), `Vespera opens, and it is this build's (${running.length} characters of code)`)
await app.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
