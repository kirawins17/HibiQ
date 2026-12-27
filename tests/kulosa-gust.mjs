// Ku Lo Sa: six frames across one gust of wind in the sky, cropped to the coat and hair, side by side.
//   npx vite --port 5364 --strictPort, then: node tests/kulosa-gust.mjs http://127.0.0.1:5364 [x y w h]
// Writes tests/shots/kulosa/gust.png (1920x1080 window).
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { BASE, args } from './url.mjs'
import { boot, play, seek, COLLAB } from './kulosa-lib.mjs'

const OUT = 'tests/shots/kulosa'
const TMP = `${OUT}/gust-tmp`
mkdirSync(TMP, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const [x, y, w, h] = args.length >= 4 ? args.slice(0, 4).map(Number) : [0, 0, 1920, 1080]
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 }); await p.waitForTimeout(2500)
await boot(p)
await p.evaluate(() => window.__settings.getState().setStyle('karaoke'))
await play(p, COLLAB, 19); await wait(1600)
await p.evaluate(() => window.__k.eggs.useEggStage.setState({ badge: null }))
// calm, rising, peak, falling, calm again (the gust that tops out about 1:31)
const ts = [28.75, 29.75, 30.5, 31.5, 32.75, 33.5]
for (const [i, t] of ts.entries()) {
  await seek(p, t, false); await wait(700)
  await p.screenshot({ path: `${TMP}/${i}.png`, clip: { x, y, width: w, height: h } })
}
await b.close()
execFileSync('python', ['-I', '-c', `
import sys
from PIL import Image, ImageDraw
ims = [Image.open(f'${TMP}/{i}.png').convert('RGB') for i in range(6)]
W, H = ims[0].size
s = Image.new('RGB', (W * 3 + 8, H * 2 + 4), 'white')
for i, im in enumerate(ims): s.paste(im, ((i % 3) * (W + 4), (i // 3) * (H + 4)))
s.save('${OUT}/gust.png')
`])
rmSync(TMP, { recursive: true, force: true })
console.log('wrote', `${OUT}/gust.png`)
