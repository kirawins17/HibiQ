// Round 1, area shell-ui: start page, menu sections, style picker, search, queue, palette, keys, toast,
// listen together, mini player, tray (test hook), drag and drop, at 1280x800 and 900x600.
// HIBIQ_TEST_PORT_BASE=9500 node tests/rounds/shell-ui-run.mjs [--only a,b] [--out dir]
import { demo as playDemo } from '../_demo.mjs'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { layoutAudit } from './tauri-layout-audit.mjs'
import { winInfo, winSetRect, winMove } from './tauri-win32.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const only = arg('only', 'start,shell,together,mini,tray,dnd,keys').split(',')
const OUT = arg('out', join('reference', '3.12', 'shell-ui'))
mkdirSync(OUT, { recursive: true })
const SIZES = [[1280, 800], [900, 600]]
const MENU = [['style', 'Look'], ['light', 'Light'], ['text', 'Words'], ['together', 'Listen'], ['app', 'App']]
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const res = { checks: [], layout: [], errors: [], notes: [] }
const ctx = { screen: 'launch' }
const check = (name, pass, detail = '') => { res.checks.push({ name, pass: !!pass, detail: String(detail).slice(0, 400) }); console.log(pass ? 'PASS' : 'FAIL', name, detail ? `(${String(detail).slice(0, 200)})` : '') }
const note = (m) => { res.notes.push(m); console.log('NOTE', m) }
const save = () => writeFileSync(join(OUT, 'results.json'), JSON.stringify(res, null, 1))
const watch = (p, where) => {
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') res.errors.push({ where, screen: ctx.screen, type: m.type(), text: m.text().slice(0, 300), url: (m.location()?.url ?? '').slice(0, 120) }) })
  p.on('pageerror', (e) => res.errors.push({ where, screen: ctx.screen, type: 'pageerror', text: String(e?.stack ?? e).slice(0, 300) }))
}
const saveDir = mkdtempSync(join(tmpdir(), 'hibiq-shellui-save-'))
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-shellui-'))
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir, env: { HIBIQ_TEST_HOOKS: '1', HIBIQ_TEST_HOTKEY_MODS: 'CommandOrControl+Alt+Shift', HIBIQ_TEST_SAVE_DIR: saveDir } })
console.log('test pid', app.child.pid, 'port', app.port)
const w = await app.page(isMain)
watch(w, 'main')
await w.waitForLoadState('load')
await playDemo(w).waitFor({ timeout: 30000 }).catch(() => {})
const DPR = await w.evaluate(() => devicePixelRatio)
note('dpr ' + DPR)
async function setSize(width, height) {
  let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR))
  let got = [0, 0]
  for (let i = 0; i < 3; i++) {
    await sleep(700)
    got = await w.evaluate(() => [innerWidth, innerHeight])
    if (got[0] === width && got[1] === height) break
    info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((width - got[0]) * DPR), info.h + Math.round((height - got[1]) * DPR))
  }
  if (got[0] !== width || got[1] !== height) note(`size ${width}x${height} asked, got ${got}`)
}
const wake = async (h) => { await w.mouse.move(8, h / 2); await w.mouse.move(14, h / 2 + 6) }
async function shoot(page, screen, tag, opts = {}) {
  ctx.screen = `${screen}@${tag}`
  mkdirSync(join(OUT, tag), { recursive: true })
  const file = join(OUT, tag, `${screen}.png`)
  await page.screenshot({ path: file }).catch((e) => note('shot failed ' + screen + ' ' + e.message))
  const a = await page.evaluate(layoutAudit, opts).catch((e) => ({ error: String(e).slice(0, 200), issues: [] }))
  res.layout.push({ screen, size: tag, file: file.replace(/\\/g, '/'), ...a })
  console.log('  audit', screen, tag, (a.issues ?? []).length, 'issues')
}
const press = async (k) => { await w.keyboard.press(k); await sleep(350) }
const tray = (id) => w.evaluate((id) => window.__TAURI__.core.invoke('test_tray', { id }), id)
const sec = async (n, fn) => { if (!only.includes(n)) return; try { await fn() } catch (e) { check(`section ${n} ran to the end`, false, e.stack ?? e) } save() }

await sec('start', async () => {
  ctx.screen = 'start'
  for (const [sw, sh] of SIZES) {
    await setSize(sw, sh); await sleep(700)
    await shoot(w, 'start', `${sw}x${sh}`)
  }
})
let demo = false
const startDemo = async () => {
  if (demo) return
  await playDemo(w).click({ timeout: 20000 })
  await sleep(3000); demo = true
}

