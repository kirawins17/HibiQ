// The Tauri round test. One run covers: every style at four window sizes
// with screenshots and an automated layout audit, every shell screen, the mini player, the tray (test
// hook), drag and drop, playback (silent demo, YouTube in the visible IFrame, next and previous, lyric
// sync, keyless search), the shell features (prefs across a restart, migration, hotkeys with test
// modifiers, keep awake, loopback, crash reload, file dialogs through test env vars, the log) and every
// console or page error. Rounds 2 and 3 rerun it unchanged.
//
// Safety: the worktree exe only, through tests/tauri-launch.mjs (throwaway HIBIQ_DATA_DIR,
// HIBIQ_BRIDGE_APP=no-such-player, --mute-audio, HIBIQ_MIGRATE_FROM never the real profile). Window moves
// and sizes go to our own test process by pid. No real keystrokes: keys go to the page over CDP.
//
//   node tests/tauri-rounds.mjs --round 1 --run 1 [--only start,styles,shell,together,mini,features,playback,restart,migration] [--sizes 1280x800,...] [--styles a,b]
//   (--only on a run that already has results.json reruns those sections and merges; 'render' is the
//    styles draw check without screenshots, opt-in only)
//   node tests/tauri-rounds.mjs --round 1 --summarize      (merges run-*/results.json into summary.json and summary.md)
import { demo } from '../_demo.mjs'
import { _electron as electron, chromium } from 'playwright'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { layoutAudit } from './tauri-layout-audit.mjs'
import { winInfo, winSetRect, winMove } from './tauri-win32.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const ROUND = arg('round', '1')
const RUN = arg('run', '1')
const EXE = arg('exe', 'src-tauri/target/release/hibiq.exe')
const ROOT = join('reference', '3.9-rounds', 'round-1', 'styles-a')

export const STYLES = ['reel', 'notify', 'lock', 'drive', 'pass', 'ladder', 'karaoke', 'editorial', 'kinetic', 'neon', 'aurora', 'constellation', 'branches', 'typegarden', 'code', 'paint', 'particles', 'depth', 'vinyl', 'koi', 'caredit', 'ipod', 'classic-reel', 'classic-kinetic', 'classic-depth', 'punch']
export const SIZES = [[1280, 800], [1920, 1080], [900, 600], [600, 900]]
const MENU = [['style', 'Look'], ['light', 'Light'], ['text', 'Words'], ['together', 'Listen'], ['app', 'App']]
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)

if (process.argv.includes('--summarize')) { summarize(); process.exit(0) }

// 'render' is not in the default list: the styles section already runs the same check while it
// takes the screenshots. It exists to add the check to a run that has its screenshots already.
const DEFAULT_SECTIONS = 'start,styles,shell,together,mini,features,playback,restart,migration'
const only = arg('only', DEFAULT_SECTIONS).split(',')
const sizes = arg('sizes', null)?.split(',').map((s) => s.split('x').map(Number)) ?? SIZES
const styles = arg('styles', null)?.split(',') ?? STYLES
const OUT = ROOT
mkdirSync(OUT, { recursive: true })

// --only on a run that already has results: rerun just those sections and keep everything else.
// Items carry the section that made them; older items without one are replaced when this rerun
// produces the same check, the same screen at the same size, or errors on the same screen.
const RESULTS = join(OUT, 'results.json')
const prior = process.argv.includes('--only') && existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : null
const results = { round: ROUND, run: RUN, exe: EXE, started: new Date().toISOString(), checks: [], layout: [], errors: [], timings: {}, notes: [] }
const ctx = { screen: 'launch', section: 'launch' }
const check = (area, name, pass, detail = '') => {
  results.checks.push({ section: ctx.section, area, name, pass: !!pass, detail: String(detail).slice(0, 300) })
  console.log(pass ? 'PASS' : 'FAIL', `[${area}]`, name, detail ? `(${String(detail).slice(0, 120)})` : '')
}
const note = (m) => { results.notes.push(m); console.log('NOTE', m) }
const save = () => {
  let out = results
  if (prior) {
    const names = new Set(results.checks.map((c) => `${c.area}|${c.name}`))
    const shots = new Set(results.layout.map((l) => `${l.screen}|${l.size}`))
    const screens = new Set(results.errors.map((e) => e.screen))
    const keep = (x, clash) => (x.section ? !only.includes(x.section) : !clash)
    out = {
      ...prior,
      checks: [...prior.checks.filter((c) => keep(c, names.has(`${c.area}|${c.name}`))), ...results.checks],
      layout: [...prior.layout.filter((l) => keep(l, shots.has(`${l.screen}|${l.size}`))), ...results.layout],
      errors: [...prior.errors.filter((e) => keep(e, screens.has(e.screen))), ...results.errors],
      timings: { ...prior.timings, ...results.timings },
      notes: [...new Set([...prior.notes, ...results.notes])],
      reruns: [...(prior.reruns ?? []), { only, started: results.started, exe: EXE }],
    }
  }
  writeFileSync(RESULTS, JSON.stringify(out, null, 1))
}
const watch = (p, where) => {
  p.on('console', (m) => { if (m.type() === 'error') results.errors.push({ section: ctx.section, where, screen: ctx.screen, type: 'console', text: m.text().slice(0, 400), url: (m.location()?.url ?? '').slice(0, 200) }) })
  p.on('pageerror', (e) => results.errors.push({ section: ctx.section, where, screen: ctx.screen, type: 'pageerror', text: String(e?.stack ?? e).slice(0, 400) }))
  p.on('crash', () => results.errors.push({ section: ctx.section, where, screen: ctx.screen, type: 'crash', text: 'page crashed' }))
}
const T0 = Date.now()
const extraBrowsers = []

