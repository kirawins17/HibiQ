// Vespera visited again and again in the real app: after a forced sweep nothing of an earlier visit may still be there.
//   node tests/vespera-leak-exe.mjs [exe] [visits]
import { demo } from './_demo.mjs'
import { cpSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [exe = 'src-tauri/target/release/hibiq.exe', visits = '4'] = process.argv.slice(2)
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-leak-')); cpSync('release/packs', join(dataDir, 'packs'), { recursive: true })
const app = await launch(exe, { dataDir }), w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
await w.evaluate(() => localStorage.setItem('vespera.gfx', 'low')); await demo(w).click(); await sleep(2500)
const c = await w.context().newCDPSession(w); await c.send('HeapProfiler.enable'); await c.send('Performance.enable')
const count = async () => { for (let i = 0; i < 3; i++) { await c.send('HeapProfiler.collectGarbage'); await sleep(400) } const d = await c.send('Memory.getDOMCounters'), m = Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])), h = await c.send('Runtime.getHeapUsage'); return { documents: d.documents, listeners: d.jsEventListeners, heap: Math.round(m.JSHeapUsedSize / 1e6), backing: Math.round((h.backingStorageSize ?? 0) / 1e6), frames: m.Frames, contexts: m.AudioHandlers } }
await w.evaluate(() => window.__hibiqSetStyle('ipod')); await w.waitForSelector('.ipod-lcd', { timeout: 60000 }); await sleep(3000); const base = await count(); console.log('before', JSON.stringify(base)); const seen = []
for (let i = 0; i < +visits; i++) { await w.locator('.ipod-menu').click(); await w.waitForFunction(() => { const x = document.querySelector('.world iframe')?.contentWindow; return x?.vespera?.on && x.document.querySelector('#start').classList.contains('off') }, null, { timeout: 90000 })
  // the longest the picture stands still in the first four seconds: loading leftovers are thrown out then
  const gap = await w.evaluate(() => new Promise((r) => { const c = document.querySelector('.world iframe').contentWindow; let last = c.performance.now(), most = 0; const t0 = last, f = (n) => { most = Math.max(most, n - last); last = n; n - t0 < 4000 ? c.requestAnimationFrame(f) : r(Math.round(most)) }; c.requestAnimationFrame(f) })); console.log('  longest standstill after opening', gap, 'ms')
  await w.keyboard.press('Escape'); await sleep(400); await w.keyboard.press('Escape'); const left = await w.waitForFunction(() => !document.querySelector('.world'), null, { timeout: 10000 }).then(() => true, () => false); if (!left) { console.log('  still there:', JSON.stringify(await w.evaluate(() => { const c = document.querySelector('.world iframe')?.contentWindow; return { esc: c?.document.querySelector('#esc').className, menu: c?.document.querySelector('#hud').className, focus: document.activeElement?.tagName, inner: c?.document.activeElement?.tagName } }))); ok(false, `Esc twice leaves on visit ${i + 1}`); await w.keyboard.press('Escape'); await sleep(200); await w.keyboard.press('Escape'); await sleep(3000) } await sleep(4000); const n = await count(); seen.push(n); console.log('after visit', i + 1, JSON.stringify(n)) }
const a = seen[0], z = seen.at(-1); ok(z.documents <= a.documents && z.heap - a.heap < 15 && z.backing - a.backing < 15, `nothing piles up: documents ${a.documents} to ${z.documents}, heap ${a.heap} to ${z.heap} MB, buffers ${a.backing} to ${z.backing} MB`)
if (process.env.SNAP) { const { createWriteStream } = await import('node:fs'); const o = createWriteStream(process.env.SNAP); c.on('HeapProfiler.addHeapSnapshotChunk', (e) => o.write(e.chunk)); await c.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }); await new Promise((r) => o.end(r)) }
await app.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