await sec('shell', async () => {
  await startDemo()
  await w.evaluate(() => window.__hibiqSetStyle('karaoke'))
  for (const [sw, sh] of SIZES) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh); await sleep(800)
    await shoot(w, 'playing', tag)
    await wake(sh); await press('p'); await sleep(900)
    check(`menu opens (p) at ${tag}`, (await w.locator('#hibiq-menu.open').count()) === 1)
    for (const [id, name] of MENU) {
      const tab = w.getByRole('tab', { name, exact: true })
      if (!(await tab.count())) { check(`menu tab ${name} exists at ${tag}`, false); continue }
      await tab.click({ timeout: 5000 }).catch((e) => check(`menu tab ${name} clickable at ${tag}`, false, e.message.slice(0, 100)))
      await sleep(700)
      await shoot(w, `menu-${id}`, tag)
      // does the section panel scroll, and does its content get clipped at the bottom
      const sc = await w.evaluate(() => { const p = document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]'); if (!p) return null; const b = p.getBoundingClientRect(); return { sh: p.scrollHeight, ch: p.clientHeight, ov: getComputedStyle(p).overflowY, b: [b.left, b.top, b.right, b.bottom].map(Math.round) } })
      res.notes.push(`panel ${id}@${tag}: ${JSON.stringify(sc)}`)
    }
    await w.getByRole('tab', { name: 'Look', exact: true }).click().catch(() => {}); await sleep(500)
    const before = await w.evaluate(() => document.querySelector('.app')?.dataset.style)
    const pick = w.locator('#hibiq-menu .sp-body button[aria-label^="Neon"]').first()
    if (await pick.count()) {
      await pick.click({ timeout: 5000 }).catch(() => {}); await sleep(900)
      const after = await w.evaluate(() => document.querySelector('.app')?.dataset.style)
      check(`style picker switches the style at ${tag}`, after === 'neon' && before !== after, `${before} -> ${after}`)
    } else check(`style picker shows a Neon thumbnail at ${tag}`, false)
    await press('Escape'); await sleep(900)
    if (await w.locator('#hibiq-menu.open').count()) { await press('Escape'); await sleep(700) }
    check(`menu closes with Esc at ${tag}`, (await w.locator('#hibiq-menu.open').count()) === 0)
    await w.evaluate(() => window.__hibiqSetStyle('karaoke')); await sleep(1200)

    await wake(sh); await press('/')
    const sheet = await w.locator('.sp-sheet input[role=combobox]').waitFor({ timeout: 5000 }).then(() => true, () => false)
    check(`search sheet opens (/) at ${tag}`, sheet)
    if (sheet) {
      await shoot(w, 'search-empty', tag)
      await w.getByRole('combobox', { name: 'Search any song' }).pressSequentially('blinding lights', { delay: 30 })
      const got = await w.getByRole('option').first().waitFor({ timeout: 15000 }).then(() => true, () => false)
      check(`keyless search results at ${tag}`, got)
      await sleep(600); await shoot(w, 'search', tag)
      await press('Escape'); await sleep(500)
    }
    await wake(sh)
    let qb = w.getByRole('button', { name: 'Up next' })
    if (!(await qb.isVisible().catch(() => false))) {
      const more = w.getByRole('button', { name: 'More controls' })
      if (await more.isVisible().catch(() => false)) { await more.click().catch(() => {}); await sleep(400) }
      qb = w.getByRole('button', { name: /^(Up next|Queue)$/ }).first()
    }
    if (await qb.isVisible().catch(() => false)) await qb.click().catch(() => {})
    await sleep(800)
    const q = await w.locator('.sp-queue').isVisible().catch(() => false)
    check(`queue opens at ${tag}`, q)
    await shoot(w, 'queue', tag)
    if (q) await w.getByRole('button', { name: 'Close queue' }).click().catch(() => press('Escape'))
    await sleep(600)
    await wake(sh); await press('Control+k'); await sleep(500)
    check(`palette opens at ${tag}`, await w.locator('[cmdk-root], .cp, [role="dialog"][aria-label*="ommand"]').first().isVisible().catch(() => false))
    await shoot(w, 'palette', tag); await press('Escape'); await sleep(500)
    await press('Shift+?'); await sleep(500)
    check(`keyboard list opens at ${tag}`, await w.locator('.dlg').first().isVisible().catch(() => false))
    await shoot(w, 'keys', tag); await press('Escape'); await sleep(500)
    await wake(sh); await w.keyboard.press(']'); await sleep(300)
    const toast = await w.locator('.toast').first().boundingBox().catch(() => null)
    const bar = await w.locator('.transport').first().boundingBox().catch(() => null)
    const nav = await w.locator('.dock-nav').boundingBox().catch(() => null)
    check(`toast sits under the top bar at ${tag}`, toast && nav && toast.y >= nav.y + nav.height - 1 && toast.y < sh / 2, toast && nav ? `toast top ${Math.round(toast.y)}, nav bottom ${Math.round(nav.y + nav.height)}` : `toast ${!!toast} bar ${!!bar}`)
    await shoot(w, 'toast', tag); await w.keyboard.press('['); await sleep(2500)
    await press('v'); await sleep(1400); await shoot(w, 'album', tag); await press('v'); await sleep(800)
    save()
  }
})