// ---------- launch ----------
const saveDir = mkdtempSync(join(tmpdir(), 'hibiq-rounds-save-'))
const openFile = join(saveDir, 'to-open.json')
writeFileSync(openFile, JSON.stringify({ hibiqTest: 'open-ok' }))
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-rounds-'))
const env = { HIBIQ_TEST_HOOKS: '1', HIBIQ_TEST_HOTKEY_MODS: 'CommandOrControl+Alt+Shift', HIBIQ_TEST_SAVE_DIR: saveDir, HIBIQ_TEST_OPEN_FILE: openFile }
let app = await launch(EXE, { dataDir, env })
let w = await app.page(isMain)
watch(w, 'main')
await w.waitForLoadState('load')
await demo(w).waitFor({ timeout: 30000 }).catch(() => {})
const DPR = await w.evaluate(() => devicePixelRatio)
results.dpr = DPR

async function setSize(width, height) {
  const want = [width, height]
  let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR))
  let got = [0, 0]
  for (let i = 0; i < 3; i++) {
    await sleep(700)
    got = await w.evaluate(() => [innerWidth, innerHeight])
    if (got[0] === want[0] && got[1] === want[1]) break
    info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((want[0] - got[0]) * DPR), info.h + Math.round((want[1] - got[1]) * DPR))
  }
  if (got[0] !== want[0] || got[1] !== want[1]) note(`window size ${width}x${height} asked, page got ${got.join('x')} (window ${info.w}x${info.h})`)
  return got
}
const wake = async (h) => { await w.mouse.move(8, h / 2); await w.mouse.move(14, h / 2 + 6) }
async function shoot(page, screen, sizeTag, opts = {}) {
  ctx.screen = `${screen}@${sizeTag}`
  mkdirSync(join(OUT, sizeTag), { recursive: true })
  const file = join(OUT, sizeTag, `${screen}.png`)
  await page.screenshot({ path: file }).catch((e) => note(`screenshot failed ${screen}@${sizeTag}: ${e.message}`))
  const a = await page.evaluate(layoutAudit, opts).catch((e) => ({ error: String(e).slice(0, 200), issues: [] }))
  results.layout.push({ section: ctx.section, screen, size: sizeTag, file: relative('.', file).replace(/\\/g, '/'), ...a })
}
// the style actually draws: its root covers the window and something inside it is visible. Rect
// audits cannot see this: a root that collapsed to 0 px clips every word and flags nothing.
async function renderCheck(id, tag) {
  const r = await w.evaluate((id) => {
    const root = document.querySelector(`.style-wrap[data-id="${id}"] > *`)
    if (!root) return { root: false }
    const b = root.getBoundingClientRect()
    const cover = (Math.max(0, Math.min(b.right, innerWidth) - Math.max(b.left, 0)) * Math.max(0, Math.min(b.bottom, innerHeight) - Math.max(b.top, 0))) / (innerWidth * innerHeight)
    // a visible descendant: text, canvas, video, image or svg with area on screen inside the root
    let seen = 0
    for (const el of root.querySelectorAll('canvas, video, img, svg, iframe, span, p, div, b, h1, h2, h3')) {
      const s = getComputedStyle(el)
      if (s.visibility === 'hidden' || +s.opacity < 0.05) continue
      const e = el.getBoundingClientRect()
      const x = Math.max(0, Math.min(e.right, b.right, innerWidth) - Math.max(e.left, b.left, 0))
      const y = Math.max(0, Math.min(e.bottom, b.bottom, innerHeight) - Math.max(e.top, b.top, 0))
      if (x * y > 400) seen++
      if (seen > 2) break
    }
    return { root: true, cls: String(root.className).slice(0, 40), rect: [b.left, b.top, b.width, b.height].map(Math.round), cover: +cover.toFixed(2), seen }
  }, id).catch((e) => ({ error: String(e).slice(0, 120) }))
  check('styles', `style ${id} draws its stage at ${tag}`, r.root && r.cover >= 0.5 && r.seen > 0, JSON.stringify(r))
}
const probe = () => w.evaluate(() => window.__hibiqProbe?.())
const press = async (k) => { await w.keyboard.press(k); await sleep(350) }
const lsSettings = async () => Object.values(await w.evaluate(() => ({ ...localStorage }))).find((v) => typeof v === 'string' && v.includes('"style"')) ?? ''
const tray = (id) => w.evaluate((id) => window.__TAURI__.core.invoke('test_tray', { id }), id)

async function section(name, fn) {
  if (!only.includes(name)) return
  ctx.section = name
  const t = Date.now()
  try { await fn() } catch (e) { check(name, `section ${name} ran to the end`, false, e.stack ?? e) }
  results.timings[name] = Date.now() - t
  save()
}

// ---------- 1. start page at every size ----------
await section('start', async () => {
  const text = await w.evaluate(() => document.body.innerText)
  check('shell', 'start page renders', /Live lyrics for whatever this PC is playing/.test(text))
  for (const [sw, sh] of sizes) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh)
    await sleep(600)
    await shoot(w, 'start', tag)
  }
})

// ---------- 2. silent demo, then every style at every size ----------
let demoOn = false
async function startDemo() {
  if (demoOn) return
  await demo(w).click({ timeout: 20000 })
  await sleep(2500)
  const a = await probe()
  await sleep(2000)
  const b = await probe()
  check('playback', 'the silent demo plays (clock advances)', a?.mode === 'demo' && b?.position > a?.position + 1000, `mode ${b?.mode} ${a?.position | 0} -> ${b?.position | 0} ms`)
  demoOn = true
}

await section('styles', async () => {
  await startDemo()
  for (const [sw, sh] of sizes) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh)
    for (const id of styles) {
      await w.evaluate((id) => window.__hibiqSetStyle(id), id)
      await sleep(3200)
      await wake(sh)
      await sleep(350)
      await shoot(w, `style-${id}`, tag)
      await renderCheck(id, tag)
    }
    save()
  }
})

// the same draw check without screenshots (see DEFAULT_SECTIONS)
await section('render', async () => {
  await startDemo()
  for (const [sw, sh] of sizes) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh)
    for (const id of styles) {
      await w.evaluate((id) => window.__hibiqSetStyle(id), id)
      await sleep(2200)
      await renderCheck(id, tag)
    }
  }
})

