// Every achievement's big badge: the medal round, the text whole and on one left edge, the card centred and inside the window.
//   node tests/badges.mjs http://127.0.0.1:5341 [outdir]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const out = process.argv.slice(2).find((a) => !/^https?:/.test(a)) ?? 'reference/3.17/badges'
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
for (const [w, h] of [[1366, 768], [760, 600], [380, 700]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await demo(p).click(); await p.waitForTimeout(1500)
  // the very module the app loaded (the dev server may have stamped its address after an edit)
  await p.evaluate(() => { const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/src\/core\/eggs\.ts/.test(n)).pop(); window.__eggs = import(u ?? '/src/core/eggs.ts') })
  const ids = await p.evaluate(async () => (await import('/src/core/achievements.ts')).ACHIEVEMENTS.map((a) => a.id))
  for (const id of ids) {
    await p.evaluate(async (id) => (await window.__eggs).useEggStage.setState({ badge: id }), id)
    await p.waitForTimeout(1300)
    const m = await p.evaluate(() => {
      const q = (s) => document.querySelector(s), r = (e) => e.getBoundingClientRect(), c = r(q('.ach-badge')), md = r(q('.ach-badge-medal'))
      const lines = ['kicker', 'name', 'blurb'].map((k) => { const e = q(`.ach-badge-${k}`), g = document.createRange(); g.selectNodeContents(e); const t = g.getClientRects(), bx = g.getBoundingClientRect(); return { left: bx.left, right: bx.right, top: bx.top, bottom: bx.bottom, n: new Set([...t].map((x) => Math.round(x.top))).size } })
      return { card: [c.left, c.top, c.right, c.bottom].map(Math.round), medal: [md.width, md.height].map(Math.round), mid: (md.top + md.bottom) / 2 - (lines[0].top + lines[2].bottom) / 2, lefts: lines.map((l) => +l.left.toFixed(1)), rows: lines.map((l) => l.n), inside: lines.every((l) => l.left >= md.right && l.right <= c.right - 8 && l.top >= c.top + 4 && l.bottom <= c.bottom - 4), centre: (c.left + c.right) / 2 - innerWidth / 2 }
    })
    await p.screenshot({ path: `${out}/${id}-${w}.png`, clip: { x: 0, y: 0, width: w, height: Math.min(h, 420) } })
    const good = m.medal[0] === 76 && m.medal[1] === 76 && Math.max(...m.lefts) - Math.min(...m.lefts) < 2.5 && m.inside && Math.abs(m.centre) < 1.5 && m.card[0] >= 8 && m.card[2] <= w - 8 && m.rows[0] === 1 && Math.abs(m.mid) < 4
    ok(good, `${w} ${id}: ${JSON.stringify(m)}`)
    await p.evaluate(async () => (await window.__eggs).useEggStage.setState({ badge: null })); await p.waitForTimeout(350)
  }
  ok(!errs.length, `${w}: no page errors ${errs.join(' | ')}`)
  await p.close()
}
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
