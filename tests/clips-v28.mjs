// v2.8 clip: the merged menu (reveal, bands, search, sections) and Ridgeline during an ad break, tucking into the menu when the ad ends.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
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
await rec('v28-menu-and-game', vp, start('karaoke', {}), 34, async (p) => {
  await p.waitForTimeout(600)
  const t = await p.locator('#menu-btn').boundingBox()
  await p.mouse.move(t.x + 24, t.y + 24, { steps: 10 }); await p.waitForTimeout(300); await p.mouse.click(t.x + 24, t.y + 24)
  await p.waitForTimeout(1400)
  for (const i of [1, 2, 3, 4]) { const r = await p.locator('.menu-row').nth(i).boundingBox(); await p.mouse.move(r.x + 160, r.y + r.height / 2, { steps: 10 }); await p.waitForTimeout(700) }
  await p.locator('.menu-row').nth(0).click(); await p.waitForTimeout(400)
  await p.locator('.mn-search input').click(); await p.keyboard.type('neon', { delay: 120 }); await p.waitForTimeout(500)
  await p.keyboard.press('Enter'); await p.waitForTimeout(900)
  await p.locator('.menu-row').nth(3).click(); await p.waitForTimeout(900)
  await p.locator('.menu-row').nth(0).click(); await p.waitForTimeout(1000)
  await p.keyboard.press('Escape'); await p.waitForTimeout(1200)
  await p.evaluate(() => window.__playback.getState().set({ ad: true })); await p.waitForTimeout(1500)
  await p.keyboard.press('Space'); await p.waitForTimeout(1000)
  for (let k = 0; k < 6; k++) { await p.keyboard.down('ArrowRight'); await p.waitForTimeout(900); await p.keyboard.up('ArrowRight'); await p.waitForTimeout(250) }
  await p.evaluate(() => window.__playback.getState().set({ ad: false })); await p.waitForTimeout(1600)
  await p.keyboard.press('p'); await p.waitForTimeout(1200); await p.locator('.menu-row').nth(0).click()
})
await b.close()