// ---------- 3. shell screens at every size ----------
await section('shell', async () => {
  await startDemo()
  await w.evaluate(() => window.__hibiqSetStyle('karaoke'))
  for (const [sw, sh] of sizes) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh)
    await sleep(800)
    // menu, every section
    await wake(sh)
    await press('p')
    await sleep(900)
    const menuOpen = await w.locator('#hibiq-menu.open').count()
    check('shell', `menu opens (p) at ${tag}`, menuOpen === 1)
    for (const [id, name] of MENU) {
      const tab = w.getByRole('tab', { name, exact: true })
      if (!(await tab.count())) { check('shell', `menu tab ${name} exists at ${tag}`, false); continue }
      await tab.click({ timeout: 5000 }).catch((e) => check('shell', `menu tab ${name} clickable at ${tag}`, false, e.message))
      await sleep(700)
      await shoot(w, `menu-${id}`, tag)
    }
    // style picker: choosing a thumbnail changes the style
    await w.getByRole('tab', { name: 'Look', exact: true }).click().catch(() => {})
    await sleep(500)
    const before = await w.evaluate(() => document.querySelector('.app')?.dataset.style)
    const pick = w.locator('#hibiq-menu .sp-body button[aria-label^="Neon"]').first()
    if (await pick.count()) {
      await pick.click({ timeout: 5000 }).catch(() => {})
      await sleep(900)
      const after = await w.evaluate(() => document.querySelector('.app')?.dataset.style)
      check('shell', `style picker switches the style at ${tag}`, after === 'neon' && before !== after, `${before} -> ${after}`)
    } else check('shell', `style picker shows a Neon thumbnail at ${tag}`, false)
    await press('Escape')
    await sleep(900)
    if (await w.locator('#hibiq-menu.open').count()) { await press('Escape'); await sleep(700) }
    check('shell', `menu closes with Esc at ${tag}`, (await w.locator('#hibiq-menu.open').count()) === 0)
    await w.evaluate(() => window.__hibiqSetStyle('karaoke'))
    await sleep(1200)

    // search sheet with keyless results
    await wake(sh)
    await press('/')
    const sheet = await w.locator('.sp-sheet input[role=combobox]').waitFor({ timeout: 5000 }).then(() => true, () => false)
    check('shell', `search sheet opens (/) at ${tag}`, sheet)
    if (sheet) {
      const t = Date.now()
      await w.getByRole('combobox', { name: 'Search any song' }).pressSequentially('blinding lights', { delay: 30 })
      const got = await w.getByRole('option').first().waitFor({ timeout: 15000 }).then(() => true, () => false)
      check('playback', `keyless search shows results in the sheet at ${tag}`, got, `${Date.now() - t} ms after typing began`)
      await sleep(600)
      await shoot(w, 'search', tag)
      await press('Escape')
      await sleep(500)
    }

    // queue
    await wake(sh)
    const qb = w.getByRole('button', { name: 'Up next' })
    if (await qb.isVisible().catch(() => false)) await qb.click().catch(() => {})
    else {
      const more = w.getByRole('button', { name: 'More controls' })
      if (await more.isVisible().catch(() => false)) { await more.click().catch(() => {}); await sleep(400) }
      const qb2 = w.getByRole('button', { name: /^(Up next|Queue)$/ }).first()
      if (await qb2.isVisible().catch(() => false)) await qb2.click().catch(() => {})
    }
    await sleep(800)
    const q = await w.locator('.sp-queue').isVisible().catch(() => false)
    check('shell', `queue opens from the player bar at ${tag}`, q)
    await shoot(w, 'queue', tag)
    if (q) await w.getByRole('button', { name: 'Close queue' }).click().catch(() => press('Escape'))
    await sleep(600)

    // command palette, keyboard list, toast, album view
    await wake(sh)
    await press('Control+k')
    await sleep(500)
    check('shell', `command palette opens (Ctrl+K) at ${tag}`, await w.locator('[cmdk-root], .cp, [role="dialog"][aria-label*="ommand"]').first().isVisible().catch(() => false))
    await shoot(w, 'palette', tag)
    await press('Escape')
    await sleep(500)
    await press('Shift+?')
    await sleep(500)
    check('shell', `keyboard list opens (?) at ${tag}`, await w.locator('.dlg').first().isVisible().catch(() => false))
    await shoot(w, 'keys', tag)
    await press('Escape')
    await sleep(500)
    await wake(sh)
    await w.keyboard.press(']')
    await sleep(300)
    const toast = await w.locator('.toast').first().boundingBox().catch(() => null)
    const bar = await w.locator('.transport').first().boundingBox().catch(() => null)
    check('shell', `toast shows and sits above the player bar at ${tag}`, toast && (!bar || toast.y + toast.height <= bar.y + 1), toast && bar ? `toast bottom ${Math.round(toast.y + toast.height)}, bar top ${Math.round(bar.y)}` : `toast ${!!toast} bar ${!!bar}`)
    await shoot(w, 'toast', tag)
    await w.keyboard.press('[')
    await sleep(2500)
    await press('v')
    await sleep(1400)
    await shoot(w, 'album', tag)
    await press('v')
    await sleep(800)
    save()
  }
})

