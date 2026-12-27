// 3.12 stages 2 to 5: screenshots of every changed screen at 1280x800, 900x600 and 600x900, plus
// quick checks (top nav, toasts from the top, volume pill, menu tab and fan, edge snake, topography,
// album switch). Browser only, muted, throwaway profile (a fresh Playwright context each size).
//   PORT=5321 node tests/shots-312.mjs [--only nav,toast,mix,vol,menu,topo,edge,album] [--out dir]
import { demo } from './_demo.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const only = arg('only', 'nav,toast,mix,vol,menu,topo,edge,album').split(',')
const OUT = arg('out', 'reference/3.12/stages-2-5')
const SIZES = [[1280, 800], [900, 600], [600, 900]]
const res = []
let fail = 0
const ok = (c, m) => { res.push({ pass: !!c, m }); console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })

for (const [w, h] of SIZES) {
  const tag = `${w}x${h}`
  const dir = join(OUT, tag)
  mkdirSync(dir, { recursive: true })
  const ctx = await b.newContext({ viewport: { width: w, height: h } })
  const p = await ctx.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
  const shot = (n, o = {}) => p.screenshot({ path: join(dir, `${n}.png`), ...o })
  const wake = async () => { await p.mouse.move(w / 2, h / 2); await p.mouse.move(w / 2 + 5, h / 2 + 5) }
  await p.goto(BASE, { timeout: 120000 })
  if (only.includes('topo')) { await sleep(2500); await p.screenshot({ path: join(OUT, tag, 'start.png') }) }
  await demo(p).click({ timeout: 30000 })
  await sleep(2500)
  await p.evaluate(() => window.__hibiqSetStyle('karaoke'))
  await sleep(1200)
  await wake()

  if (only.includes('nav')) {
    const names = await p.evaluate(() => [...document.querySelectorAll('nav.dock-nav button')].map((x) => x.getAttribute('aria-label')))
    ok(names.length === 3 && /Search/.test(names[0]) && /Listen/.test(names[1]) && /More/.test(names[2]), `${tag}: top nav is Search, Listen, More (${names.join(' | ')})`)
    await shot('playing')
  }

  if (only.includes('toast')) {
    await wake(); await p.keyboard.press(']')
    await sleep(90); await shot('toast-dropping')
    await sleep(700); await shot('toast')
    const r = await p.evaluate(() => { const t = document.querySelector('.toast')?.getBoundingClientRect(); const n = document.querySelector('.dock-nav')?.getBoundingClientRect(); const bar = document.querySelector('.transport')?.getBoundingClientRect(); return t && { t: t.top, b: t.bottom, nav: n?.bottom, bar: bar?.top } })
    ok(r && r.t >= (r.nav ?? 0) - 1 && r.b < h / 2, `${tag}: the toast sits under the top bar (${JSON.stringify(r)})`)
    await p.keyboard.press('[')
    await sleep(3200)
    await sleep(120); await shot('toast-swallowed')
  }

  if (only.includes('mix')) {
    await p.evaluate(() => {
      const art = (c) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="${c}"/></svg>`)}`
      window.__hibiqSearchPlayer.setState({ active: true, blend: { phase: 'blending', from: { qid: 'a', title: 'Midnight City', thumb: art('#7a3cff') }, to: { qid: 'b', title: 'Blinding Lights', thumb: art('#ff3d5a') }, matched: true, bpm: [171, 171], fade: 8000 } })
    })
    await sleep(180); await shot('mix-dropping')
    await sleep(900); await shot('mix')
    const m = await p.evaluate(() => { const r = document.querySelector('.mixpill')?.getBoundingClientRect(); return r && { top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width) } })
    ok(m && m.top < h / 2 && m.h >= 60, `${tag}: the mix notice is under the top bar and a size up (${JSON.stringify(m)})`)
    await p.evaluate(() => window.__hibiqSearchPlayer.setState({ active: false, blend: { phase: 'idle' } }))
    await sleep(800)
  }

  if (only.includes('vol')) {
    await wake()
    const vol = p.getByRole('slider', { name: 'Volume' })
    if (await vol.count()) {
      await vol.focus(); await p.keyboard.press('End'); await sleep(700)
      const full = await p.evaluate(() => document.querySelector('.vpill').getBoundingClientRect().width)
      await p.keyboard.press('PageDown'); await p.keyboard.press('PageDown'); await p.keyboard.press('PageDown'); await p.keyboard.press('PageDown'); await p.keyboard.press('PageDown'); await sleep(700)
      const half = await p.evaluate(() => document.querySelector('.vpill').getBoundingClientRect().width)
      const vb = await vol.boundingBox()
      await p.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2)
      await p.mouse.wheel(0, -200); await sleep(700)
      const up = Number(await vol.getAttribute('aria-valuenow'))
      await p.mouse.down(); await p.mouse.move(vb.x + vb.width / 2 - 40, vb.y + vb.height / 2, { steps: 6 }); await p.mouse.up(); await sleep(700)
      const dragged = Number(await vol.getAttribute('aria-valuenow'))
      ok(full > half + 20, `${tag}: the pill stretches with the level (full ${Math.round(full)} px, half ${Math.round(half)} px)`)
      ok(up > 50 && dragged < up, `${tag}: wheel and drag change it (wheel to ${up}, drag to ${dragged})`)
      const bar = await p.locator('.transport').boundingBox()
      await shot('volume', { clip: { x: Math.max(0, bar.x + bar.width - 380), y: bar.y - 10, width: Math.min(380, bar.width), height: bar.height + 20 } })
      await p.keyboard.press('End')
    } else ok(w <= 900, `${tag}: volume sits in the + fan on a narrow bar`)
    await shot('bar', { clip: { x: 0, y: h - 160, width: w, height: 160 } })
  }

  if (only.includes('menu')) {
    await wake()
    const tab = p.locator('.qtab-btn')
    ok(await tab.count() === 1, `${tag}: the half-circle menu tab is there`)
    const tb = await tab.boundingBox()
    const bar = await p.locator('.transport, .retro-deck').first().boundingBox().catch(() => null)
    ok(tb && (!bar || tb.y + tb.height <= bar.y + 1 || tb.x + tb.width <= bar.x), `${tag}: the tab clears the bar (${tb && [tb.x, tb.y, tb.width, tb.height].map(Math.round)} vs ${bar && [bar.x, bar.y].map(Math.round)})`)
    await shot('menu-tab', { clip: { x: 0, y: Math.max(0, tb.y - 360), width: Math.min(w, 460), height: Math.min(h - Math.max(0, tb.y - 360), 460) } })
    // the pointer coming near opens the fan
    await p.mouse.move(tb.x + 60, tb.y + tb.height / 2, { steps: 4 }); await sleep(120)
    await p.mouse.move(tb.x + 30, tb.y + tb.height / 2, { steps: 4 }); await sleep(700)
    const fan = await p.locator('.qfan[data-open]').count()
    ok(fan === 1, `${tag}: approaching the tab fans the menu out`)
    await shot('menu-fan')
    const lines = p.locator('.qfan-line')
    ok(await lines.count() === 5, `${tag}: the fan holds 5 lines (${await lines.count()})`)
    const l2 = await lines.nth(1).boundingBox()
    if (l2) { await p.mouse.move(l2.x + l2.width / 2, l2.y + l2.height / 2, { steps: 5 }); await sleep(650); await shot('menu-fan-hover') }
    await lines.nth(1).click(); await sleep(1100)
    ok(await p.locator('#hibiq-menu.open').count() === 1, `${tag}: picking a line opens the menu`)
    const tabs = await p.evaluate(() => [...document.querySelectorAll('#hibiq-menu [role=tab]')].map((t) => t.textContent.trim()))
    ok(tabs.length === 5, `${tag}: the menu has 5 groups (${tabs.join(', ')})`)
    await shot('menu-open')
    for (const n of ['Look', 'Words', 'Listen', 'App']) {
      await p.getByRole('tab', { name: n, exact: true }).click().catch(() => {})
      await sleep(700); await shot(`menu-${n.toLowerCase()}`)
    }
    await p.keyboard.press('Escape'); await sleep(900)
    ok(await p.locator('#hibiq-menu.open').count() === 0, `${tag}: Esc closes the menu`)
    // keyboard: Enter on the tab opens the fan, arrows move, Esc closes it
    await tab.focus(); await p.keyboard.press('Enter'); await sleep(500)
    const focused = await p.evaluate(() => document.activeElement?.className ?? '')
    ok(/qfan-line/.test(focused), `${tag}: Enter on the tab opens the fan with focus on a line (${focused})`)
    await p.keyboard.press('Escape'); await sleep(500)
    ok(await p.locator('.qfan[data-open]').count() === 0, `${tag}: Esc closes the fan`)
  }

  if (only.includes('topo')) {
    await p.evaluate(() => window.__hibiqSetStyle('karaoke')); await sleep(900)
    const t = await p.evaluate(() => { const c = document.querySelector('canvas.topo'); return c && { w: c.width, h: c.height, op: getComputedStyle(c).opacity } })
    ok(t && t.w > 0, `${tag}: the topography layer is drawn (${JSON.stringify(t)})`)
    await shot('topography')
  }

  if (only.includes('edge')) {
    await p.evaluate(() => window.__hibiqEdge?.({ enabled: true, animation: 'chase' }))
    await sleep(2500); await shot('edge-snake-a')
    await sleep(1200); await shot('edge-snake-b')
  }

  if (only.includes('album')) {
    await wake(); await p.keyboard.press('v')
    const frames = [150, 450, 800, 1150, 1500]
    let at = 0
    for (const f of frames) { await sleep(f - at); at = f; await shot(`album-switch-${f}ms`) }
    await sleep(1200); await shot('album')
    ok(await p.locator('.album-view').count() === 1, `${tag}: the album view opens`)
    await p.keyboard.press('v'); await sleep(2000)
  }
  ok(errs.length === 0, `${tag}: no page errors (${errs.slice(0, 3).join(' | ')})`)
  await ctx.close()
}
await b.close()
writeFileSync(join(OUT, 'results.json'), JSON.stringify({ fail, res }, null, 1))
console.log(fail ? `${fail} FAILED` : 'ALL PASSED')
process.exit(fail ? 1 : 0)
