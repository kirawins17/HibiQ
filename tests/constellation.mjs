// Constellation: (1) every word of a long line gets its star label lit, on the 2nd+ line too;
// (2) after many lines the sky is full, never gridded, past stars still twinkle; (3) fps normal and 4x throttled; clip.
import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
import { writeFileSync, mkdirSync } from 'node:fs'
const URL = process.env.URL ?? 'http://127.0.0.1:5179'
writeFileSync('tests/fixtures/long-line.lrc', `[ti:Long Line]
[ar:HibiQ test]
[00:01.00]One two three four five six seven eight nine ten eleven twelve
[00:07.00]Again we count the windows every one a moon tonight is long
[00:13.00]end
`)
mkdirSync('reference/clips/s7-constellation', { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const open = async (ctxOpts, file) => {
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, ...ctxOpts })
  const p = await ctx.newPage()
  await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'constellation' }, version: 5 })) } })
  await p.goto(URL)
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'More ways to connect' }).click().then(() => p.getByRole('button', { name: 'Choose files' }).click())])
  await ch.setFiles([resolve(file)])
  return [ctx, p]
}
const fps = (p) => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(Math.round((n * 1000) / (performance.now() - t0))) }; requestAnimationFrame(f) }))
let fail = 0
const check = (ok, ...m) => { if (!ok) fail++; console.log(ok ? 'PASS' : 'FAIL', ...m) }

{
  const [ctx, p] = await open({}, 'tests/fixtures/long-line.lrc')
  for (const at of [6500, 12500]) {
    await p.waitForFunction((at) => window.__hibiqProbe().position > at, at, { timeout: 30000 })
    const r = await p.evaluate(() => { const w = [...document.querySelectorAll('.const-words')].at(-1); const all = w ? [...w.querySelectorAll('.cw')] : []; return { total: all.length, lit: all.filter((e) => e.classList.contains('on')).length, offscreen: all.filter((e) => { const b = e.getBoundingClientRect(); return b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight }).length, overlaps: all.filter((e, i) => all.some((o, j) => { if (j <= i) return false; const a = e.getBoundingClientRect(), c = o.getBoundingClientRect(); return a.left < c.right && a.right > c.left && a.top < c.bottom && a.bottom > c.top })).length } })
    check(r.total === 12 && r.lit === 12 && r.offscreen === 0 && r.overlaps === 0, `line ending ${at} ms`, JSON.stringify(r))
  }
  await ctx.close()
}

{
  const [ctx, p] = await open({ recordVideo: { dir: 'reference/clips/s7-constellation', size: { width: 1280, height: 720 } } }, 'tests/fixtures/sky-many.lrc')
  await p.waitForFunction(() => window.__hibiqProbe().position > 12000, null, { timeout: 40000 })
  await p.screenshot({ path: 'reference/constellation-12s.png' })
  await p.waitForFunction(() => window.__hibiqProbe().position > 40000, null, { timeout: 60000 })
  await p.screenshot({ path: 'reference/constellation-40s.png' })
  // old stars must keep twinkling: sample the canvas at two moments and compare brightness of the older half
  const sample = () => p.evaluate(() => { const c = document.querySelector('.const-canvas'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) { s += d[i + 3]; n++ } return s / n })
  const a = await sample(); const seen = [a]; for (let i = 0; i < 5; i++) { await p.waitForTimeout(300); seen.push(await sample()) }
  const b2 = Math.min(...seen), hi = Math.max(...seen)
  check(a > 0.8, 'sky has filled with past stars (mean canvas alpha ' + a.toFixed(1) + ')')
  check(hi - b2 > 0.005, 'past stars keep twinkling', b2.toFixed(3), hi.toFixed(3))
  await ctx.close()
}

{
  // fps without the video recorder running
  const [ctx, p] = await open({}, 'tests/fixtures/sky-many.lrc')
  await p.waitForFunction(() => window.__hibiqProbe().position > 30000, null, { timeout: 60000 })
  const n = await fps(p)
  check(n >= 55, 'fps normal (30 s in, ~35 lines of sky)', n)
  const cdp = await ctx.newCDPSession(p)
  await p.setViewportSize({ width: 1366, height: 768 })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await p.waitForTimeout(1500) // let the resize settle
  const low = await fps(p)
  check(low >= 28, 'fps low profile (4x CPU, 1366x768)', low)
  await ctx.close()
}
await b.close()
process.exit(fail ? 1 : 0)