// ---------- 3b. listen together, opened from the dock (UI only: no room is created on the relay) ----------
await section('together', async () => {
  await startDemo()
  await w.evaluate(() => window.__hibiqSetStyle('karaoke'))
  for (const [sw, sh] of sizes) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh)
    await sleep(800)
    await wake(sh)
    await sleep(300)
    await w.locator('nav.dock-nav button[aria-label^="Listen"]').first().click({ timeout: 5000 }).catch((e) => note(`together: dock Listen click at ${tag}: ${e.message.slice(0, 80)}`))
    await sleep(900)
    const tab = await w.getByRole('tab', { name: 'Listen', exact: true }).getAttribute('aria-selected').catch(() => null)
    check('shell', `dock Listen opens the menu on Listen at ${tag}`, (await w.locator('#hibiq-menu.open').count()) === 1 && tab === 'true', `tab selected ${tab}`)
    await w.locator('#hibiq-menu .room-label.room-sep').first().scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {})
    await sleep(600)
    const code = w.locator('#hibiq-menu input[aria-label="Room code"]').first()
    await code.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {})
    await sleep(500)
    check('shell', `listen together shows the join box at ${tag}`, await code.isVisible().catch(() => false))
    await shoot(w, 'listen-together', tag)
    const pickBtn = w.getByRole('button', { name: 'Change hamster' }).first()
    if (await pickBtn.isVisible().catch(() => false)) {
      await pickBtn.click().catch(() => {})
      await sleep(700)
      check('shell', `hamster picker opens at ${tag}`, (await w.locator('#hibiq-menu [role="radio"].av-pick').count()) > 1)
      await shoot(w, 'listen-hamsters', tag)
      await w.getByRole('button', { name: 'Done' }).first().click().catch(() => {})
      await sleep(400)
    } else check('shell', `hamster picker button visible at ${tag}`, false)
    await press('Escape')
    await sleep(800)
    if (await w.locator('#hibiq-menu.open').count()) { await press('Escape'); await sleep(700) }
  }
})

// ---------- 4. mini player ----------
await section('mini', async () => {
  await startDemo()
  await setSize(1280, 800)
  await w.evaluate(() => window.hibiq.setShellPrefs({ mini: { size: 'medium', opacity: 0.9, snap: true } }))
  await w.evaluate(() => window.hibiq.toggleMini(true))
  const mini = await app.page((u) => u.endsWith('#mini'))
  watch(mini, 'mini')
  await mini.waitForLoadState('load')
  await sleep(1800)
  check('mini', 'mini player opens', !!mini)
  // the main window plays the demo, so the capsule should name that song, not "Nothing playing"
  const miniText = await mini.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim()).catch(() => '')
  check('mini', 'mini shows the song the main window is playing', /Glasshouse Hours/.test(miniText), miniText.slice(0, 80))
  const mainState = winInfo(app.child.pid, 'HibiQ')
  check('mini', 'opening the mini player minimizes the main window', mainState.iconic, JSON.stringify(mainState))
  const want = { small: [340, 76], medium: [420, 96], large: [520, 120] }
  for (const size of ['small', 'medium', 'large']) {
    await w.evaluate((size) => window.hibiq.setShellPrefs({ mini: { size } }), size)
    await sleep(900)
    const got = await mini.evaluate(() => [innerWidth, innerHeight])
    check('mini', `mini resizes to ${size}`, got[0] === want[size][0] && got[1] === want[size][1], got.join('x'))
    await shoot(mini, `mini-${size}`, 'mini', { titleH: 0 })
  }
  // opacity reaches the capsule
  await w.evaluate(() => window.hibiq.setShellPrefs({ mini: { opacity: 0.5 } }))
  await sleep(600)
  const alpha = await mini.evaluate(() => getComputedStyle(document.querySelector('.mini') ?? document.body).getPropertyValue('--mini-alpha').trim())
  check('mini', 'mini background opacity setting reaches the capsule', alpha === '0.5', `--mini-alpha=${alpha}`)
  await shoot(mini, 'mini-opacity-50', 'mini', { titleH: 0 })
  // pin: on top by default, unpin clears topmost, the button state follows after reopening
  const top0 = winInfo(app.child.pid, 'HibiQ mini')
  check('mini', 'mini starts pinned on top', top0.topmost, JSON.stringify(top0))
  // the capsule's buttons only take the pointer while the real cursor is over the window (shell hover
  // message), and tests never move the real cursor: click the button element directly
  const unpinned = await mini.evaluate(() => { const b = document.querySelector('button[aria-label="Stop keeping on top"]'); b?.click(); return !!b })
  if (!unpinned) note('mini: no "Stop keeping on top" button found')
  await sleep(600)
  const top1 = winInfo(app.child.pid, 'HibiQ mini')
  check('mini', 'unpinning clears always-on-top', !top1.topmost, JSON.stringify(top1))
  // snap: dropped near a corner it tucks in; dropped mid-screen it stays
  const sz = winInfo(app.child.pid, 'HibiQ mini')
  winMove(app.child.pid, 'HibiQ mini', 30, 30)
  await sleep(1500)
  const snapped = winInfo(app.child.pid, 'HibiQ mini')
  check('mini', 'mini snaps into the corner when dropped near it', Math.abs(snapped.x - Math.round(12 * DPR)) <= 10 && Math.abs(snapped.y - Math.round(12 * DPR)) <= 10, `dropped at 30,30 -> ${snapped.x},${snapped.y} (frame ${sz.w}x${sz.h})`)
  winMove(app.child.pid, 'HibiQ mini', 600, 400)
  await sleep(1500)
  const free = winInfo(app.child.pid, 'HibiQ mini')
  check('mini', 'mini stays where it is dropped mid-screen', Math.abs(free.x - 600) <= 10 && Math.abs(free.y - 400) <= 10, `${free.x},${free.y}`)
  // reopen after unpin: the button must say what the window really does
  await w.evaluate(() => window.hibiq.toggleMini(false))
  await sleep(1000)
  await w.evaluate(() => window.hibiq.toggleMini(true))
  const mini2 = await app.page((u) => u.endsWith('#mini'))
  watch(mini2, 'mini')
  await mini2.waitForLoadState('load')
  await sleep(1500)
  const top2 = winInfo(app.child.pid, 'HibiQ mini')
  const pressed = await mini2.locator('button[aria-pressed][aria-label*="top"]').getAttribute('aria-pressed').catch(() => null)
  check('mini', 'after reopening, the pin button matches the window (unpinned stays unpinned)', (pressed === 'true') === top2.topmost, `button aria-pressed=${pressed}, window topmost=${top2.topmost}`)
  const reopenPos = winInfo(app.child.pid, 'HibiQ mini')
  check('mini', 'mini reopens where it was left', Math.abs(reopenPos.x - 600) <= 10 && Math.abs(reopenPos.y - 400) <= 10, `${reopenPos.x},${reopenPos.y}`)
  await w.evaluate(() => window.hibiq.pinMini(true))
  const gone = mini2.waitForEvent('close', { timeout: 8000 }).then(() => true, () => mini2.isClosed())
  void mini2.evaluate(() => window.hibiq.expand()).catch(() => {})
  check('mini', 'Back to full view closes the mini player', await gone)
  await sleep(1200)
  const back = winInfo(app.child.pid, 'HibiQ')
  check('mini', 'Back to full view restores the main window', back.visible && !back.iconic, JSON.stringify(back))
  await w.evaluate(() => window.hibiq.setShellPrefs({ mini: { size: 'medium', opacity: 0.9 } }))
})

