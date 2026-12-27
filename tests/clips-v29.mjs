// v2.9 clips: Car edit, the new style picker by keyboard, Ridgeline's terrain.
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
await rec('v29-caredit-edits', vp, start('caredit', {}), 20, async (p) => {
  await p.waitForTimeout(9000); await p.evaluate(() => window.__hibiqEdits?.skip())
})
await rec('v29-picker', vp, start('karaoke', {}), 16, async (p) => {
  await p.waitForTimeout(700); await p.keyboard.press('p'); await p.waitForTimeout(1500)
  await p.locator('.sp-group[aria-label="Phone UI"] .sp-pick').first().focus()
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowRight']) { await p.keyboard.press(k); await p.waitForTimeout(450) }
  await p.keyboard.press('Enter'); await p.waitForTimeout(1200)
  await p.getByRole('radio', { name: '3D Worlds' }).click(); await p.waitForTimeout(1200)
  await p.getByRole('radio', { name: 'Edits' }).click(); await p.waitForTimeout(1200)
  await p.locator('.mn-search input').click(); await p.keyboard.type('koi', { delay: 120 }); await p.waitForTimeout(800)
  await p.keyboard.press('Enter'); await p.waitForTimeout(1200); await p.keyboard.press('Escape'); await p.keyboard.press('Escape')
})
await rec('v29-ridgeline', vp, start('karaoke', {}), 26, async (p) => {
  await p.waitForTimeout(600); await p.keyboard.press('g'); await p.waitForTimeout(800)
  for (let k = 0; k < 22; k++) { await p.keyboard.down('ArrowRight'); await p.waitForTimeout(800); await p.keyboard.up('ArrowRight'); await p.waitForTimeout(200); const st = await p.evaluate(() => window.__game.state); if (st === 'crash' || st === 'empty') { await p.waitForTimeout(1200); await p.keyboard.press('Space') } }
})
await b.close()
