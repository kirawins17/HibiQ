// Smoke test for the Tauri build. Launches the built exe with throwaway data folders, muted and
// detached from the real player (HIBIQ_BRIDGE_APP=no-such-player), over the WebView2 debugging port.
// Never touches the installed HibiQ or its profile: the migration check uses a fresh Electron
// profile made here with the repo's own Electron, and (read-only) counts a COPY of the real one.
//   node tests/tauri-smoke.mjs [path\to\hibiq.exe]
import { demo } from './_demo.mjs'
import { _electron as electron } from 'playwright'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'

const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const tmp = (p) => mkdtempSync(join(tmpdir(), p))
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)

// ---------- 1. an Electron profile with known settings (fresh, made by the repo's Electron) ----------
const eProfile = tmp('hibiq-eprofile-')
{
  const app = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + eProfile], env: { ...process.env, HIBIQ_BRIDGE_APP: 'no-such-player' } })
  const w = await app.firstWindow()
  await w.waitForLoadState('load')
  await sleep(2500)
  await w.evaluate(() => {
    window.__hibiqSetStyle('lock')
    localStorage.setItem('hibiq.yt-corner', 'tl')
    localStorage.setItem('hibiq-test.unicode', 'Hïbí ✓ 日本 🎵')
  })
  await w.evaluate(() => window.hibiq.setShellPrefs({ mini: { size: 'small', opacity: 0.7 } }))
  await sleep(1500)
  await app.close()
}
ok(existsSync(join(eProfile, 'Local Storage', 'leveldb')), 'Electron profile made')

// ---------- 2. first Tauri start: migration, start page, search, playback, mini ----------
const data = tmp('hibiq-tauri-')
let app = await launch(exe, { dataDir: data, migrateFrom: eProfile, env: { HIBIQ_TEST_HOOKS: '1' } })
let w = await app.page(isMain)
await w.waitForLoadState('load')
await demo(w).waitFor({ timeout: 30000 }).catch(() => {})
const start = await w.evaluate(() => document.body.innerText)
ok(/Live lyrics for whatever this PC is playing/.test(start), 'start page renders')
await w.screenshot({ path: 'reference/tauri-start.png' })

const ls = await w.evaluate(() => ({ ...localStorage }))
const settings = Object.values(ls).find((v) => typeof v === 'string' && v.includes('"style"')) ?? ''
ok(ls['hibiq.yt-corner'] === 'tl' && ls['hibiq-test.unicode'] === 'Hïbí ✓ 日本 🎵', 'migration: localStorage keys restored (Latin-1 and UTF-16 values)')
ok(/"style":"lock"/.test(settings), 'migration: chosen style restored')
await sleep(500)
ok(existsSync(join(data, 'migrated-from-electron.json')), 'migration marked done')
const p0 = await w.evaluate(() => window.hibiq.shellPrefs())
ok(p0?.mini?.size === 'small' && Math.abs(p0.mini.opacity - 0.7) < 1e-9, 'migration: shell prefs (mini size, opacity) restored')
ok(p0.hotkeyList.length === 5 && p0.hotkeyList.every((h) => !h.ok), 'test runs register no global shortcuts (HIBIQ_TEST_HOTKEY_MODS=none)')
const apiKeys = await w.evaluate(() => Object.keys(window.hibiq))
// 27 since 3.16 (packs: the style downloads)
ok(apiKeys.length === 27 && apiKeys.includes('packs'), `window.hibiq has the full Electron API, Cast, live Cast, the song radio, other apps' sound and style packs (${apiKeys.length})`)
const di = await w.evaluate(() => window.hibiq.displayInfo())
ok(di && di.platform === 'win32' && di.bounds.width > 0 && di.window, 'display info for the window')

// now-playing bridge: read inside the app since 3.16 (src-tauri/src/smtc.rs), same JSON lines, commands validated
const np = await w.evaluate(async () => {
  const lines = []
  const off = window.hibiq.onNowPlaying((l) => lines.push(l))
  for (let i = 0; i < 40 && !lines.length; i++) await new Promise((r) => setTimeout(r, 300))
  const good = await window.hibiq.command({ cmd: 'pause' })
  const evil = await window.hibiq.command({ cmd: 'rm -rf' })
  off()
  return { first: lines[0] ?? '', good, evil }
})
let npMsg = {}
try { npMsg = JSON.parse(np.first) } catch { /* not JSON */ }
ok(typeof npMsg.ok === 'boolean' && np.good === true && np.evil === false, `now-playing bridge streams lines and filters commands (${np.first.slice(0, 60)})`)

