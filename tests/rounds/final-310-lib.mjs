// shared helpers for the final-310 runs
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from './win32.mjs'
export { sleep, join, mkdtempSync, rmSync, tmpdir }
export const OUT = 'reference/3.10-final'; mkdirSync(OUT, { recursive: true })
export const EXE = 'src-tauri/target/release/hibiq.exe'
export const yt = (videoId, title, artist, durationMs) => ({ videoId, title, artist, rawTitle: title, channel: artist, thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs })
export const DANCE = yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000)
export async function start(dataDir, env = {}) {
  const app = await launch(EXE, { dataDir, env: { HIBIQ_TEST_HOOKS: '1', ...env } })
  const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
  const errs = []
  w.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
  w.on('pageerror', (e) => errs.push('pageerror ' + String(e?.message ?? e).slice(0, 200)))
  await w.waitForLoadState('load'); await sleep(3000)
  const DPR = await w.evaluate(() => devicePixelRatio)
  const setSize = async (width, height) => {
    let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR)); let got
    for (let i = 0; i < 3; i++) { await sleep(700); got = await w.evaluate(() => [innerWidth, innerHeight]); if (got[0] === width && got[1] === height) break
      info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((width - got[0]) * DPR), info.h + Math.round((height - got[1]) * DPR)) }
    return got
  }
  const shot = (n) => w.screenshot({ path: join(OUT, n + '.png') })
  const rect = (s) => w.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }, s)
  const openMenu = async () => { const h = await w.evaluate(() => innerHeight); await w.mouse.move(8, h / 2); await w.mouse.move(14, h / 2 + 6); await w.keyboard.press('p'); await sleep(1000) }
  const closeMenu = async () => { await w.keyboard.press('Escape'); await sleep(900) }
  return { app, w, errs, setSize, shot, rect, openMenu, closeMenu, close: async () => { await app.close(); await sleep(1500) } }
}
export const ov = (a, b) => a && b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
