// 3.12 rounds: can the album switch take the real app down? Many switches in the exe over DOM, canvas and
// WebGL styles and four window sizes. WebView2 brings a crashed page back by itself, so this looks for every
// sign of one: crash and close events, a lost marker on the page, extra loads, lost WebGL contexts on the
// page's own canvases, a dead process, and the shell's log.
//   node tests/rounds/r312-stress.mjs [--n 60] [--exe path] [--shots]     (n switches per window size)
import { demo } from '../_demo.mjs'
import { readFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from '../tauri-win32.mjs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const N = Number(arg('n', 60)), shots = process.argv.includes('--shots')
const STYLES = ['karaoke', 'neon', 'code', 'depth', 'constellation', 'aurora', 'koi', 'vinyl', 'branches', 'scrawl', 'typegarden', 'particles']
const app = await launch(arg('exe', 'src-tauri/target/release/hibiq.exe'), { env: { HIBIQ_TEST_HOOKS: '1' } })
const p = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await p.waitForLoadState('load')
const ev = []
p.on('crash', () => ev.push('crash event')); p.on('close', () => ev.push('page closed')); p.on('load', () => ev.push('page loaded again')); p.on('pageerror', (e) => ev.push('error ' + e.message.slice(0, 120)))
await p.locator('.startup-intro').waitFor({ state: 'detached', timeout: 20000 }).catch(() => {})
await demo(p).click({ timeout: 30000 })
await sleep(2500)
await p.evaluate(() => { window.__stressId = 'here'; window.__lost = 0; addEventListener('webglcontextlost', (e) => { if (e.target.isConnected) window.__lost++ }, true) })
const mem = () => { // private MB of our own process and everything it started
  const out = execFileSync('powershell', ['-NoProfile', '-Command', `$a=Get-CimInstance Win32_Process | select ProcessId,ParentProcessId,PrivatePageCount; $s=@(${app.child.pid}); do { $n=$s.Count; $s += $a | ? { $s -contains $_.ParentProcessId -and $s -notcontains $_.ProcessId } | % ProcessId } while ($s.Count -gt $n); ($a | ? { $s -contains $_.ProcessId } | measure PrivatePageCount -Sum).Sum/1MB`]).toString()
  return Math.round(Number(out))
}
let done = 0, glass = 0
const alive = async () => { const s = await p.evaluate(() => [window.__stressId, window.__lost]).catch((e) => [String(e.message).slice(0, 60), -1]); return s[0] === 'here' && app.child.exitCode === null && !ev.length ? s[1] : `GONE ${s[0]} exit ${app.child.exitCode} ${ev.join('; ')}` }
let dead = ''
const m = [mem()]
run: for (const [w, h] of [[1280, 800], [900, 600], [600, 900], [1920, 1080]]) {
  const dpr = await p.evaluate(() => devicePixelRatio)
  winSetRect(app.child.pid, 'HibiQ', 0, 0, w * dpr, h * dpr); await sleep(900)
  for (let i = 0; i < N; i++) {
    if (i % 5 === 0) { await p.evaluate((id) => window.__hibiqSetStyle(id), STYLES[(done / 5 | 0) % STYLES.length]).catch(() => {}); await sleep(900) }
    await p.keyboard.press('v').catch((e) => ev.push(e.message.slice(0, 80)))
    await sleep(350)
    if (await p.locator('.glass-sweep').count().catch(() => 0)) glass++
    if (shots) await p.screenshot().catch((e) => ev.push('screenshot: ' + e.message.slice(0, 80)))
    await sleep(i % 7 === 6 ? 60 : 1350) // now and then the next one comes before this one is over
    done++
    if (done % 25 === 0) { const a = await alive(); m.push(mem()); console.log(`${done} switches, ${w}x${h}, ${m.at(-1)} MB, lost contexts ${a}`); if (typeof a === 'string') { dead = a; break run } }
  }
}
const end = dead || (await alive())
const logs = readdirSync(app.dataDir, { recursive: true }).filter((f) => /\.log/.test(String(f)) && !/EBWebView/.test(String(f))).flatMap((f) => readFileSync(join(app.dataDir, String(f)), 'utf8').split('\n')).filter((l) => /crash|reload|gone|fail/i.test(l))
console.log(`${done} switches (${glass} seen in the glass), memory ${m.join(' ')} MB, ${typeof end === 'string' ? 'FAILED: ' + end : `page never went away, ${end} WebGL contexts lost`}; log lines: ${logs.length ? logs.slice(0, 5).join(' | ') : 'none'}; events: ${[...new Set(ev)].join(' | ') || 'none'}`)
await app.close()
process.exit(typeof end === 'string' ? 1 : 0)
