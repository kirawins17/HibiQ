// Round 3 shell-features: early window show (window_ready), white flash sampler, startup log lines
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
const OUT = 'reference/3.9-rounds/round-3/shell-features/startup'
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-r3start-'))
const samp = spawn('powershell', ['-NoProfile', '-File', 'tests/rounds/shell-features-r3-sampler.ps1', '-Out', OUT, '-Seconds', '14'], { stdio: ['ignore', 'pipe', 'ignore'] })
let txt = ''; samp.stdout.on('data', (d) => (txt += d))
await sleep(1500) // let the sampler's Add-Type finish
const t0 = Date.now()
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir, env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
console.log('page found after ms', Date.now() - t0)
await new Promise((r) => samp.on('close', r))
writeFileSync(OUT + '/frames.txt', txt)
const lines = txt.trim().split('\n'); console.log('sampler lines', lines.length); console.log(lines.slice(0, 14).join('\n')); console.log(lines.slice(-2).join('\n'))
await sleep(500)
console.log('---- log'); console.log(readFileSync(join(dataDir, 'logs', 'hibiq.log'), 'utf8').split('\n').slice(0, 30).join('\n'))
await app.close()
