// Car edit soak in the desktop app: many handovers in a row, logging memory and any renderer crash.
import { demo } from './_demo.mjs'
import { _electron as electron } from '@playwright/test'
const MIN = Number(process.env.MIN ?? 8)
const app = await electron.launch({ args: ['.', '--mute-audio', `--user-data-dir=${process.env.TEMP}/hibiq-test-profile`], env: { ...process.env, HIBIQ_DEV_URL: '' } })
await app.evaluate(({ app }) => { globalThis.gone = []; app.on('render-process-gone', (_e, _w, d) => globalThis.gone.push('renderer ' + JSON.stringify(d))); app.on('child-process-gone', (_e, d) => globalThis.gone.push('child ' + JSON.stringify(d))) })
const win = await app.firstWindow(); await win.waitForTimeout(2500)
await win.evaluate(() => { const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":5}'); s.state.style = 'caredit'; localStorage.setItem('hibiq.settings', JSON.stringify(s)) })
await win.reload(); await win.waitForTimeout(2500)
if ((await win.evaluate(() => window.__hibiqProbe?.().mode)) === 'none') await demo(win).click()
await win.evaluate(() => { window.__gap = 0; let l = performance.now(); const f = (t) => { window.__gap = Math.max(window.__gap, t - l); l = t; requestAnimationFrame(f) }; requestAnimationFrame(f); window.__since = () => performance.now() - l })
let shots = 0
const end = Date.now() + MIN * 60000
let n = 0, last = null, dead = ''
while (Date.now() < end && !dead) {
  try {
    const id = await Promise.race([win.evaluate(() => { const s = window.__hibiqEdits?.now(); const x = s?.slots[s.cur]; if (x?.on && !s.switching) { window.__hibiqEdits.skip(); return x.id } return null }), new Promise((_, r) => setTimeout(() => r(new Error('js frozen 15 s')), 15000))])
    const since = await win.evaluate(() => window.__since())
    if (since > 5000) throw new Error(`no frames for ${Math.round(since)} ms`)
    if (id) { await win.screenshot({ path: 'reference/soak.png', timeout: 15000 }); shots++ }
    if (id && id !== last) { n++; last = id }
    if (id && n % 10 === 0) console.log(n, await app.evaluate(({ app }) => app.getAppMetrics().map((m) => m.type + ':' + Math.round(m.memory.workingSetSize / 1024) + 'MB').join(' ')))
  } catch (e) { dead = e.message.split('\n')[0] }
  await new Promise((r) => setTimeout(r, 400))
}
console.log('screenshots', shots, 'longest gap between frames', await Promise.race([win.evaluate(() => Math.round(window.__gap)).catch(() => '?'), new Promise((r) => setTimeout(() => r('?'), 5000))]), 'ms')
const gone = await app.evaluate(() => globalThis.gone).catch(() => ['app gone'])
console.log(n, 'handovers', dead || 'no freeze', JSON.stringify(gone), dead || gone.length ? 'FAIL' : 'PASS')
await Promise.race([app.close(), new Promise((r) => setTimeout(r, 5000))]); process.exit(dead || gone.length ? 1 : 0)
