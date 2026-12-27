// Films the two pulls (the menu's Q taking the pointer, the bar taking a notice) into contact sheets.
//   PORT=5341 node tests/liquid-film-315.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
const OUT = 'reference/3.15/film'; mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(2500)
const cdp = await p.context().newCDPSession(p)
async function film(name, clip, at, act, ms) {
  const got = []; const on = (f) => { got.push([f.metadata.timestamp, f.data]); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }) }
  cdp.on('Page.screencastFrame', on); await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
  await p.waitForTimeout(80); let t0 = Date.now() / 1000; await act(); if (name === "notice") t0 = Date.now() / 1000; await p.waitForTimeout(ms); await cdp.send('Page.stopScreencast'); cdp.off('Page.screencastFrame', on)
  const picks = at.map((t) => got.reduce((a, x) => Math.abs(x[0] - t0 - t / 1000) < Math.abs(a[0] - t0 - t / 1000) ? x : a))
  const q = await b.newPage()
  const url = await q.evaluate(async ({ picks, clip }) => { const n = 4, s = 320 / clip.width, c = document.createElement('canvas'); c.width = 320 * n; c.height = Math.ceil(picks.length / n) * clip.height * s; const g = c.getContext('2d'); for (let i = 0; i < picks.length; i++) { const m = new Image(); m.src = 'data:image/png;base64,' + picks[i]; await m.decode(); g.drawImage(m, clip.x, clip.y, clip.width, clip.height, (i % n) * 320, Math.floor(i / n) * clip.height * s, 320, clip.height * s) } return c.toDataURL() }, { picks: picks.map((x) => x[1]), clip })
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(',')[1], 'base64')); await q.close(); console.log(name, got.length, 'frames')
}
const r = await p.locator('#qtab').boundingBox(); let [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
await p.mouse.move(700, 300); await p.mouse.move(720, 320); await p.waitForTimeout(400); await p.mouse.move(x, y); await p.waitForTimeout(60); await p.mouse.down(); await p.mouse.move(x + 60, y - 40, { steps: 4 }); await p.mouse.move(620, 420, { steps: 14 }); await p.mouse.up(); await p.mouse.move(1000, 120); await p.waitForTimeout(2400);
[x, y] = [620, 420]
await film('q', { x: x - 60, y: y - 130, width: 240, height: 200 }, [60, 120, 160, 200, 250, 300, 350, 420, 500, 580, 660, 760], () => p.mouse.move(x + 125, y - 72), 1000)
await b.close()