await sec('together', async () => {
  await startDemo(); await w.evaluate(() => window.__hibiqSetStyle('karaoke'))
  for (const [sw, sh] of SIZES) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh); await sleep(800); await wake(sh); await sleep(300)
    await w.locator('nav.dock-nav button[aria-label^="Listen"]').first().click({ timeout: 5000 }).catch((e) => note(`dock Listen click ${tag}: ${e.message.slice(0, 80)}`))
    await sleep(900)
    check(`dock Listen opens the menu on Listen at ${tag}`, (await w.locator('#hibiq-menu.open').count()) === 1 && (await w.getByRole('tab', { name: 'Listen', exact: true }).getAttribute('aria-selected').catch(() => null)) === 'true')
    await shoot(w, 'listen-top', tag)
    const code = w.locator('#hibiq-menu input[aria-label="Room code"]').first()
    await code.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {}); await sleep(500)
    check(`listen together join box visible at ${tag}`, await code.isVisible().catch(() => false))
    await shoot(w, 'listen-together', tag)
    const pickBtn = w.getByRole('button', { name: 'Change hamster' }).first()
    if (await pickBtn.isVisible().catch(() => false)) {
      await pickBtn.click().catch(() => {}); await sleep(700)
      check(`hamster picker opens at ${tag}`, (await w.locator('#hibiq-menu [role="radio"].av-pick').count()) > 1)
      await shoot(w, 'listen-hamsters', tag)
      await w.getByRole('button', { name: 'Done' }).first().click().catch(() => {}); await sleep(400)
    } else check(`hamster picker button visible at ${tag}`, false)
    await press('Escape'); await sleep(800)
    if (await w.locator('#hibiq-menu.open').count()) { await press('Escape'); await sleep(700) }
  }
})

await sec('mini', async () => {
  await startDemo(); await setSize(1280, 800)
  await w.evaluate(() => window.hibiq.setShellPrefs({ mini: { size: 'medium', opacity: 0.9, snap: true } }))
  await w.evaluate(() => window.hibiq.toggleMini(true))
  const mini = await app.page((u) => u.endsWith('#mini'))
  watch(mini, 'mini'); await mini.waitForLoadState('load'); await sleep(1800)
  const text = await mini.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim()).catch(() => '')
  check('mini shows the playing song', /Glasshouse Hours/.test(text), text.slice(0, 80))
  const want = { small: [340, 76], medium: [420, 96], large: [520, 120] }
  for (const size of ['small', 'medium', 'large']) {
    await w.evaluate((size) => window.hibiq.setShellPrefs({ mini: { size } }), size); await sleep(900)
    const got = await mini.evaluate(() => [innerWidth, innerHeight])
    check(`mini resizes to ${size}`, got[0] === want[size][0] && got[1] === want[size][1], got.join('x'))
    await shoot(mini, `mini-${size}`, 'mini', { titleH: 0 })
    // buttons: list, and tab order
    const btns = await mini.evaluate(() => [...document.querySelectorAll('button')].map((b) => ({ l: b.getAttribute('aria-label') || b.textContent.trim(), r: (({ left, top, width, height }) => [left, top, width, height].map(Math.round))(b.getBoundingClientRect()), pressed: b.getAttribute('aria-pressed') })))
    res.notes.push(`mini ${size} buttons: ${JSON.stringify(btns)}`)
  }
  await w.evaluate(() => window.hibiq.setShellPrefs({ mini: { opacity: 0.5 } })); await sleep(600)
  check('mini opacity reaches the capsule', (await mini.evaluate(() => getComputedStyle(document.querySelector('.mini') ?? document.body).getPropertyValue('--mini-alpha').trim())) === '0.5')
  await shoot(mini, 'mini-opacity-50', 'mini', { titleH: 0 })
  await w.evaluate(() => window.hibiq.setShellPrefs({ mini: { opacity: 0.3 } })); await sleep(600)
  await shoot(mini, 'mini-opacity-30', 'mini', { titleH: 0 })
  check('mini starts pinned', winInfo(app.child.pid, 'HibiQ mini').topmost)
  const un = await mini.evaluate(() => { const b = document.querySelector('button[aria-label="Stop keeping on top"]'); b?.click(); return !!b })
  await sleep(600)
  check('unpin button clears always-on-top', un && !winInfo(app.child.pid, 'HibiQ mini').topmost, 'button found ' + un)
  winMove(app.child.pid, 'HibiQ mini', 30, 30); await sleep(1500)
  const sn = winInfo(app.child.pid, 'HibiQ mini')
  check('mini snaps near corner', Math.abs(sn.x - Math.round(12 * DPR)) <= 10 && Math.abs(sn.y - Math.round(12 * DPR)) <= 10, `${sn.x},${sn.y}`)
  winMove(app.child.pid, 'HibiQ mini', 600, 400); await sleep(1500)
  const fr = winInfo(app.child.pid, 'HibiQ mini')
  check('mini stays mid-screen', Math.abs(fr.x - 600) <= 10 && Math.abs(fr.y - 400) <= 10, `${fr.x},${fr.y}`)
  // keyboard reach inside the mini
  await mini.evaluate(() => document.activeElement?.blur?.())
  const order = []
  for (let i = 0; i < 9; i++) { await mini.keyboard.press('Tab'); order.push(await mini.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? (a.getAttribute('aria-label') || a.textContent.trim().slice(0, 20) || a.tagName) : 'body' })) }
  res.notes.push('mini tab order: ' + order.join(' > '))
  await w.evaluate(() => window.hibiq.setShellPrefs({ mini: { size: 'medium', opacity: 0.9 } }))
  await w.evaluate(() => window.hibiq.pinMini(true))
  const gone = mini.waitForEvent('close', { timeout: 8000 }).then(() => true, () => mini.isClosed())
  void mini.evaluate(() => window.hibiq.expand()).catch(() => {})
  check('expand closes the mini', await gone); await sleep(1200)
  const back = winInfo(app.child.pid, 'HibiQ'); check('main restored after mini', back.visible && !back.iconic, JSON.stringify(back))
})

