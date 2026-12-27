// Drive inside the desktop app (hibiq:// origin): the YouTube drive must actually play there.
// Touches nothing but the style, and puts the saved style back afterwards. Never controls the player.
// A fresh profile every run unless HIBIQ_TEST_PROFILE names one.
import { demo } from './_demo.mjs'
import { _electron as electron } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const profile = process.env.HIBIQ_TEST_PROFILE ?? mkdtempSync(join(tmpdir(), 'hibiq-drive-'))
const app = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + profile], env: { ...process.env, HIBIQ_DEV_URL: '', HIBIQ_BRIDGE_APP: process.env.HIBIQ_BRIDGE_APP ?? 'no-such-player' } })
const win = await app.firstWindow()
const errors = []
win.on('pageerror', (e) => errors.push(String(e)))
await win.waitForLoadState('domcontentloaded')
await win.waitForTimeout(2500)
const saved = await win.evaluate(() => localStorage.getItem('hibiq.settings'))
const mode = await win.evaluate(() => window.__hibiqProbe?.().mode)
if (mode === 'none') await demo(win).click()
await win.evaluate(() => {
  const k = 'hibiq.settings'
  const s = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":5}')
  s.state.style = 'drive'
  localStorage.setItem(k, JSON.stringify(s))
})
await win.reload()
await win.waitForTimeout(2500)
if ((await win.evaluate(() => window.__hibiqProbe?.().mode)) === 'none') await demo(win).click()
// a covered window pauses the drive on purpose
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.setAlwaysOnTop(true) })
console.log('visible', await win.evaluate(() => !document.hidden))
let rolling = false
const seen = [] // the player's states in order, for a failed run
const t0 = Date.now()
for (let i = 0; i < 40 && !rolling; i++) {
  await win.waitForTimeout(500)
  rolling = (await win.locator('.drive.rolling').count()) > 0
  const s = await win.locator('.drive').getAttribute('data-yt').catch(() => null)
  if (s !== seen.at(-1)) seen.push(s)
}
// what the YouTube frame itself shows, for a failed run (an error card, an ad, a stalled stream)
const inside = rolling ? '' : (await Promise.all(win.frames().filter((f) => /youtube/.test(f.url())).map((f) => f.evaluate(() => {
  const v = document.querySelector('video'), m = document.querySelector('#movie_player')
  return JSON.stringify({ id: m?.getVideoData?.().video_id, src: !!v?.src, ready: v?.readyState, net: v?.networkState, paused: v?.paused, t: v?.currentTime, err: v?.error?.code, cls: m?.className.split(' ').filter((c) => /ad|error|unstarted|buffering|paused|playing/.test(c)).join(' '), msg: document.querySelector('.ytp-error')?.textContent?.slice(0, 120) })
}).catch((e) => String(e).slice(0, 80))))).join(' ')
console.log(`waited ${((Date.now() - t0) / 1000).toFixed(1)} s`)
// data-yt: the player's last state (ready, playing, buffering...); .drive-fallback:not(.loading) is the give-up card
const yt = await win.locator('.drive').getAttribute('data-yt').catch(() => null)
const failed = await win.locator('.drive-fallback:not(.loading)').count()
const skipped = await win.locator('.drive').getAttribute('data-stalls').catch(() => null)
console.log(rolling ? `PASS drive video plays in the desktop app (player ${yt})` : `FAIL no drive video in the desktop app (player ${yt}, states ${seen.join(' > ')}, skipped ${skipped ?? 0}, gave up: ${!!failed}, mode ${mode}) ${inside}`)
await win.screenshot({ path: rolling ? 'reference/electron-drive.png' : 'reference/electron-drive-fail.png' })
await win.evaluate((v) => (v ? localStorage.setItem('hibiq.settings', v) : localStorage.removeItem('hibiq.settings')), saved)
console.log(errors.length ? 'ERRORS ' + errors.join(' | ') : 'no page errors')
await app.close()
process.exit(rolling ? 0 : 1)
