// A real YouTube song with the mini player open: opening the mini minimizes the main window, which now
// rests (no frames). The song, the lyric clock and the mini must carry on; expanding must catch up.
// Throwaway data, muted, bridge to other players off.   node tests/mini-yt-316.mjs [exe]
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
import { treeStats, winInfo } from './tauri-win32.mjs'
const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-myt-')) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
await w.mouse.move(700, 300)
await w.keyboard.press('/')
await w.getByRole('combobox', { name: 'Search any song' }).pressSequentially('blinding lights', { delay: 40 })
await sleep(1500)
await w.getByRole('option').first().click()
const ytTime = async () => { for (const f of w.frames()) if (f.url().startsWith('https://www.youtube.com/embed/')) return f.evaluate(() => document.querySelector('video')?.currentTime ?? 0).catch(() => 0); return 0 }
let t = 0
for (let i = 0; i < 40 && t < 3; i++) { await sleep(500); t = await ytTime() }
ok(t >= 3, `the song plays (t=${t.toFixed(1)} s)`)
await w.evaluate(() => window.hibiq.toggleMini(true))
const mini = await app.page((u) => u.endsWith('#mini'))
await mini.waitForLoadState('load'); await sleep(2000)
ok(winInfo(app.child.pid, 'HibiQ').iconic === true, 'opening the mini minimized the main window')
const t1 = await ytTime(), m1 = await mini.locator('[aria-valuenow]').getAttribute('aria-valuenow')
const c0 = treeStats(app.child.pid); await sleep(40000); const c1 = treeStats(app.child.pid)
const t2 = await ytTime(), m2 = await mini.locator('[aria-valuenow]').getAttribute('aria-valuenow')
console.log(`     40 s with the mini open: ${(((c1.cpuSec - c0.cpuSec) / 40) * 100).toFixed(0)}% of a core, ${c1.mb} MB`)
ok(t2 - t1 > 35, `the song kept playing while the main window rested (${t1.toFixed(0)} s -> ${t2.toFixed(0)} s)`)
ok(Number(m2) - Number(m1) > 35, `the mini's clock kept up (${m1} -> ${m2})`)
const line = await mini.locator('.mini-line').first().innerText().catch(() => '')
ok(line.length > 0, `the mini shows a line: "${line.slice(0, 50)}"`)
const gone = mini.waitForEvent('close', { timeout: 8000 }).then(() => true, () => mini.isClosed())
void mini.evaluate(() => window.hibiq.expand()).catch(() => {})
ok(await gone, 'expand closes the mini')
await sleep(2000)
ok(winInfo(app.child.pid, 'HibiQ').iconic === false, 'the main window is back')
const frames = await w.evaluate(() => new Promise((r) => { let n = 0; const f = () => { n++; requestAnimationFrame(f) }; requestAnimationFrame(f); setTimeout(() => r(n), 1000) }))
ok(frames > 20, `the main page draws again (${frames} frames in 1 s)`)
const t3 = await ytTime(), seek = await w.locator('[aria-label="Seek"], .transport-seek [role=slider]').first().getAttribute('aria-valuenow').catch(() => null)
ok(seek === null || Math.abs(Number(seek) - t3) < 3, `the main clock matches the song (${seek ?? 'no slider'} vs ${t3.toFixed(0)} s)`)
await w.screenshot({ path: 'reference/3.16/mini-yt-back.png', timeout: 15000 }).catch(() => {})
await app.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
