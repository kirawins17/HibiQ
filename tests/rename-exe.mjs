// The real app over a profile written under the old names: it opens with the old settings, and keeps them on the next start.
//   node tests/rename-exe.mjs [exe]
import { demo } from './_demo.mjs'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe', data = mkdtempSync(join(tmpdir(), 'hibiq-ren-'))
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
mkdirSync(join(data, 'packs'), { recursive: true }); writeFileSync(join(data, 'packs', 'wanted.json'), '["branches","hushfall"]')
const start = async () => { const app = await launch(exe, { dataDir: data }); const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)); await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); return { app, w } }
let { app, w } = await start()
ok(await w.evaluate(() => !!window.hibiq && !window.glow), 'the shell answers to its new name')
const want = await w.evaluate(() => Object.entries(window.hibiq.packs.all).filter(([, v]) => v.want).map(([k]) => k).sort())
ok(want.join() === 'branches,vespera', `downloads asked for under the old name are still wanted (${want})`)
await w.evaluate(() => { const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":6}'); s.state.style = 'karaoke'; localStorage.clear(); localStorage.setItem('glow-lyrics.settings', JSON.stringify(s)); localStorage.setItem('glow-lyrics.achievements', '{"beat-it":123}') })
await sleep(1500); await app.close(); await sleep(1500)
;({ app, w } = await start())
const s = await w.evaluate(() => ({ style: JSON.parse(localStorage.getItem('hibiq.settings') ?? '{}').state?.style, ach: localStorage.getItem('hibiq.achievements'), old: Object.keys(localStorage).filter((k) => /^(glow-lyrics|gl)\./.test(k)) }))
ok(s.style === 'karaoke' && /123/.test(s.ach) && !s.old.length, `an old profile opens with its settings (${JSON.stringify(s)})`)
await demo(w).click(); await sleep(1500); ok(await w.locator('.karaoke, [class*="karaoke"]').count() > 0, 'and its style is the one on screen')
await app.close(); ok(readFileSync(join(data, 'logs', 'hibiq.log'), 'utf8').length > 0, 'the log has its new name'); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
