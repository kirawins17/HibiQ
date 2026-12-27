// HibiQ 3.4 desktop features in Electron: system-wide shortcuts (registered, toggled, shown as
// unavailable when another app holds them, really fired from the keyboard), the mini window
// (sizes, opacity, corner snap, hover controls), settings export/import, lyric source order and
// Save lyrics as .lrc. Fresh temp profiles only; no media player is touched.
//   HIBIQ_DEV_URL=http://127.0.0.1:5192 node tests/electron-features.mjs   (or no HIBIQ_DEV_URL for dist/)
// Screenshots: reference/features34/
import { demo } from './_demo.mjs'
import { _electron as electron } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const OUT = 'reference/features34'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m, x = '') => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m, x) }
const files = mkdtempSync(join(tmpdir(), 'glow-files-'))
const openFile = join(files, 'import.json')
const launch = (name) => electron.launch({
  args: ['.', '--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), `hibiq-${name}-`))],
  env: { ...process.env, HIBIQ_DEV_URL: process.env.HIBIQ_DEV_URL ?? '', HIBIQ_BRIDGE_APP: 'no-such-player', HIBIQ_TEST_SAVE_DIR: files, HIBIQ_TEST_OPEN_FILE: openFile },
})
// real global keystrokes (Ctrl+Alt) reach whatever has focus on the owner's PC: refused unless asked for
if (process.env.HIBIQ_ALLOW_REAL_KEYS !== '1') { console.log('SKIP electron-features: it sends real Ctrl+Alt keystrokes (set HIBIQ_ALLOW_REAL_KEYS=1 on a test PC)'); process.exit(0) }
const keys = (k) => execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${k}')`])
const registered = (app, a) => app.evaluate(({ globalShortcut }, acc) => globalShortcut.isRegistered(acc), a)
const ACCELS = ['G', 'M', '[', ']', 'L'].map((k) => `CommandOrControl+Alt+${k}`)

const app = await launch('a')
const w = await app.firstWindow()
const errs = []
w.on('pageerror', (e) => errs.push(e.message))
await w.setViewportSize({ width: 1400, height: 900 }).catch(() => {})
await w.waitForTimeout(2500)
await demo(w).click()
await w.waitForTimeout(3000)
const openTab = async (page, name) => {
  if (!(await page.locator('.menu-reveal.open').count())) { await page.mouse.move(300, 300); await page.locator('#menu-btn').click(); await page.waitForTimeout(1300) }
  await page.getByRole('tab', { name }).click()
  await page.waitForTimeout(700)
}
const section = (page, name) => page.locator(`section[aria-label="${name}"]`)

// ---- 1. shortcuts ----
const regs = await Promise.all(ACCELS.map((a) => registered(app, a)))
ok(regs.every(Boolean), 'all five shortcuts registered at start', regs.join())
ok(!(await registered(app, 'MediaPlayPause')), 'hardware media keys left alone')
await openTab(w, 'App')
const rows = section(w, 'System-wide shortcuts').locator('.fx-keys li')
ok((await rows.count()) === 5, 'five shortcuts listed')
ok((await w.locator('.fx-keys li.taken').count()) === 0, 'none shown as unavailable')
await section(w, 'System-wide shortcuts').scrollIntoViewIfNeeded()
await w.screenshot({ path: `${OUT}/app-shortcuts.png` })
await w.locator('#sw-system-wide-shortcuts').click()
await w.waitForTimeout(400)
ok(!(await registered(app, ACCELS[0])), 'turning the setting off unregisters')
await w.locator('#sw-system-wide-shortcuts').click()
await w.waitForTimeout(400)
ok(await registered(app, ACCELS[0]), 'turning it on registers again')

// a second HibiQ (another profile) cannot take combos the first holds: it must say so
const appB = await launch('b')
const wb = await appB.firstWindow()
await wb.setViewportSize({ width: 1400, height: 900 }).catch(() => {})
await wb.waitForTimeout(2500)
await demo(wb).click()
await wb.waitForTimeout(2500)
await openTab(wb, 'App')
await section(wb, 'System-wide shortcuts').scrollIntoViewIfNeeded()
ok((await wb.locator('.fx-keys li.taken').count()) === 5, 'combos held elsewhere show as Unavailable', String(await wb.locator('.fx-keys li.taken').count()))
ok((await section(wb, 'System-wide shortcuts').locator('[role=status]').count()) === 1, 'with a note saying why')
await wb.screenshot({ path: `${OUT}/app-shortcuts-unavailable.png` })
await Promise.race([appB.close(), new Promise((r) => setTimeout(r, 3000))])

// real keystrokes, with HibiQ in the background: offset later twice, earlier once, then the mini toggle
const offsetNow = () => w.evaluate(() => { const s = JSON.parse(localStorage.getItem('hibiq.settings')).state; return Object.values(s.offsets)[0] ?? 0 })
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].blur())
// real Ctrl+Alt keystrokes only when asked (HIBIQ_REAL_KEYS=1): the installed app may hold them
if (process.env.HIBIQ_REAL_KEYS === '1' && await registered(app, ACCELS[3])) {
  keys('^%{]}'); keys('^%{]}'); keys('^%{[}')
  await w.waitForTimeout(800)
  ok((await offsetNow()) === 50, 'Ctrl+Alt+] / [ nudge this song\'s offset from outside HibiQ', String(await offsetNow()))
}

