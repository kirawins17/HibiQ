// Round 2 overlays: the YouTube video tile (z 95, always visible and on top) must never sit over a
// control of the menu, the Ctrl+K palette, the Cast dialog or the mashup question. For each tile
// corner (hibiq.yt-corner: tl tr bl br) at 900x600, 600x900 and 600x420, open each overlay and
// check document.elementFromPoint at the centre of every focusable control on screen: it must return
// the control (or something inside it), never the tile. Also checks the published rect
// (--yt-x/y/w/h, data-yt-corner) against the tile's real box, and that the tile stays visible.
// Run after the release build (never while perf is measuring):
//   node tests/rounds/overlays-tile.mjs [path\to\hibiq.exe]
// Hits on something else (not the tile) are listed as notes only; a control that is scrolled out of
// its list or covered by a sticky header is not what this test is about.
import { launch, sleep } from '../tauri-launch.mjs'
const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'
const SONG = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: '', durationMs: 230000 }
const PARTNER = { videoId: 'OiC1rgCPmUQ', title: 'Dance The Night', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Dance The Night', channel: 'Dua Lipa', thumb: '', durationMs: 177000 }
const MASH = { videoId: 'JGwWNGJdvx8', title: 'Levitating (mashup)', artist: 'Mashup Channel', rawTitle: 'Levitating x Dance The Night mashup', channel: 'Mashup Channel', thumb: '', durationMs: 200000 }
const CORNERS = ['tl', 'tr', 'bl', 'br']
const SIZES = [[900, 600], [600, 900], [600, 420]]
let bad = 0, checked = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }

const app = await launch(exe, { env: { HIBIQ_TEST_HOOKS: '1' } })
process.on('uncaughtException', async (e) => { console.log('ERR', String(e.message).slice(0, 300)); await app.close().catch(() => {}); process.exit(1) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
const errs = []
w.on('pageerror', (e) => errs.push(e.message.slice(0, 150)))

/** in the page: every focusable control of `root` that is really on screen, and what is on top at its centre */
const probe = (rootSel) => w.evaluate((sel) => {
  const root = document.querySelector(sel)
  if (!root) return { missing: true }
  const FOCUS = 'button, a[href], input, select, textarea, [role=switch], [role=radio], [role=tab], [role=slider], [role=combobox], [cmdk-item], [tabindex]:not([tabindex="-1"])'
  const clipped = (el, x, y) => {
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const o = getComputedStyle(p)
      if (o.overflowX === 'visible' && o.overflowY === 'visible') continue
      const r = p.getBoundingClientRect()
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return true
    }
    return false
  }
  const tile = document.querySelector('.yt-win')
  const out = { n: 0, tile: [], other: [] }
  for (const el of root.querySelectorAll(FOCUS)) {
    if (el.disabled || el.closest('[hidden], [inert]') || getComputedStyle(el).visibility === 'hidden') continue
    const r = el.getBoundingClientRect()
    if (r.width < 4 || r.height < 4) continue
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2]
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight || clipped(el, x, y)) continue
    out.n++
    const hit = document.elementFromPoint(x, y)
    const name = `${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''}@${Math.round(x)},${Math.round(y)}`
    if (hit && tile && tile.contains(hit)) out.tile.push(name)
    else if (!hit || !(el.contains(hit) || hit.contains(el))) out.other.push(name + ' under ' + (hit?.className?.toString().slice(0, 24) || hit?.tagName))
  }
  return out
}, rootSel)

const rectCheck = () => w.evaluate(() => {
  const t = document.querySelector('.yt-win').getBoundingClientRect()
  const cs = getComputedStyle(document.documentElement)
  const n = (k) => parseFloat(cs.getPropertyValue(k))
  const vis = getComputedStyle(document.querySelector('.yt-win'))
  return { real: [t.x, t.y, t.width, t.height].map(Math.round), pub: ['--yt-x', '--yt-y', '--yt-w', '--yt-h'].map(n), corner: document.documentElement.dataset.ytCorner, axis: document.documentElement.dataset.ytAxis, visible: vis.visibility === 'visible' && +vis.opacity > 0, z: vis.zIndex, pad: ['--yt-pad-l', '--yt-pad-r', '--yt-pad-t', '--yt-pad-b'].map(n) }
})

