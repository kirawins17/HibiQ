// Desktop capture of the mini player, to see its real transparency: node tests/tauri-probe.mjs <exe>
import { execFileSync } from 'node:child_process'
import { launch, sleep } from './tauri-launch.mjs'
const app = await launch(process.argv[2])
const w = await app.page((u) => u.startsWith('http://tauri.localhost/'))
await sleep(3000)
await w.evaluate(() => window.hibiq.toggleMini(true))
const mini = await app.page((u) => u.endsWith('#mini'))
await sleep(2500)
const b = await mini.evaluate(() => [screenX, screenY, outerWidth, outerHeight, devicePixelRatio])
const [x, y, cw, ch] = b.map((v, i) => (i < 4 ? Math.round(v * b[4]) : v))
execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Drawing; $bmp = New-Object Drawing.Bitmap ${cw + 40}, ${ch + 40}; $g = [Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen(${x - 20}, ${y - 20}, 0, 0, $bmp.Size); $bmp.Save('reference/tauri-mini-desktop.png')`])
console.log('mini at', b)
await app.close()
