// Frame rate and CPU on the built app in Electron (GPU on), fresh profile, muted, no real player.
// Scenes: bar and circle look playing the demo (normal and 4x CPU throttle, 1366x768), the top-bar
// squish, and the startup animation. Usage: node tests/overnight-perf.mjs <label> [appDir]
import { demo } from './_demo.mjs'
import { _electron as electron } from '@playwright/test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
const label = process.argv[2] || 'after', dir = resolve(process.argv[3] || '.')
const launch = async (player, intro = false) => {
  const app = await electron.launch({ cwd: dir, args: [dir, '--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'hibiq-p-'))], env: { ...process.env, HIBIQ_DEV_URL: '', HIBIQ_BRIDGE_APP: 'no-such-player' } })
  const w = await app.firstWindow()
  await w.waitForLoadState('domcontentloaded')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1366, 768))
  await w.evaluate(([pl, it]) => { localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: pl }, version: 5 })); if (it) localStorage.setItem('hibiq.force-intro', '1'); sessionStorage.clear() }, [player, intro])
  return { app, w }
}
const frames = (w, ms) => w.evaluate((ms) => new Promise((r) => { const ts = []; const t0 = performance.now(); const f = (t) => { ts.push(t); if (t - t0 < ms) requestAnimationFrame(f); else { const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b); r({ fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1), p95ms: +d[Math.floor(d.length * 0.95)].toFixed(1), worstMs: +d.at(-1).toFixed(1) }) } }; requestAnimationFrame(f) }), ms)
const cpu = async (app, ms) => { await app.evaluate(({ app }) => app.getAppMetrics()); await new Promise((z) => setTimeout(z, ms)); return +(await app.evaluate(({ app }) => app.getAppMetrics())).reduce((a, m) => a + m.cpu.percentCPUUsage, 0).toFixed(1) }
const res = { label }
for (const player of ['bar', 'circle']) {
  const { app, w } = await launch(player)
  await w.reload(); await w.waitForTimeout(1500)
  await demo(w).click(); await w.waitForTimeout(3000)
  res[player] = await frames(w, 5000)
  res[player].cpuPct = await cpu(app, 5000)
  const cdp = await w.context().newCDPSession(w)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  res[player + '4x'] = await frames(w, 5000)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  if (player === 'bar') {
    res.squish = await w.evaluate(() => new Promise((r) => {
      const nav = document.querySelector('.dock-nav'); if (!nav) return r(null)
      const ts = []; const isl = document.createElement('div'); isl.className = 'island'; isl.textContent = 'test'
      const f = (t) => { ts.push(t); if (nav.classList.contains('squish') || ts.length < 3) requestAnimationFrame(f); else { const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b); isl.remove(); r({ ms: Math.round(ts.at(-1) - ts[0]), fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1), worstMs: +d.at(-1).toFixed(1) }) } }
      document.querySelector('.app').appendChild(isl); requestAnimationFrame(f)
    }))
  }
  await app.close()
}
{
  const { app, w } = await launch('bar', true)
  await w.reload()
  res.intro = await w.evaluate(() => new Promise((r) => { const ts = []; let seen = false; const f = (t) => { ts.push(t); const on = !!document.querySelector('.startup-intro'); seen ||= on; if (on || (!seen && ts.length < 120)) requestAnimationFrame(f); else { if (!seen) return r(null); const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b); r({ ms: Math.round(ts.at(-1) - ts[0]), fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1), p95ms: +d[Math.floor(d.length * 0.95)].toFixed(1), worstMs: +d.at(-1).toFixed(1) }) } }; requestAnimationFrame(f) }))
  await app.close()
}
console.log(JSON.stringify(res))
writeFileSync(`reference/overnight/perf-${label}.json`, JSON.stringify(res, null, 1))