async function check(tag, rootSel) {
  const p = await probe(rootSel)
  if (p.missing) return ok(false, `${tag}: overlay did not open`)
  checked += p.n
  ok(p.n > 0, `${tag}: ${p.n} controls on screen`)
  ok(p.tile.length === 0, `${tag}: no control under the tile${p.tile.length ? ' -> ' + p.tile.join(' | ') : ''}`)
  if (p.other.length) console.log('  note', tag, p.other.slice(0, 6).join(' | '))
}

for (const corner of CORNERS) {
  await w.evaluate((c) => {
    localStorage.setItem('hibiq.yt-corner', c)
    localStorage.removeItem('hibiq.yt-tile') // the corner pref only counts until the owner has moved the window
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { djMix: true, autoTransitions: true, startupIntro: false }, version: 5 }))
  }, corner)
  await w.setViewportSize({ width: 1280, height: 800 })
  await w.reload(); await w.waitForLoadState('load'); await sleep(2500)
  await w.evaluate(([m, p]) => {
    window.__hibiqTransitions = { findMashup: async () => ({ mashup: m, partner: p }), findTransition: async () => null }
    window.__hibiqEndlessSources = { related: async () => Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, title: `Stand-in ${i}`, artist: `Artist ${i}`, durationMs: 200000, rank: 900000 - i })) }
    window.__hibiqEndlessResolve = async () => ({ videoId: '60ItHLz5WEA', title: 'Faded', artist: 'Alan Walker', rawTitle: 'Alan Walker - Faded', channel: 'Alan Walker', thumb: '', durationMs: 212000 })
  }, [MASH, PARTNER])
  await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
  const end = Date.now() + 20000
  while (Date.now() < end && !(await w.evaluate(() => document.body.dataset.ytOn === '1'))) await sleep(200)
  await sleep(2500)

  for (const [W, H] of SIZES) {
    const tag = `${corner} ${W}x${H}`
    await w.setViewportSize({ width: W, height: H }); await sleep(1800)
    // the question expires while the script walks the sizes, so ask it again at each one
    await w.evaluate(() => window.__hibiqSearch.extend())
    await w.waitForSelector('.mash-ask', { timeout: 20000 }).catch(() => {})
    await w.mouse.move(W / 2, H / 2); await sleep(400)
    const rc = await rectCheck()
    // at 600x420 the tile moves itself to the top: a saved bl shows tl, br shows tr
    const want = H <= 420 ? { bl: 'tl', br: 'tr' }[corner] ?? corner : corner
    ok(rc.visible && rc.z === '95', `${tag}: tile visible, z 95`)
    ok(rc.corner === want, `${tag}: data-yt-corner ${rc.corner} (want ${want})`)
    ok(rc.real.every((v, i) => Math.abs(v - rc.pub[i]) <= 2), `${tag}: published rect ${rc.pub} matches the tile ${rc.real}`)

    // the mashup question
    await check(`${tag} mashup`, '.mash-ask')

    // the menu, every section
    await w.keyboard.press('p'); await sleep(1100)
    const tabs = await w.locator('#hibiq-menu [role=tab]').count()
    for (let i = 0; i < tabs; i++) {
      await w.locator('#hibiq-menu [role=tab]').nth(i).evaluate((e) => e.click()); await sleep(450)
      await check(`${tag} menu tab ${i}`, '#hibiq-menu')
    }
    await w.keyboard.press('Escape'); await sleep(900)

    // the palette
    await w.keyboard.press('Control+k'); await sleep(700)
    await check(`${tag} palette`, '.cp')
    await w.keyboard.press('Escape'); await sleep(500)

    // the Cast dialog (no speaker is needed: the dialog and its buttons open either way)
    await w.mouse.move(W / 2, H - 100)
    await w.evaluate(() => document.querySelector('button[aria-label="More controls"]')?.click()); await sleep(700)
    await w.evaluate(() => [...document.querySelectorAll('.fan-item')].find((e) => /Cast/i.test(e.textContent ?? ''))?.click()); await sleep(900)
    await check(`${tag} cast`, '.dlg.cast')
    const dlg = await w.evaluate(() => document.querySelector('.dlg.cast')?.getBoundingClientRect().top ?? null)
    if (dlg !== null) ok(dlg >= 40, `${tag} cast: top edge ${Math.round(dlg)} is below the window buttons (36 px)`)
    await w.keyboard.press('Escape'); await sleep(500)
    await w.evaluate(() => document.querySelector('.dlg-close')?.click()); await sleep(300)
  }
}
console.log(`checked ${checked} controls; page errors`, JSON.stringify([...new Set(errs)]))
console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
await app.close()
process.exit(bad ? 1 : 0)
