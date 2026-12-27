// Random use of HibiQ and Vespera on the real graphics card. The seed decides everything, so a failing run can be repeated.
// node tests/random-use.mjs <seed> [url]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const seed = Number(process.argv[2] ?? 1), BASE = process.argv[3] ?? 'http://127.0.0.1:5341'
let z = seed * 2654435761 >>> 0
const rnd = () => { z = z + 0x6d2b79f5 | 0; let t = Math.imul(z ^ z >>> 15, 1 | z); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const pick = (a) => a[Math.floor(rnd() * a.length)]
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const fresh = async (w, h) => {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(), errs = []
  await p.route(/__nowplaying/, (r) => r.abort())
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)))
  p.on('console', (m) => /Shader Error|GL_INVALID|ERROR: 0:|Maximum update|unique "key"|context lost/i.test(m.text()) && errs.push(m.text().slice(0, 200)))
  return { p, errs }
}

// ---- the app: styles, menu pages, the game, the search sheet, the album, window sizes, in any order
{
  const { p, errs } = await fresh(1440, 900), log = []
  await p.addInitScript(() => { if (parent === window && !localStorage.getItem('hibiq.settings')) localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, lowPower: 'off', reducedMotion: 'off' }, version: 6 })) })
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 }); await demo(p).click(); await p.waitForTimeout(2500)
  const styles = ['reel', 'notify', 'lock', 'pass', 'ladder', 'karaoke', 'editorial', 'kinetic', 'neon', 'aurora', 'constellation', 'branches', 'typegarden', 'code', 'ascii', 'paint', 'particles', 'depth', 'vinyl', 'koi', 'stretch', 'scrawl', 'ipod', 'punch']
  const acts = {
    style: async () => { const s = pick(styles); log.push(s); await p.evaluate((s) => window.__hibiqSetStyle(s), s); await p.waitForTimeout(1500) },
    game: async () => { await p.keyboard.press('g'); await p.waitForTimeout(400 + rnd() * 2500); for (let i = 0; i < 4; i++) { await p.mouse.move(300 + rnd() * 700, 200 + rnd() * 400, { steps: 4 }); await p.mouse.click(300 + rnd() * 700, 200 + rnd() * 400, { button: pick(['left', 'right']) }) } await p.keyboard.press('Space'); await p.keyboard.press(pick(['Escape', 'g', 'p'])) },
    menu: async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(900); if (!await p.locator('#hibiq-menu.open').count()) return; await p.click('.ks-strip', { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(rnd() * 1800); await p.click(`.ks-link[aria-controls="ks-${pick(['style', 'light', 'text', 'together', 'app'])}"]`, { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(rnd() * 1200) },
    search: async () => { await p.keyboard.press('Control+k'); await p.waitForTimeout(300); await p.keyboard.type(pick(['edge', 'koi', 'party', 'zz'])); await p.waitForTimeout(300) },
    album: async () => { await p.keyboard.press('v'); await p.waitForTimeout(900) },
    size: async () => { await p.setViewportSize(pick([{ width: 1440, height: 900 }, { width: 900, height: 600 }, { width: 1920, height: 1080 }, { width: 700, height: 800 }])); await p.waitForTimeout(400) },
    pause: async () => { await p.keyboard.press('Space'); await p.waitForTimeout(300) },
  }
  const calm = async () => { for (let i = 0; i < 4; i++) { if (!await p.evaluate(() => !!document.querySelector('#hibiq-menu.open, .game-layer:not([inert]), [role=dialog][data-state=open]'))) return; await p.keyboard.press('Escape'); await p.waitForTimeout(900) } }
  for (let i = 0; i < 26; i++) { const a = pick(Object.keys(acts)); log.push(a); await acts[a](); if (rnd() < .6) await calm() }
  await calm(); await p.setViewportSize({ width: 1440, height: 900 }); await p.evaluate(() => window.__hibiqSetStyle('reel')); await p.waitForTimeout(3000)
  ok(!errs.length, `app, 26 random steps: no errors ${[...new Set(errs)].slice(0, 3).join(' | ')}${errs.length ? ' after ' + log.join(' ') : ''}`)
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 2000 ? requestAnimationFrame(f) : r(n / 2) }; f() }))
  ok(fps > 50, `and it still runs at ${fps.toFixed(0)} frames a second`)

  if (await p.locator('.av-artist').count()) { await p.keyboard.press('v'); await p.waitForTimeout(1200) }
  // through the Click Wheel into the valley and out again, twice
  await p.evaluate(() => localStorage.setItem('vespera.gfx', 'low')); await p.evaluate(() => window.__hibiqSetStyle('ipod')); await p.waitForSelector('.ipod-lcd', { timeout: 20000 }); await p.waitForTimeout(1200)
  for (const n of [1, 2]) {
    await p.locator('.ipod-menu').click(); let into = true
    await p.waitForFunction(() => { const w = document.querySelector('.world iframe')?.contentWindow; return w?.vespera?.on && w.document.querySelector('#start')?.classList.contains('off') }, null, { timeout: 90000 }).catch(() => { into = false }); await p.waitForTimeout(1500)
    for (let i = 0; i < 6; i++) { const k = pick(['w', 'a', 's', 'd', 'w']); await p.keyboard.down(k); await p.mouse.move(400 + rnd() * 600, 300 + rnd() * 300, { steps: 3 }); await p.waitForTimeout(400 + rnd() * 700); await p.keyboard.up(k); if (rnd() < .4) await p.keyboard.press('Space') }
    const keys = await p.evaluate(() => { const w = document.querySelector('.world iframe').contentWindow; window.__k = []; for (const [n, x] of [['valley', w], ['app', window]]) x.addEventListener('keydown', (e) => window.__k.push(`${n} ${e.code}`), true); return w.document.hasFocus() })
    const l = await p.evaluate(() => document.querySelector('.world iframe')?.contentWindow.vespera?.look())
    await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.keyboard.press('Escape')
    const left = await p.waitForFunction(() => !document.querySelector('.world'), null, { timeout: 15000 }).then(() => true, () => false)
    ok(into && l && Number.isFinite(l.x) && left, `into Vespera and out again, time ${n}${into && left ? '' : ` (in ${into}, out ${left}, focus ${keys}, heard ${await p.evaluate(() => window.__k.join())})`}`); await p.waitForTimeout(800)
  }
  ok(!errs.length, `still no errors ${[...new Set(errs)].slice(0, 3).join(' | ')}`)
  await p.context().close()
}

