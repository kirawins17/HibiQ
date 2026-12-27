// Packaged-app smoke test: launches a built HibiQ.exe (default: release/win-unpacked) with a throwaway
// profile, muted and detached from the real player, plays the silent demo and walks every style,
// checking that each one draws (WebGL styles get a live context) and nothing throws.
//   node tests/packaged-smoke.mjs [path\to\HibiQ.exe]
import { demo } from './_demo.mjs'
import { _electron as electron } from 'playwright'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const exe = process.argv[2] ?? 'release/win-unpacked/HibiQ.exe'
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const app = await electron.launch({ executablePath: exe, args: ['--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'glow-smoke-')), ...(process.env.SMOKE_ARGS?.split(' ').filter(Boolean) ?? [])], env: { ...process.env, HIBIQ_BRIDGE_APP: 'no-such-player' } })
const w = await app.firstWindow()
const errs = []; w.on('pageerror', (e) => errs.push(e.message)); w.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await demo(w).click({ timeout: 30000 })
const gpu = await w.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const d = g?.getExtension('WEBGL_debug_renderer_info'); return g ? g.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : g.RENDERER) : 'none' })
console.log('renderer', gpu)
ok(gpu !== 'none', 'WebGL2 is available')
const ids = [...readFileSync('src/styles/index.ts', 'utf8').matchAll(/\{ id: '([a-z-]+)'/g)].map((m) => m[1])
for (const id of ids) {
  await w.evaluate((id) => window.__hibiqSetStyle(id), id)
  await w.waitForTimeout(1800)
  const drawn = await w.evaluate((id) => { const wrap = document.querySelector(`.style-wrap[data-id="${id}"]`) ?? document.querySelector('.style-wrap'); return !!wrap?.firstElementChild && !document.querySelector('.style-loading') }, id)
  ok(drawn, `${id} draws`)
}
ok(errs.length === 0, 'no errors ' + errs.slice(0, 3).join(' | '))
await app.close()
process.exit(bad ? 1 : 0)