await sec('tray', async () => {
  await startDemo(); await setSize(1280, 800)
  const t0 = await tray(''); check('tray published styles', t0.styles > 20, JSON.stringify(t0))
  await tray('style:notify'); await sleep(900)
  check('tray style item switches style', (await w.evaluate(() => document.querySelector('.app')?.dataset.style)) === 'notify')
  await shoot(w, 'after-tray-style', '1280x800')
  await tray('off:50'); await sleep(500)
  const toastTxt = await w.locator('.toast').first().textContent().catch(() => null)
  note('toast after tray offset: ' + toastTxt)
  check('tray Later 50 ms shows a toast', !!toastTxt)
  await shoot(w, 'after-tray-offset', '1280x800')
  await tray('off:0'); await sleep(400)
  const a1 = await tray('awake'), a2 = await tray('awake'); check('tray keep awake toggles', a1.awake === true && a2.awake === false)
  const c1 = await tray('tray'), c2 = await tray('tray'); check('tray close-to-tray toggles', c1.closeToTray !== c2.closeToTray, `${c1.closeToTray} ${c2.closeToTray}`)
  const m1 = await tray('mini'); await sleep(1200); const m2 = await tray('mini'); check('tray mini toggles', m1.mini === true && m2.mini === false)
  await sleep(1500)
  await tray('show'); await sleep(500)
  await tray('savelog'); await sleep(2500)
  const { readdirSync } = await import('node:fs')
  check('tray Save log writes to the test save dir', readdirSync(saveDir).length > 0, readdirSync(saveDir).join(','))
})

await sec('dnd', async () => {
  await startDemo(); await setSize(1280, 800); await sleep(500)
  // dragover overlay
  await w.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.wav', { type: 'audio/wav' })); window.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, cancelable: true })) })
  await sleep(500)
  check('dropzone overlay appears on dragover', await w.locator('.dropzone').isVisible().catch(() => false))
  await shoot(w, 'dropzone', '1280x800')
  await w.evaluate(() => window.dispatchEvent(new DragEvent('dragleave', { relatedTarget: null }))); await sleep(400)
  check('dropzone hides on dragleave', (await w.locator('.dropzone').count()) === 0)
  const bad = await w.evaluate(async () => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'picture.png', { type: 'image/png' })); window.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, cancelable: true })); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true })); await new Promise((r) => setTimeout(r, 400)); return document.querySelector('.toast')?.textContent ?? '' })
  check('dropping a picture alone says what to drop', /Drop an audio file/.test(bad), bad)
  await shoot(w, 'drop-bad-toast', '1280x800')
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
    const p = window.__hibiqProbe?.(); return { mode: p?.mode, title: p?.title, lyrics: p?.lyrics }
  })
  check('drop audio + lrc plays', dropped.mode === 'local' && /Round Test Song/.test(dropped.title ?? ''), JSON.stringify(dropped))
  await shoot(w, 'dropped-audio', '1280x800')
})

save()
await app.close()
console.log('done; errors', res.errors.length)