// ---- 2. mini window ----
const winCount = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
// Real Ctrl+Alt+M only when this HibiQ holds it: if another HibiQ (say the installed one) has the combo, the
// keystroke would toggle THAT app's mini window, so use the same toggle from inside this one instead.
const ownsMini = process.env.HIBIQ_REAL_KEYS === '1' && await registered(app, ACCELS[1])
const toggleMini = () => (ownsMini ? keys('^%m') : w.evaluate(() => window.hibiq?.toggleMini()))
if (!ownsMini) console.log('NOTE Ctrl+Alt+M is held by another app; toggling the mini window from inside HibiQ instead')
const miniBounds = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'HibiQ mini')?.getBounds() ?? null)
await toggleMini()
await w.waitForTimeout(2500)
ok((await winCount()) === 2 && (await miniBounds()), 'Ctrl+Alt+M opens the mini window')
const mini = app.windows().find((p) => p.url().includes('#mini'))
ok(!!mini, 'mini page found')
const b0 = await miniBounds()
ok(b0.width === 420 && b0.height === 96, 'medium by default', JSON.stringify(b0))
// a wallpaper behind the capsule (test only) so the opacity is visible in screenshots
const backdrop = () => mini.evaluate(() => { document.documentElement.style.background = 'linear-gradient(120deg, #3a7bd5, #f6d365 60%, #fda085)' })
await mini.waitForTimeout(1500)
// dev server only: play the demo inside the mini page too, so the screenshots show a sung line
if (process.env.HIBIQ_DEV_URL) await mini.evaluate(() => import('/src/core/session.ts').then((m) => m.startDemo())).catch(() => {})
await mini.waitForTimeout(2500)
await backdrop()
await mini.screenshot({ path: `${OUT}/mini-medium.png` })
const ctrlOpacity = () => mini.evaluate(() => getComputedStyle(document.querySelector('.mini-controls')).opacity)
ok((await ctrlOpacity()) === '0', 'controls hidden until hover')