// ---------- 5. shell features ----------
await section('features', async () => {
  await startDemo()
  await setSize(1280, 800)
  ctx.screen = 'features'
  const keys = await w.evaluate(() => Object.keys(window.hibiq))
  check('features', 'window.hibiq has the full Electron API (19 keys)', keys.length === 19, keys.join(','))
  const p0 = await w.evaluate(() => window.hibiq.shellPrefs())
  check('features', 'global hotkeys register (test modifiers only, never pressed)', p0?.hotkeyList?.length === 5 && p0.hotkeyList.every((h) => h.ok), JSON.stringify(p0?.hotkeyList?.map((h) => h.ok)))
  await w.evaluate(() => window.hibiq.setShellPrefs({ hotkeys: false }))
  const p1 = await w.evaluate(() => window.hibiq.shellPrefs())
  await w.evaluate(() => window.hibiq.setShellPrefs({ hotkeys: true }))
  const p2 = await w.evaluate(() => window.hibiq.shellPrefs())
  check('features', 'hotkeys turn off and back on', p1?.hotkeys === false && p2?.hotkeys === true && p2.hotkeyList.every((h) => h.ok))
  const di = await w.evaluate(() => window.hibiq.displayInfo())
  check('features', 'display info for the window', di?.platform === 'win32' && di.bounds?.width > 0, JSON.stringify(di).slice(0, 120))

  // tray menu through the test hook
  const t0 = await tray('')
  check('tray', 'tray publishes the style list (27)', t0?.styles === STYLES.length, `styles ${t0?.styles}`)
  await tray('style:notify')
  await sleep(900)
  check('tray', 'tray Style item switches the page style', /"style":"notify"/.test(await lsSettings()))
  const a1 = await tray('awake'), a2 = await tray('awake')
  check('tray', 'Keep screen awake toggles', a1.awake === true && a2.awake === false)
  const c1 = await tray('tray'), c2 = await tray('tray')
  check('tray', 'Keep running in the tray toggles', c1.closeToTray !== c2.closeToTray)
  const m1 = await tray('mini')
  await sleep(1500)
  const m2 = await tray('mini')
  await sleep(800)
  check('tray', 'tray Mini player toggles', m1.mini === true && m2.mini === false)
  const back = winInfo(app.child.pid, 'HibiQ')
  check('tray', 'closing the mini from the tray brings the main window back', back.visible && !back.iconic, JSON.stringify(back))
  if (back.iconic) await w.evaluate(() => window.hibiq.expand())
  const off = await tray('off:250')
  await sleep(500)
  check('tray', 'tray lyric offset item reaches the page', !!off)
  await tray('off:-250')
  const runKey = () => { try { return execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'HibiQ'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }
  if (process.env.HIBIQ_TEST_REAL_STARTUP !== '1') note('launch at startup not toggled: it writes the real HKCU Run key')
  else if (runKey()) note('launch at startup not toggled: a HibiQ startup entry already exists and is left alone')
  else {
    const on = await tray('login'); const val = runKey(); const offl = await tray('login')
    check('tray', 'Launch at startup adds and removes the --tray entry', on.login && /--tray/.test(val) && !offl.login && !runKey())
  }
  await w.evaluate(() => window.__hibiqSetStyle('karaoke'))

  // file save and open through the test env vars (no dialogs)
  const s1 = await w.evaluate(() => window.hibiq.saveFile({ name: 'round test', text: '{"a":1}', kind: 'json' }))
  const s2 = await w.evaluate(() => window.hibiq.saveFile({ name: 'lyrics', text: '[00:01.00]hi', kind: 'lrc' }))
  const s3 = await w.evaluate(() => window.hibiq.saveFile({ name: 'x', text: 'x', kind: 'exe' }))
  const files = readdirSync(saveDir)
  check('features', 'Save file writes json and lrc, refuses other kinds', s1.ok && s2.ok && !s3.ok && files.some((f) => f.endsWith('.json') && f !== 'to-open.json') && files.some((f) => f.endsWith('.lrc')), `${JSON.stringify([s1, s2, s3])} files ${files.join(',')}`)
  const o1 = await w.evaluate(() => window.hibiq.openFile({ kind: 'json' }))
  check('features', 'Open file reads the chosen json', o1.ok && /open-ok/.test(o1.text ?? ''), JSON.stringify(o1).slice(0, 100))
  // the Presets section's own export and import buttons use the same path
  await press('p'); await sleep(800)
  await w.getByRole('tab', { name: 'Look', exact: true }).click().catch(() => {})
  await sleep(600)
  const exp = w.getByRole('button', { name: 'Export settings' }).first()
  if (await exp.count()) {
    const n0 = readdirSync(saveDir).length
    await exp.click().catch(() => {})
    await sleep(1000)
    check('features', 'Presets Export writes a settings file', readdirSync(saveDir).length > n0, readdirSync(saveDir).join(','))
  } else note('no Export button found in the Presets section')
  await press('Escape'); await sleep(800)

  // loopback system audio for the beat
  const sys = await w.evaluate(async () => {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
    const n0 = window.__hibiqLoopbackChunks | 0
    await new Promise((r) => setTimeout(r, 1500))
    const n = (window.__hibiqLoopbackChunks | 0) - n0
    const live = s.getAudioTracks()[0]?.readyState
    s.getTracks().forEach((x) => x.stop())
    return { n, live }
  }).catch((e) => ({ error: String(e) }))
  check('features', 'system audio loopback streams chunks', sys.live === 'live' && sys.n >= 20, JSON.stringify(sys))

  // drag and drop (page side: a synthetic drop with real File objects)
  const bad = await w.evaluate(async () => {
    const dt = new DataTransfer()
    dt.items.add(new File(['x'], 'picture.png', { type: 'image/png' }))
    window.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, cancelable: true }))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true }))
    await new Promise((r) => setTimeout(r, 400))
    return document.querySelector('.toast')?.textContent ?? ''
  })
  check('features', 'dropping a picture alone says what to drop', /Drop an audio file/.test(bad), bad)
  // an audio file with its .lrc: a 3 s silent WAV made in the page, so nothing is read from disk.
  // A synthetic DOM drop: the shell turns its own drop handler off, so the page gets the real event,
  // but a drop from Explorer needs real input and is not sent here.
  const dropped = await w.evaluate(async () => {
    const rate = 8000, n = rate * 3, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf)
    const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true)
    const dt = new DataTransfer()
    dt.items.add(new File([buf], 'Round Test Song.wav', { type: 'audio/wav' }))
    dt.items.add(new File(['[ti:Round Test Song]\n[00:00.20]round test first line\n[00:01.50]round test second line\n'], 'Round Test Song.lrc', { type: 'text/plain' }))
    window.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, cancelable: true }))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true }))
    await new Promise((r) => setTimeout(r, 2500))
    const p = window.__hibiqProbe?.()
    return { mode: p?.mode, title: p?.title, lyrics: p?.lyrics }
  }).catch((e) => ({ error: String(e).slice(0, 120) }))
  check('features', 'dropping an audio file and its .lrc plays it with those lyrics', dropped.mode === 'local' && /Round Test Song/.test(dropped.title ?? '') && dropped.lyrics === 'ready', JSON.stringify(dropped))
  await shoot(w, 'dropped-audio', '1280x800')

  // log file: exists, has the start line, keeps user folders out
  await w.evaluate(() => window.hibiq.log('round test C:\\Users\\someone\\Music\\song.mp3'))
  await sleep(800)
  const logFile = join(dataDir, 'logs', 'hibiq.log')
  const log = existsSync(logFile) ? readFileSync(logFile, 'utf8') : ''
  check('features', 'the log is written with the start line', /start \d+\.\d+\.\d+ tauri/.test(log), `${log.length} bytes`)
  check('features', 'the log keeps user folder names out', /round test/.test(log) && !/someone/.test(log))

  // crash reload: the renderer dies, the page comes back by itself
  ctx.screen = 'crash-test (expected crash)'
  const origin0 = await w.evaluate(() => performance.timeOrigin)
  const cdp = await w.context().newCDPSession(w)
  await cdp.send('Page.crash').catch(() => {})
  // Playwright keeps a crashed page object dead, so look again over a fresh CDP connection
  let back2 = null
  for (let i = 0; i < 20 && !back2; i++) {
    await sleep(750)
    const b2 = await chromium.connectOverCDP(`http://127.0.0.1:${app.port}`).catch(() => null)
    if (!b2) continue
    for (const c of b2.contexts()) for (const p of c.pages()) {
      if (back2 || !isMain(p.url())) continue
      const o = await p.evaluate(() => document.readyState === 'complete' && performance.timeOrigin).catch(() => null)
      if (o && o !== origin0) back2 = p
    }
    if (back2) extraBrowsers.push(b2)
    else await b2.close().catch(() => {})
  }
  check('features', 'a crashed page reloads by itself', !!back2)
  if (back2) {
    w = back2
    watch(w, 'main')
    demoOn = false
    await sleep(1500)
    const log2 = existsSync(logFile) ? readFileSync(logFile, 'utf8') : ''
    check('features', 'the crash is logged', /page gone/.test(log2))
  }
})

