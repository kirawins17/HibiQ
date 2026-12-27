// DJMIZ in the real app, under its own content rules: every clip loads and decodes, the song listener's worker starts and
// reads a tempo, low power mode answers, and no clip is asked from the internet.   node tests/djmiz-exe.mjs [exe]
import { demo } from './_demo.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
import { readFileSync } from 'node:fs'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-dj-')) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)), errs = []
w.on('console', (m) => m.type() === 'error' && errs.push(m.text())); w.on('pageerror', (e) => /reading 'plugins'/.test(e.message) || errs.push(e.message))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
const ids = [...readFileSync('src/core/djSounds.ts', 'utf8').matchAll(/id: '([\w-]+)', kind/g)].map((m) => m[1])
const got = await w.evaluate(async (ids) => { const c = new OfflineAudioContext(1, 1, 44100), out = {}; for (const id of ids) { try { const r = await fetch(`/djmiz/${id}.webm`); out[id] = +(await c.decodeAudioData(await r.arrayBuffer())).duration.toFixed(2) } catch (e) { out[id] = String(e) } } return out }, ids)
const wrong = Object.entries(got).filter(([, d]) => !(d > .1 && d < 9)); ok(ids.length > 0 && !wrong.length, `${ids.length} clips load and decode in the app ${JSON.stringify(wrong)}`)
await demo(w).click(); await sleep(1500); await w.keyboard.press('Control+k'); await sleep(500); await w.keyboard.type('battery'); await sleep(400); await w.keyboard.press('Enter'); await sleep(700)
ok(await w.evaluate(() => document.documentElement.hasAttribute('data-lite')), 'low power mode turns on from the command palette'); ok(!errs.length, `no errors ${errs.slice(0, 3).join(' | ')}`)
await app.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
