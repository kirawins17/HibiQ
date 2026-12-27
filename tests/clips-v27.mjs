// v2.7 clips: the red circle-reveal menu, Car edit with a creator reel, the koi food rush, Drive & Listen's intro.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
async function rec(name, vp, setup, secs, act) {
  const TMP = `reference/clips/.f-${name}`
  rmSync(TMP, { recursive: true, force: true }); mkdirSync(TMP, { recursive: true })
  const p = await b.newPage({ viewport: vp })
  await setup(p)
  const cdp = await p.context().newCDPSession(p)
  const frames = []
  cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp, d: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: vp.width, maxHeight: vp.height })
  await Promise.all([p.waitForTimeout(secs * 1000), act ? act(p) : null])
  await cdp.send('Page.stopScreencast')
  await p.close()
  let list = ''
  frames.forEach((f, i) => { writeFileSync(`${TMP}/${i}.jpg`, Buffer.from(f.d, 'base64')); list += `file '${i}.jpg'\nduration ${(i < frames.length - 1 ? frames[i + 1].t - f.t : 0.033).toFixed(4)}\n` })
  writeFileSync(`${TMP}/l.txt`, list)
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', `${TMP}/l.txt`, '-vf', 'fps=30,scale=1280:-2', '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `reference/clips/${name}.mp4`])
  rmSync(TMP, { recursive: true, force: true })
  console.log(name, frames.length, 'frames')
}
const start = (style, extra) => async (p) => {
  await p.addInitScript(([style, extra]) => { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style, ...extra.settings }, version: 5 })); if (extra.car) localStorage.setItem('hibiq.caredit', JSON.stringify(extra.car)) }, [style, extra])
  await p.goto(BASE)
  await demo(p).click()
  await p.mouse.move(1, 300)
  await p.waitForTimeout(2500)
  if (extra.hw) await p.evaluate((hw) => window.__hibiqDisplay(hw), extra.hw)
  await p.mouse.move(p.viewportSize().width - 1, p.viewportSize().height / 2)
  await p.waitForTimeout(1500)
}
const vp = { width: 1280, height: 720 }
await rec('menu-reveal', vp, start('kinetic', {}), 9, async (p) => {
  await p.waitForTimeout(500)
  const t = await p.locator('#menu-btn').boundingBox()
  await p.mouse.move(t.x + 20, t.y + 15, { steps: 8 }); await p.mouse.click(t.x + 20, t.y + 15)
  await p.waitForTimeout(1500)
  for (const i of [0, 1, 2, 4]) { const r = await p.locator('.menu-row').nth(i).boundingBox(); await p.mouse.move(r.x + 160, r.y + r.height / 2, { steps: 10 }); await p.waitForTimeout(900) }
  await p.mouse.move(640, 700, { steps: 8 }); await p.waitForTimeout(400)
  await p.keyboard.press('Escape')
})
await rec('koi-food-rush', vp, start('koi', { settings: { lowPower: 'off' } }), 10, async (p) => {
  await p.waitForTimeout(1500); await p.mouse.click(760, 380); await p.waitForTimeout(3500); await p.mouse.click(520, 300)
})
await rec('drive-intro-after-menu', vp, start('reel', {}), 12, async (p) => {
  await p.waitForTimeout(400); await p.keyboard.press('p'); await p.waitForTimeout(1200)
  await p.evaluate(() => window.__hibiqSetStyle('drive')); await p.waitForTimeout(1500)
  await p.keyboard.press('Escape')
})
await b.close()