// ---------- 6. playback: lyric sync, YouTube, next and previous ----------
await section('playback', async () => {
  await startDemo()
  await setSize(1280, 800)
  ctx.screen = 'playback'
  // lyric sync on the demo (karaoke marks the active line)
  const lrc = readFileSync('src/core/demo.ts', 'utf8').match(/DEMO_LRC = `([\s\S]*?)`/)[1]
  const lines = [...lrc.matchAll(/\[(\d+):(\d+\.\d+)\](.*)/g)].map((m) => ({ t: (+m[1] * 60 + +m[2]) * 1000, text: m[3].trim() }))
  await w.evaluate(() => window.__hibiqSetStyle('karaoke'))
  await sleep(2500)
  let bad = 0, n = 0
  const misses = []
  for (let i = 0; i < 10; i++) {
    const s = await w.evaluate(() => ({ p: window.__hibiqProbe().position, a: document.querySelector('.karaoke-line.active .kw-plain, .karaoke-line.active')?.textContent?.trim() ?? null }))
    const cur = lines.filter((l) => l.t <= s.p).pop()
    const near = lines.some((l) => Math.abs(l.t - s.p) < 300)
    if (cur && cur.text && !near) { n++; if (s.a == null || !s.a.startsWith(cur.text.slice(0, 12))) { bad++; misses.push(`${s.p | 0}ms want "${cur.text}" got "${s.a}"`) } }
    await sleep(1300)
  }
  check('playback', 'lyrics stay in sync with the demo clock (karaoke active line)', n >= 4 && bad === 0, misses.join(' | ') || `${n} samples`)

  // keyless search answers from the shell
  let t = Date.now()
  const raw = await w.evaluate(() => window.hibiq.ytmSearch('blinding lights the weeknd'))
  results.timings.ytmSearchMs = Date.now() - t
  check('playback', 'keyless YouTube Music search answers', JSON.stringify(raw ?? '').includes('musicResponsiveListItemRenderer'), `${results.timings.ytmSearchMs} ms`)

  // a song plays in the visible IFrame; a second one queued; next and previous
  await w.mouse.move(700, 300)
  await press('/')
  await w.locator('.sp-sheet input[role=combobox]').waitFor({ timeout: 5000 })
  await w.getByRole('combobox', { name: 'Search any song' }).pressSequentially('blinding lights', { delay: 30 })
  await w.getByRole('option').first().waitFor({ timeout: 15000 })
  await sleep(800)
  const addBtns = w.locator('.sp-list button[aria-label$="to queue"]')
  if ((await addBtns.count()) > 2) await addBtns.nth(2).click().catch(() => {})
  await sleep(400)
  await w.getByRole('option').first().click()
  let yt = 0
  for (let i = 0; i < 50 && yt < 3; i++) {
    await sleep(500)
    for (const f of w.frames()) if (f.url().startsWith('https://www.youtube.com/embed/')) yt = await f.evaluate(() => document.querySelector('video')?.currentTime ?? 0).catch(() => 0)
  }
  check('playback', 'a YouTube song plays in the visible IFrame', yt >= 3, `t=${yt.toFixed(1)} s`)
  check('playback', 'the official YouTube player is visible', await w.locator('[aria-label="YouTube player"] iframe').isVisible().catch(() => false))
  await shoot(w, 'youtube-playing', '1280x800')
  const title1 = (await probe())?.title
  const q = await w.evaluate(() => window.__hibiqSearchPlayer?.getState?.().queue?.map((x) => x.title) ?? [])
  await wake(800)
  const nextBtn = w.getByRole('button', { name: /^Next track/ })
  await nextBtn.click({ timeout: 5000 }).catch((e) => note('next click: ' + e.message))
  await sleep(4000)
  const title2 = (await probe())?.title
  check('playback', 'Next plays the queued song', title2 && title2 !== title1, `${title1} -> ${title2} (queue ${q.length})`)
  await wake(800)
  await w.getByRole('button', { name: /^Previous track/ }).click({ timeout: 5000 }).catch((e) => note('prev click: ' + e.message))
  await sleep(4000)
  const title3 = (await probe())?.title
  check('playback', 'Previous goes back to the first song', title3 === title1, `${title2} -> ${title3}`)
  let yt2 = 0
  for (let i = 0; i < 20 && yt2 < 2; i++) {
    await sleep(500)
    for (const f of w.frames()) if (f.url().startsWith('https://www.youtube.com/embed/')) yt2 = await f.evaluate(() => document.querySelector('video')?.currentTime ?? 0).catch(() => 0)
  }
  check('playback', 'the song plays again after Previous', yt2 >= 2, `t=${yt2.toFixed(1)} s`)
  const st = await probe()
  check('playback', 'YouTube lyrics load for the song', st?.lyrics === 'ready', `lyrics ${st?.lyrics}`)
})

