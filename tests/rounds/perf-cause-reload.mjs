// does a page reload leave the old loopback capture running? thread count and cpu of hibiq.exe itself after N reloads
import { demo } from '../_demo.mjs'
import { launch, sleep } from '../tauri-launch.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const a = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-pcrl-')) })
const w = await a.page((u) => /^http:\/\/tauri\.localhost\//.test(u))
const pid = a.child.pid
const th = () => Number(execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).Threads.Count`], { encoding: 'utf8' }).trim())
const cpu = async () => { const c = () => Number(execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).TotalProcessorTime.TotalSeconds`], { encoding: 'utf8' }).trim()); const a1 = c(), t = Date.now(); await sleep(8000); return Math.round(((c() - a1) / ((Date.now() - t) / 1000)) * 1000) / 10 }
await demo(w).waitFor({ state: 'visible' }); await sleep(10000)
console.log('reloads 0: threads', th(), 'hibiq.exe cpu%', await cpu())
for (let n = 1; n <= 4; n++) {
  await w.reload({ waitUntil: 'load' }); await sleep(10000)
  if (n % 2 === 0) console.log('reloads', n, ': threads', th(), 'hibiq.exe cpu%', await cpu())
}
await a.close()