// keyless search, then a song plays in the visible YouTube IFrame
const raw = await w.evaluate(() => window.hibiq.ytmSearch('blinding lights the weeknd'))
ok(raw && typeof raw === 'object' && JSON.stringify(raw).includes('musicResponsiveListItemRenderer'), 'keyless YouTube Music search answers')
await w.mouse.move(700, 300)
// the startup film uses up the first key (it only skips the film), so let it end first
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 })
await w.keyboard.press('/')
await w.locator('.sp-sheet input[role=combobox]').waitFor()
await w.getByRole('combobox', { name: 'Search any song' }).pressSequentially('blinding lights', { delay: 40 })
await sleep(1500)
await w.getByRole('option').first().click()
let t = 0
for (let i = 0; i < 40 && t < 3; i++) {
  await sleep(500)
  for (const f of w.frames()) if (f.url().startsWith('https://www.youtube.com/embed/')) t = await f.evaluate(() => document.querySelector('video')?.currentTime ?? 0).catch(() => 0)
}
ok(t >= 3, `a YouTube song plays in the IFrame (t=${t.toFixed(1)} s)`)
ok(await w.locator('[aria-label="YouTube player"] iframe').isVisible(), 'the official player is visible')
// a picture only: a WebView2 capture can stall while the YouTube frame paints, which is not a failure
await w.screenshot({ path: 'reference/tauri-playing.png', timeout: 15000 }).catch((e) => console.log('NOTE screenshot skipped:', e.message.split('\n')[0]))

// system audio for the beat: loopback chunks arrive as a MediaStream
// (opt-in: it listens to whatever this PC is playing, so by default tests get a generated pulse, see tauri-launch.mjs)
const realSound = process.env.HIBIQ_TEST_REAL_LOOPBACK === '1'
const sys = !realSound ? null : await w.evaluate(async () => {
  const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
  const n0 = window.__hibiqLoopbackChunks | 0
  await new Promise((r) => setTimeout(r, 1500))
  const n = (window.__hibiqLoopbackChunks | 0) - n0
  const live = s.getAudioTracks()[0]?.readyState
  s.getTracks().forEach((x) => x.stop())
  return { n, live }
})
if (!realSound) console.log('SKIP system audio loopback: set HIBIQ_TEST_REAL_LOOPBACK=1 to allow')
else ok(sys.live === 'live' && sys.n >= 20, `system audio loopback streams (${sys.n} chunks in 1.5 s)`)

// mini player
await w.evaluate(() => window.hibiq.toggleMini(true))
const mini = await app.page((u) => u.endsWith('#mini'))
await mini.waitForLoadState('load')
await sleep(1500)
ok(!!mini, 'mini player opens')
await mini.screenshot({ path: 'reference/tauri-mini.png' })
await w.evaluate(() => window.hibiq.setShellPrefs({ mini: { size: 'large' } }))
await sleep(400)
const mb = await mini.evaluate(() => [innerWidth, innerHeight])
ok(mb[0] === 520 && mb[1] === 120, `mini resizes to large (${mb})`)
const gone = mini.waitForEvent('close', { timeout: 8000 }).then(() => true, () => mini.isClosed())
void mini.evaluate(() => window.hibiq.expand()).catch(() => {})
ok(await gone, 'expand closes the mini player')

// tray menu items (test hook clicks them; nothing is pressed for real)
const tray = (id) => w.evaluate((id) => window.__TAURI__.core.invoke('test_tray', { id }), id)
const t0 = await tray('')
ok(t0.styles > 20, `tray style list published (${t0.styles})`)
await tray('style:notify')
await sleep(800)
ok(/"style":"notify"/.test(Object.values(await w.evaluate(() => ({ ...localStorage }))).find((v) => v.includes('"style"')) ?? ''), 'tray Style item switches the page style')
ok((await tray('awake')).awake === true && (await tray('awake')).awake === false, 'Keep screen awake toggles (SetThreadExecutionState)')
const runKey = () => { try { return execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'HibiQ'], { encoding: 'utf8' }) } catch { return '' } }
// the startup entry is the owner's real HKCU Run key, shared with the installed HibiQ: only with an explicit yes
if (process.env.HIBIQ_TEST_REAL_STARTUP !== '1') console.log('SKIP launch at startup: it writes the real HKCU Run key (set HIBIQ_TEST_REAL_STARTUP=1 to allow)')
else if (runKey()) console.log('SKIP launch at startup: a HibiQ startup entry already exists, not touching it')
else {
  const on = await tray('login')
  const val = runKey()
  const off = await tray('login')
  ok(on.login && /--tray/.test(val) && !off.login && !runKey(), 'Launch at startup adds and removes the --tray startup entry')
}
ok((await tray('mini')).mini === true && (await tray('mini')).mini === false, 'tray Mini player toggles')