// ---- the valley on its own: set down anywhere, walk, jump, sit, at every setting
{
  const { p, errs } = await fresh(1280, 720)
  await p.addInitScript(() => { if (!localStorage.getItem('vespera.gfx')) localStorage.setItem('vespera.gfx', 'low') })
  await p.goto(`${BASE}/vespera/index.html?dbg&night=${rnd().toFixed(2)}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await p.waitForFunction(() => document.querySelector('#start').classList.contains('off') && window.__dbg, null, { timeout: 150000 }); await p.waitForTimeout(1500)
  const seats = await p.evaluate(() => window.__seats.length), odd = []
  for (const tier of ['low', 'medium', 'high']) {
    if (tier !== 'low') { await p.evaluate(() => document.querySelector('#gfx').click()); await p.waitForFunction((t) => window.__dbg().tier === t, tier, { timeout: 120000 }) }
    for (let i = 0; i < 12; i++) {
      if (rnd() < .35) await p.evaluate((i) => { const s = window.__seats[i]; window.__go(s.x + .1, s.z + .1); window.__sitAt(i) }, Math.floor(rnd() * seats))
      else await p.evaluate(([x, z]) => window.__go(x, z), [(rnd() - .5) * 160, (rnd() - .5) * 160])
      for (let k = 0; k < 2; k++) { const key = pick(['w', 'a', 's', 'd']); await p.keyboard.down(key); if (rnd() < .3) await p.keyboard.press('Space'); await p.waitForTimeout(250 + rnd() * 500); await p.keyboard.up(key) }
      await p.waitForTimeout(500)
      const at = await p.evaluate(() => { const { x, y, z } = window.__me.g.position; return { x, y, z, g: window.__ground(x, z) } })
      if (!at || ![at.x, at.y, at.z].every(Number.isFinite) || at.y < at.g - .6) odd.push(JSON.stringify(at))
    }
  }
  ok(!odd.length, `valley: 36 random places at three settings, never under the ground ${odd.slice(0, 3).join(' ')}`)
  ok(!errs.length, `valley: no errors ${[...new Set(errs)].slice(0, 3).join(' | ')}`)
}
await b.close(); console.log(bad ? `${bad} FAILED (seed ${seed})` : `ALL PASS (seed ${seed})`); process.exit(bad ? 1 : 0)