// ---------- 7. prefs and storage across a restart ----------
await section('restart', async () => {
  ctx.screen = 'restart'
  await w.evaluate(() => { localStorage.setItem('hibiq-test.persist', 'yes'); return window.hibiq.setShellPrefs({ hotkeys: false, mini: { size: 'large', opacity: 0.6 } }) })
  await w.evaluate(() => window.__hibiqSetStyle('vinyl'))
  await sleep(1200)
  for (const b of extraBrowsers.splice(0)) await b.close().catch(() => {})
  await app.close()
  app = await launch(EXE, { dataDir, env })
  w = await app.page(isMain)
  watch(w, 'main')
  await w.waitForLoadState('load')
  await sleep(2500)
  const p = await w.evaluate(() => window.hibiq.shellPrefs())
  check('features', 'shell prefs persist across a restart', p?.hotkeys === false && p?.mini?.size === 'large' && Math.abs(p.mini.opacity - 0.6) < 1e-9, JSON.stringify(p?.mini))
  check('features', 'page storage persists across a restart', (await w.evaluate(() => localStorage.getItem('hibiq-test.persist'))) === 'yes')
  check('features', 'the chosen style persists across a restart', /"style":"vinyl"/.test(await lsSettings()))
  const log = readFileSync(join(dataDir, 'logs', 'hibiq.log'), 'utf8')
  check('features', 'the log keeps lines from both starts', (log.match(/start \d+\.\d+\.\d+ tauri/g) ?? []).length >= 2)
})

for (const b of extraBrowsers.splice(0)) await b.close().catch(() => {})
await app.close().catch(() => {})

// ---------- 8. migration from a fresh Electron profile ----------
await section('migration', async () => {
  ctx.screen = 'migration'
  const eProfile = mkdtempSync(join(tmpdir(), 'hibiq-rounds-eprofile-'))
  const e = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + eProfile], env: { ...process.env, HIBIQ_BRIDGE_APP: 'no-such-player' } })
  const ew = await e.firstWindow()
  await ew.waitForLoadState('load')
  await sleep(2500)
  await ew.evaluate(() => { window.__hibiqSetStyle('lock'); localStorage.setItem('hibiq.yt-corner', 'tl'); localStorage.setItem('hibiq-test.unicode', 'Hïbí ✓ 日本 🎵') })
  await ew.evaluate(() => window.hibiq.setShellPrefs({ mini: { size: 'small', opacity: 0.7 } }))
  await sleep(1500)
  await e.close()
  const d2 = mkdtempSync(join(tmpdir(), 'hibiq-rounds-mig-'))
  const a2 = await launch(EXE, { dataDir: d2, migrateFrom: eProfile })
  const w2 = await a2.page(isMain)
  watch(w2, 'main-migration')
  await w2.waitForLoadState('load')
  await sleep(2500)
  const ls = await w2.evaluate(() => ({ ...localStorage }))
  const st = Object.values(ls).find((v) => typeof v === 'string' && v.includes('"style"')) ?? ''
  check('features', 'migration restores localStorage (Latin-1 and UTF-16 values)', ls['hibiq.yt-corner'] === 'tl' && ls['hibiq-test.unicode'] === 'Hïbí ✓ 日本 🎵')
  check('features', 'migration restores the chosen style', /"style":"lock"/.test(st))
  const p = await w2.evaluate(() => window.hibiq.shellPrefs())
  check('features', 'migration restores shell prefs', p?.mini?.size === 'small' && Math.abs(p.mini.opacity - 0.7) < 1e-9)
  await sleep(500)
  check('features', 'migration is marked done', existsSync(join(d2, 'migrated-from-electron.json')))
  await a2.close()
  rmSync(eProfile, { recursive: true, force: true })
})