// prefs and page storage to persist
await w.evaluate(() => { localStorage.setItem('hibiq-test.persist', 'yes'); return window.hibiq.setShellPrefs({ hotkeys: false }) })
await sleep(800)
await app.close()

// ---------- 2b. hotkeys: the only launch that registers them (test modifiers, never pressed) ----------
{
  const hk = await launch(exe, { dataDir: tmp('hibiq-tauri-'), env: { HIBIQ_TEST_HOTKEY_MODS: 'CommandOrControl+Alt+Shift' } })
  const hw = await hk.page(isMain)
  await hw.waitForLoadState('load')
  const hp = await hw.evaluate(() => window.hibiq.shellPrefs())
  ok(hp.hotkeyList.length === 5 && hp.hotkeyList.every((h) => h.ok), 'global shortcuts register (test modifiers, never pressed)')
  await hk.close()
}

// ---------- 3. restart on the same data folder ----------
app = await launch(exe, { dataDir: data, migrateFrom: eProfile })
w = await app.page(isMain)
await w.waitForLoadState('load')
await sleep(2000)
const p1 = await w.evaluate(() => window.hibiq.shellPrefs())
ok(p1.hotkeys === false && p1.mini.size === 'large', 'shell prefs persist across restart')
ok(await w.evaluate(() => localStorage.getItem('hibiq-test.persist')) === 'yes', 'page storage persists across restart')
ok(await w.evaluate(() => localStorage.getItem('hibiq.yt-corner')) === 'tl', 'migration does not run again over newer settings')
await app.close()

// ---------- 4. a COPY of the owner's real Electron profile parses (counts only, nothing printed) ----------
// reads the owner's private data: only with an explicit yes (HIBIQ_TEST_REAL_PROFILE=1)
const real = join(process.env.APPDATA ?? '', 'hibiq-electron', 'Local Storage')
if (process.env.HIBIQ_TEST_REAL_PROFILE !== '1') console.log('SKIP real profile copy: set HIBIQ_TEST_REAL_PROFILE=1 to allow')
else if (existsSync(real)) {
  const copy = tmp('hibiq-realcopy-')
  cpSync(real, join(copy, 'Local Storage'), { recursive: true, filter: (s) => !s.endsWith('LOCK') })
  const d2 = tmp('hibiq-tauri-')
  app = await launch(exe, { dataDir: d2, migrateFrom: copy })
  w = await app.page(isMain)
  await w.waitForLoadState('load')
  await sleep(2000)
  const n = await w.evaluate(() => localStorage.length)
  ok(n > 3, `a copy of the real Electron profile migrates (${n} keys)`)
  await app.close()
  rmSync(copy, { recursive: true, force: true })
}
// ---------- 5. --tray starts hidden: no window, so no WebView2 at all ----------
{
  const { spawn } = await import('node:child_process')
  const d3 = tmp('hibiq-tauri-')
  const port = (Number(process.env.HIBIQ_TEST_PORT_BASE) || 9800) + 99
  const c = spawn(exe, ['--tray'], { stdio: 'ignore', env: { ...process.env, HIBIQ_DATA_DIR: d3, HIBIQ_BRIDGE_APP: 'no-such-player', HIBIQ_MIGRATE_FROM: join(d3, 'none'), HIBIQ_TEST_HOTKEY_MODS: 'none', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` } })
  await sleep(5000)
  const reachable = await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)
  ok(c.exitCode === null && !reachable, '--tray starts hidden in the tray (running, no window)')
  c.kill()
}
console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
process.exit(bad ? 1 : 0)
