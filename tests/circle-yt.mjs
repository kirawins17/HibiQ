// Item 3 regression: circle look + in-app YouTube must show lyric lines on the stage (not only
// "Line synced" and the cover) at phone, tablet and laptop sizes, with nothing covering them.
// Fresh profile, muted, bridge pointed at no player. Usage: node tests/circle-yt.mjs
import { _electron as electron } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const app = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'hibiq-c-'))], env: { ...process.env, HIBIQ_DEV_URL: '', HIBIQ_BRIDGE_APP: 'no-such-player' } })
const w = await app.firstWindow()
await w.waitForLoadState('domcontentloaded')
await w.evaluate((s) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'circle', style: s }, version: 5 })), process.env.S || 'karaoke')
await w.reload(); await w.waitForTimeout(1500)
await w.evaluate((x) => window.__hibiqSearch.playNow(x), { videoId: 'dQw4w9WgXcQ', title: 'Never Gonna Give You Up', artist: 'Rick Astley', rawTitle: 'Rick Astley - Never Gonna Give You Up (Official Music Video)', channel: 'Rick Astley', thumb: '', durationMs: 213000 })
await w.waitForTimeout(30000)
let fails = ''
for (const [wd, ht] of [[390, 844], [768, 1024], [1366, 768]]) {
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].setContentSize(s[0], s[1]), [wd, ht])
  await w.waitForTimeout(1500)
  const r = await w.evaluate(() => {
    const st = document.querySelector('.stage'); const els = [...(st?.querySelectorAll('p,span,div') ?? [])].filter((e) => e.childElementCount === 0 && e.textContent.trim().length > 6)
    const vis = els.filter((e) => { const b = e.getBoundingClientRect(); if (b.width < 2) return false; const t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return t && (t === e || e.contains(t) || t.contains(e)) })
    return { texts: els.length, visible: vis.length, sample: vis.slice(0, 2).map((e) => e.textContent.slice(0, 30)), status: document.querySelector('.mn-now small')?.textContent }
  })
  console.log(wd, JSON.stringify(r))
  if (r.visible < 2) fails += ` ${wd}`
  await w.screenshot({ path: `reference/overnight/_cy-${process.env.S || 'karaoke'}-${wd}.png` })
}
await app.close()
if (fails) { console.error('FAIL: lyrics not visible at', fails); process.exit(1) }
console.log('PASS circle-yt')