note('single instance not tested: the plugin is off whenever HIBIQ_DATA_DIR is set, and running without it would use the real profile')
results.finished = new Date().toISOString()
results.totalMs = Date.now() - T0
save()
const failed = results.checks.filter((c) => !c.pass)
console.log(`\n${results.checks.length - failed.length}/${results.checks.length} checks passed, ${results.layout.reduce((n, l) => n + (l.issues?.length ?? 0), 0)} layout flags, ${results.errors.length} console/page errors -> ${join(OUT, 'results.json')}`)
process.exit(0)

// ---------- merge runs ----------
function summarize() {
  const runs = readdirSync(ROOT).filter((d) => /^run-\d+$/.test(d) && existsSync(join(ROOT, d, 'results.json'))).map((d) => JSON.parse(readFileSync(join(ROOT, d, 'results.json'), 'utf8')))
  const N = runs.length
  const checks = new Map()
  for (const r of runs) for (const c of r.checks) {
    const k = `${c.area}|${c.name}`
    const e = checks.get(k) ?? { area: c.area, name: c.name, pass: 0, fail: 0, details: [] }
    c.pass ? e.pass++ : e.fail++
    if (!c.pass) e.details.push(`run ${r.run}: ${c.detail}`)
    checks.set(k, e)
  }
  const flags = new Map()
  for (const r of runs) for (const l of r.layout) for (const i of l.issues ?? []) {
    const k = [l.screen, l.size, i.kind, i.a, i.b ?? ''].join('|')
    const e = flags.get(k) ?? { screen: l.screen, size: l.size, kind: i.kind, cat: i.cat, a: i.a, b: i.b, runs: new Set(), example: { ...i, file: l.file } }
    e.runs.add(r.run)
    flags.set(k, e)
  }
  const errs = new Map()
  for (const r of runs) for (const e of r.errors) {
    const k = e.text.replace(/\d+/g, '#').slice(0, 160)
    const x = errs.get(k) ?? { text: e.text, type: e.type, screens: new Set(), runs: new Set(), count: 0 }
    x.screens.add(e.screen); x.runs.add(r.run); x.count++; if (e.url) x.url = e.url
    errs.set(k, x)
  }
  const flagList = [...flags.values()].map((f) => ({ ...f, runs: [...f.runs] }))
  const out = {
    runs: N,
    checks: [...checks.values()],
    flags: flagList,
    errors: [...errs.values()].map((e) => ({ ...e, screens: [...e.screens], runs: [...e.runs] })),
    timings: runs.map((r) => ({ run: r.run, totalMs: r.totalMs, ...r.timings })),
    notes: [...new Set(runs.flatMap((r) => r.notes))],
  }
  writeFileSync(join(ROOT, 'summary.json'), JSON.stringify(out, null, 1))
  const order = ['under-window-buttons', 'control-overlaps-control', 'text-overlaps-control', 'under-bottom-bar', 'under-top-nav', 'cut-by-window-edge', 'text-cut-no-ellipsis', 'text-cut-vertically', 'text-overflows-box', 'control-in-title-area', 'text-overlaps-text']
  let md = `# Round ${ROUND} summary (${N} runs, tests/tauri-rounds.mjs)\n\n## Checks\n\n| area | check | pass | fail |\n|---|---|---|---|\n`
  for (const c of out.checks) md += `| ${c.area} | ${c.name} | ${c.pass} | ${c.fail} |\n`
  md += `\n## Failing check details\n\n`
  for (const c of out.checks.filter((c) => c.fail)) md += `- **${c.name}**: ${c.details.join(' ; ')}\n`
  md += `\n## Layout flags by kind (seen in how many runs)\n\n`
  for (const kind of order) {
    const fl = flagList.filter((f) => f.kind === kind).sort((a, b) => b.runs.length - a.runs.length || a.screen.localeCompare(b.screen))
    if (!fl.length) continue
    md += `### ${kind} (${fl.length})\n\n| screen | size | runs | where | element | other | example |\n|---|---|---|---|---|---|---|\n`
    for (const f of fl.slice(0, 400)) md += `| ${f.screen} | ${f.size} | ${f.runs.length}/${N} | ${f.cat} | \`${f.a}\` "${(f.example.at ?? '').slice(0, 30)}" ${f.example.ar} | ${f.b ? '`' + f.b + '` ' + f.example.br : f.example.bar ?? (f.example.px != null ? f.example.px + ' px' : '')} | ${f.example.file} |\n`
    md += '\n'
  }
  md += `## Console and page errors\n\n`
  for (const e of out.errors) md += `- (${e.type}${e.url ? ' ' + e.url.slice(0, 90) : ''}, runs ${e.runs.join(',')}, ${e.count}x, screens ${e.screens.slice(0, 5).join(', ')}) ${e.text.replace(/\n/g, ' ').slice(0, 300)}\n`
  md += `\n## Notes\n\n${out.notes.map((n) => '- ' + n).join('\n')}\n\n## Timings (ms)\n\n${out.timings.map((t) => '- ' + JSON.stringify(t)).join('\n')}\n`
  writeFileSync(join(ROOT, 'summary.md'), md)
  console.log('summary ->', join(ROOT, 'summary.md'))
}