// hover reported by the shell: move the real pointer over the window, then away
const movePointer = async (x, y) => {
  const p = await app.evaluate(({ screen }, pt) => screen.dipToScreenPoint(pt), { x, y })
  execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${Math.round(p.x)}, ${Math.round(p.y)})`])
}
await movePointer(b0.x + b0.width / 2, b0.y + b0.height / 2)
await mini.waitForTimeout(900)
ok(await mini.locator('.mini.hover').count() === 1 && (await ctrlOpacity()) === '1', 'pointer over the capsule reveals the controls (drag region safe)')
await mini.screenshot({ path: `${OUT}/mini-hover.png` })
await movePointer(b0.x - 300, b0.y - 300)
await mini.waitForTimeout(1500)
ok((await mini.locator('.mini.hover').count()) === 0 && (await ctrlOpacity()) === '0', 'and they fold away after it leaves')

// size and opacity from the App section
await w.bringToFront()
await openTab(w, 'App')
const miniSec = section(w, 'Mini player')
await miniSec.scrollIntoViewIfNeeded()
await miniSec.getByRole('radio', { name: 'Large' }).click()
await w.waitForTimeout(700)
let b1 = await miniBounds()
ok(b1.width === 520 && b1.height === 120, 'Large resizes the window', JSON.stringify(b1))
ok(b1.x + b1.width === b0.x + b0.width && b1.y + b1.height === b0.y + b0.height, 'growing from the hugged bottom-right corner')
await mini.waitForTimeout(600)
await mini.screenshot({ path: `${OUT}/mini-large.png` })
const opSlider = miniSec.getByRole('slider')
await opSlider.focus()
for (let i = 0; i < 8; i++) await w.keyboard.press('ArrowLeft')
await w.waitForTimeout(600)
const alpha = await mini.evaluate(() => getComputedStyle(document.querySelector('.mini')).getPropertyValue('--mini-alpha'))
ok(Math.abs(parseFloat(alpha) - 0.5) < 0.011, 'opacity reaches the mini window live', alpha)
await w.screenshot({ path: `${OUT}/app-mini-settings.png` })
await mini.screenshot({ path: `${OUT}/mini-large-translucent.png` })
await miniSec.getByRole('radio', { name: 'Small' }).click()
await w.waitForTimeout(700)
b1 = await miniBounds()
ok(b1.width === 340 && b1.height === 76, 'Small', JSON.stringify(b1))
await mini.waitForTimeout(500)
await mini.screenshot({ path: `${OUT}/mini-small.png` })

// corner snap: drop it near the top-left of its display's work area
const snapped = await app.evaluate(({ BrowserWindow, screen }) => {
  const m = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'HibiQ mini')
  const wa = screen.getDisplayMatching(m.getBounds()).workArea
  m.setPosition(wa.x + 30, wa.y + 25)
  m.emit('moved')
  const far = { ...m.getBounds() }
  return { wa, b: m.getBounds(), far }
})
ok(snapped.b.x === snapped.wa.x + 12 && snapped.b.y === snapped.wa.y + 12, 'dropped near a corner, it tucks into it', JSON.stringify(snapped.b))
const free = await app.evaluate(({ BrowserWindow, screen }) => {
  const m = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'HibiQ mini')
  const wa = screen.getDisplayMatching(m.getBounds()).workArea
  m.setPosition(wa.x + 400, wa.y + 300)
  m.emit('moved')
  return { wa, b: m.getBounds() }
})
ok(free.b.x === free.wa.x + 400, 'away from corners it stays where dropped')
await toggleMini()
await w.waitForTimeout(1200)
ok((await winCount()) === 1, 'Ctrl+Alt+M closes it again')

// ---- 3. lyric source order + Save lyrics ----
await w.bringToFront()
await openTab(w, 'Words')
const order = section(w, 'Lyric sources')
await order.scrollIntoViewIfNeeded()
await order.getByRole('button', { name: 'Move LRCLIB: title only up' }).click()
await w.waitForTimeout(300)
const saved = await w.evaluate(() => JSON.parse(localStorage.getItem('hibiq.settings')).state.lyricSources)
ok(JSON.stringify(saved) === '["match","title","edit"]', 'reorder is saved', JSON.stringify(saved))
ok(await order.getByRole('button', { name: 'Move LRCLIB: title and artist up' }).isDisabled(), 'top row cannot move up')
await w.screenshot({ path: `${OUT}/sync-sources.png` })
await w.getByRole('button', { name: 'Save lyrics as .lrc' }).click()
await w.waitForTimeout(800)
const lrcName = readdirSync(files).find((f) => f.endsWith('.lrc'))
const lrc = lrcName ? readFileSync(join(files, lrcName), 'utf8') : ''
ok(/^\[ti:.+\]\n\[ar:.+\]/.test(lrc) && /\[length:\d\d:\d\d\]/.test(lrc), '.lrc saved with ti/ar/length tags', lrcName)
ok(/^\[\d\d:\d\d\.\d\d\]\S/m.test(lrc), 'with timed lines')
ok(/saved/i.test(await w.locator('.fx-save-note').textContent()), 'and says so')

// ---- 4. export / import settings ----
await openTab(w, 'Look')
await section(w, 'Backup').getByRole('button', { name: 'Export settings' }).click()
await w.waitForTimeout(800)
const jsonName = readdirSync(files).find((f) => /^hibiq-settings-.*\.json$/.test(f))
const exported = jsonName ? JSON.parse(readFileSync(join(files, jsonName), 'utf8')) : null
ok(exported?.schema === 1 && exported.kind === 'settings' && exported.settings?.style, 'export writes a versioned settings file', jsonName)
ok(exported && !/apikey|token|secret|AIza/i.test(JSON.stringify(exported)), 'with no keys or tokens')
ok(exported?.shell?.mini?.size === 'small' && exported.shell.hotkeys === true, 'shell prefs included')
writeFileSync(openFile, '{"app":"hibiq","kind":"settings","schema":7,"settings":{}}')
await section(w, 'Backup').getByRole('button', { name: 'Import settings' }).click()
await w.waitForTimeout(500)
const note = await w.locator('.toast').allTextContents()
ok(note.some((t) => /newer HibiQ/.test(t)), 'a bad file gets a clear message', note.join(' | ').slice(0, 160))
writeFileSync(openFile, JSON.stringify({ ...exported, settings: { ...exported.settings, style: 'koi', lyricSources: ['edit', 'match', 'title'] }, shell: { mini: { size: 'large' } } }))
await section(w, 'Backup').getByRole('button', { name: 'Import settings' }).click()
await w.waitForTimeout(800)
const after = await w.evaluate(() => JSON.parse(localStorage.getItem('hibiq.settings')).state)
ok(after.style === 'koi' && after.lyricSources[0] === 'edit', 'a good file merges in', after.style)
const sp = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('window.hibiq.shellPrefs()'))
ok(sp.mini.size === 'large', 'shell prefs imported too')
// the raw link box was dropped in the audit (Copy link does the job; clicking it would overwrite the real clipboard)
ok(await section(w, 'Share this look').getByRole('button', { name: 'Copy link' }).isVisible(), 'Copy link sits next to them')
await section(w, 'Backup').scrollIntoViewIfNeeded()
await w.screenshot({ path: `${OUT}/presets-backup.png` })

ok(!errs.length, 'no page errors', errs.join(' | '))
await Promise.race([app.close(), new Promise((r) => setTimeout(r, 3000))])
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
