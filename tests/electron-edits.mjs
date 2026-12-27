// Car edit inside the desktop app (hibiq:// origin): the YouTube creator edits must play there, fill
// the window with no bars, stream at 1080p+, carry their tag, and move on to the next edit.
// Touches nothing but the style, and puts the saved style back afterwards.
//   npm run build && node tests/electron-edits.mjs
import { demo } from './_demo.mjs'
import { _electron as electron } from '@playwright/test'
const app = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + (process.env.HIBIQ_TEST_PROFILE ?? `${process.env.TEMP}/hibiq-test-profile`)], env: { ...process.env, HIBIQ_DEV_URL: '', HIBIQ_BRIDGE_APP: process.env.LIVE ? '' : 'no-such-player' } })
const win = await app.firstWindow()
const errors = []
win.on('pageerror', (e) => errors.push(String(e)))
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
await win.waitForLoadState('domcontentloaded')
await win.waitForTimeout(2500)
const saved = await win.evaluate(() => localStorage.getItem('hibiq.settings'))
await win.evaluate(() => {
  const k = 'hibiq.settings'
  const s = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":5}')
  s.state.style = 'caredit'
  localStorage.removeItem('hibiq.edits.deck')
  localStorage.setItem(k, JSON.stringify(s))
})
await win.reload()
await win.waitForTimeout(2500)
console.log('origin', await win.evaluate(() => location.origin), 'source', await win.evaluate(() => window.__hibiqProbe?.().mode))
if ((await win.evaluate(() => window.__hibiqProbe?.().mode)) === 'none') await demo(win).click()
// what YouTube is drawing over the picture in the player for this video: captions, title, badge, logo
const overlays = async (id) => {
  const f = win.frames().find((f) => f.url().includes(id))
  if (!f) return null
  return f.evaluate(() => {
    const seen = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false } return true }
    const pl = document.querySelector('.html5-video-player')
    if (!pl) return null
    const out = []
    for (const [k, q] of [['captions', '.ytp-caption-segment'], ['title', '.ytmVideoInfoVideoTitle, .ytp-title-text'], ['buttons', '.player-controls-middle button, .player-controls-middle-core-buttons *, .ytp-bezel, .ytp-large-play-button'], ['logo', '.ytp-watermark, [class*=ogoOverlay], [class*=atermark]'], ['end screen', '.ytp-ce-element, .videowall-endscreen'], ['error', '.ytp-error']]) if ([...document.querySelectorAll(q)].some(seen)) out.push(k)
    return out
  }).catch(() => null)
}
const TOTAL = 9
// every edit that reaches the screen: short ones can hand over by themselves between checks
await win.evaluate(() => { window.__shown = []; setInterval(() => { const s = window.__hibiqEdits?.now(); const x = s?.slots[s.cur]; if (x?.on && window.__shown.at(-1) !== x.id) window.__shown.push(x.id) }, 100) })
const seen = []
let last = null, early = 0
for (let n = 0; n < TOTAL; n++) {
  // control: while the new player is still hidden YouTube does draw its chrome, so the detector must see it
  await win.waitForFunction((last) => { const s = window.__hibiqEdits?.now(); return s?.started && s.id && s.id !== last }, last, { timeout: 45000 }).catch(() => {})
  const id0 = await win.evaluate(() => window.__hibiqEdits.now().id)
  if ((await overlays(id0))?.length) early++
  try {
    await win.waitForFunction((id) => { const s = window.__hibiqEdits?.now(); return s && s.id === id && s.slots[s.cur].on }, id0, { timeout: 45000 })
  } catch {
    console.log('STUCK', JSON.stringify(await win.evaluate(() => window.__hibiqEdits?.now())))
    ok(false, `edit #${n + 1} never started playing in the desktop app`)
    break
  }
  const over = new Set(), q = []
  let readable = true, s = null
  for (let i = 0; i < 8; i++) {
    if (i && (await win.evaluate(() => { const s = window.__hibiqEdits.now(); return s.id + s.switching })) !== id0 + 'false' && i > 1) break // handing over by itself
    const o = await overlays(id0)
    if (!o) readable = false
    else o.forEach((x) => over.add(x))
    const x = await win.evaluate(() => window.__hibiqEdits.now())
    if (x.id === id0) { if (x.levels.length) s = x; q.push(x.quality) }
    await win.waitForTimeout(1000)
  }
  const vp = await win.evaluate(() => ({ w: innerWidth, h: innerHeight }))
  const tag = (await win.locator('.ce-tag').textContent().catch(() => '')) ?? ''
  const hd = s?.levels.some((x) => ['hd1080', 'hd1440', 'hd2160', 'highres'].includes(x))
  ok(s && s.box.w >= vp.w - 1 && s.box.h >= vp.h - 1 && hd && tag.includes('@'), `#${n + 1} ${id0} plays, fills ${Math.round(s?.box.w)}x${Math.round(s?.box.h)} of ${vp.w}x${vp.h}, 1080p+ offered; quality: ${[...new Set(q)].join(' > ')}`)
  ok(readable && over.size === 0, `#${n + 1} ${id0} no captions or YouTube overlays (${q.length} s) ${readable ? [...over].join(', ') : '(player not readable)'}`)
  await win.screenshot({ path: `reference/electron-edits-${n + 1}.png` })
  seen.push(id0)
  last = id0
  await win.evaluate((id) => { const s = window.__hibiqEdits.now(); if (s.id === id) window.__hibiqEdits.skip() }, id0)
}
ok(early > 0, `overlay detector works: saw YouTube chrome on ${early} hidden players`)
const shown = await win.evaluate(() => window.__shown)
console.log('shown', shown.join(', '))
ok(new Set(shown.slice(0, TOTAL)).size === TOTAL, `the first ${TOTAL} edits to reach the screen are all different`)
// a playback error on screen must bring in the next edit with no YouTube chrome, and not ban the video
const skipped = await win.evaluate(() => window.__hibiqCarEdit?.skipped() ?? [])
ok(skipped.every((x) => /error 5/.test(x.why)), `no edit refused to play in the app (passing hiccups: ${JSON.stringify(skipped)})`)
await win.waitForFunction(() => { const s = window.__hibiqEdits.now(); return !s.switching && s.slots[s.cur].on }, null, { timeout: 30000 })
const e0 = await win.evaluate(() => { const id = window.__hibiqEdits.now().id; window.__hibiqEdits.fail(5); return { id, on: window.__hibiqEdits.now().slots.some((x) => x.on) } })
await win.waitForFunction((id) => { const s = window.__hibiqEdits.now(); return s.id !== id && s.slots[s.cur].on && !s.switching }, e0.id, { timeout: 30000 }).catch(() => {})
const e1 = await win.evaluate(() => window.__hibiqEdits.now()), eo = await overlays(e1.id)
ok(!e0.on && e1.id !== e0.id && e1.slots[e1.cur].on && eo?.length === 0, `an error on screen hides at once and the next edit comes in clean (${e0.id} to ${e1.id}, overlays ${eo})`)
ok((await win.getByRole('button', { name: 'Still', exact: true }).count()) === 1, 'Still mode offered')
await win.evaluate((v) => (v ? localStorage.setItem('hibiq.settings', v) : localStorage.removeItem('hibiq.settings')), saved)
ok(errors.length === 0, 'no page errors ' + errors.slice(0, 2).join(' | '))
await app.close()
process.exit(fails ? 1 : 0)
