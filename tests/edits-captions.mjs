// Car edit: a video with captions turned on by default (nslJzMEjjYw) must play with no captions.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const ID = process.env.ID ?? 'nslJzMEjjYw'
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
await p.addInitScript((id) => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'caredit' }, version: 5 })); localStorage.setItem('hibiq.edits.deck', JSON.stringify({ order: [id], pos: 0, seen: [] })) }, ID)
// OLD=1 puts back the player before the fix (captions switched off only at onReady): must FAIL
if (process.env.OLD) await p.route(/caredit\/Edits\.tsx/, async (r) => { const x = await r.fetch(); const t = await x.text(); const u = t.replace(/onApiChange: ?\(\) ?=> ?s\.yt && capsOff\(s\.yt\),?/, '').replace(/if ?\(ev\.data === PLAYING\) capsOff\(s\.yt\);?/, ''); console.log('old code restored', t.length !== u.length); await r.fulfill({ response: x, body: u }) })
await p.goto('http://127.0.0.1:5173')
await demo(p).click()
await p.waitForFunction((id) => window.__hibiqEdits?.now()?.id === id && window.__hibiqEdits.now().slots[window.__hibiqEdits.now().cur].on, ID, { timeout: 45000 })
let caps = 0
for (let i = 0; i < 6; i++) {
  await p.waitForTimeout(2000)
  const f = p.frames().find((f) => /youtube/.test(f.url()))
  const n = f ? await f.evaluate(() => [...document.querySelectorAll('.ytp-caption-segment')].filter((e) => e.textContent.trim()).length).catch(() => 0) : 0
  caps += n
  if (i === 2) await p.screenshot({ path: 'reference/caredit/captions-check.png' })
}
console.log(caps ? `FAIL captions shown (${caps} samples)` : 'PASS no captions over the edit')
await b.close()
process.exit(caps ? 1 : 0)
