// HibiQ desktop shell (Electron). The renderer is the same web app; this process adds what a
// browser can't: the Windows media bridge over IPC, system audio loopback for the beat, a tray,
// the mini glass capsule, keep-awake, launch at startup, and one window per display.
import { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, net, powerSaveBlocker, protocol, screen, session, shell, Tray } from 'electron'
import { copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createBridge } from '../tools/bridge.mjs'
import { infoForWindow, probeMacScreens } from './displays.mjs'
import { MINI_SIZES, resizeAnchored, snapToCorner } from './snap.mjs'
import { log, logFile } from './log.mjs'
import { checkForUpdates, updatesReady } from './updates.mjs'
import { linkYouTube, refreshYouTube } from './ytoauth.mjs'

const DEV_URL = process.env.HIBIQ_DEV_URL // e.g. http://127.0.0.1:5173 during development
const DIST = fileURLToPath(new URL('../dist/', import.meta.url))
const PRELOAD = fileURLToPath(new URL('./preload.cjs', import.meta.url))
// the see-through red Q (tools/make-q-icons.mjs builds these from the brand logo)
const ICON = fileURLToPath(new URL('./icon.ico', import.meta.url))
const TRAY = fileURLToPath(new URL('./tray.png', import.meta.url))
const ORIGIN = DEV_URL ? new URL(DEV_URL).origin : 'hibiq://app'
const pageUrl = (search = '', hash = '') => (DEV_URL ? `${DEV_URL}/${search}${hash}` : `hibiq://app/index.html${search}${hash}`)

// settings have always lived here; the product's name must not move them
if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), 'hibiq-electron'))
if (process.platform === 'win32') app.setAppUserModelId('app.hibiq.electron')
if (!app.requestSingleInstanceLock()) app.quit()
protocol.registerSchemesAsPrivileged([{ scheme: 'hibiq', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }])

// ---------- small persisted shell prefs ----------
const PREFS = path.join(app.getPath('userData'), 'shell.json')
const MINI_DEFAULT = { size: 'medium', opacity: 0.9, snap: true }
const prefs = { keepAwake: false, miniBounds: null, closeToTray: true, trayNote: false, hotkeys: true, ...(() => { try { return JSON.parse(readFileSync(PREFS, 'utf8')) } catch { return {} } })() }
prefs.mini = cleanMini(prefs.mini)
const savePrefs = () => { try { writeFileSync(PREFS, JSON.stringify(prefs)) } catch { /* read-only profile */ } }

const bridge = createBridge({ app: process.env.HIBIQ_BRIDGE_APP || '', idleStopMs: 5000 })
let main = null
let quitting = false
let mini = null
let tray = null
let awakeId = null
let styles = { list: [], current: '' }
const extra = new Map() // displayId -> window

const isOurs = (url) => url === ORIGIN || url.startsWith(ORIGIN + '/')
const fromApp = (e) => isOurs(e.senderFrame?.url ?? '')

function baseWindow(opts) {
  const w = new BrowserWindow({
    backgroundColor: '#07060a',
    show: false,
    icon: ICON,
    ...opts,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, ...opts.webPreferences },
  })
  // keep our window titles (the page <title> would overwrite them)
  if (opts.title) w.on('page-title-updated', (e) => e.preventDefault())
  // never navigate away from the app or open other windows
  w.webContents.on('will-navigate', (e, url) => { if (!isOurs(url)) e.preventDefault() })
  // only the local browser version may open, and it opens in the real browser
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^http:\/\/127\.0\.0\.1:\d+\//.test(url)) void shell.openExternal(url)
    // listen-together links: open the room's song in the user's own Spotify app or YouTube (Music)
    else if (/^spotify:search:[^\s]{1,300}$/.test(url) || /^https:\/\/(music|www)\.youtube\.com\/(search|results)\?/.test(url)) void shell.openExternal(url)
    // the Drive style's credit links to Drive & Listen
    else if (url === 'https://driveandlisten.app/' || url === 'https://driveandlisten.app') void shell.openExternal(url)
    // Car edit's credit opens the creator's own video
    else if (/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(url)) void shell.openExternal(url)
    // Still's photo credits open the photo's page
    else if (/^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^\s]{1,300}$/.test(url)) void shell.openExternal(url)
    // the search sheet's how-to link for creating a free YouTube API key
    else if (url === 'https://console.cloud.google.com/apis/library/youtube.googleapis.com') void shell.openExternal(url)
    return { action: 'deny' }
  })
  recover(w)
  return w
}

/**
 * Waiting in the tray, the graphics process would still hold hundreds of megabytes from the last
 * style. Starting again straight into the tray (no window) drops all of it.
 */
function lean() {
  if (process.env.HIBIQ_DEV_URL || mini || main) return
  quitting = true
  bridge.stop()
  app.relaunch({ args: [...process.argv.slice(1).filter((a) => a !== '--tray'), '--tray'] })
  app.exit(0)
}

/** A window whose page crashed or hung comes back by itself; three times in a minute and we say so. */
function recover(w) {
  const times = []
  w.webContents.on('render-process-gone', (_e, d) => {
    log('error', `page gone: ${d.reason} (${d.exitCode})`)
    if (d.reason === 'clean-exit' || w.isDestroyed()) return
    const now = Date.now()
    times.push(now)
    if (times.filter((t) => now - t < 60_000).length <= 3) return void setTimeout(() => !w.isDestroyed() && w.webContents.reload(), 400)
    void dialog.showMessageBox(w, { type: 'warning', title: 'HibiQ', message: 'HibiQ keeps stopping', detail: 'Try another style, or restart HibiQ. You can save a log from the tray icon to share with support.', buttons: ['Try again', 'Quit'], cancelId: 0 }).then((r) => (r.response ? app.quit() : !w.isDestroyed() && w.webContents.reload()))
  })
  w.webContents.on('did-fail-load', (_e, code, desc, _url, main) => main && code !== -3 && log('error', `load failed: ${code} ${desc}`))
  w.on('unresponsive', () => log('warn', 'window not responding'))
}

/** System audio for the beat: answer the page's getDisplayMedia with the screen plus WASAPI loopback, no picker. */
function startSystemAudio(win) {
  win.webContents.executeJavaScript('window.__hibiqStartSystemAudio && window.__hibiqStartSystemAudio()', true).catch(() => {})
}

function createMain() {
  main = baseWindow({
    width: 1280, height: 800, minWidth: 420, minHeight: 300, title: 'HibiQ',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#f3ece2', height: 36 },
  })
  main.loadURL(pageUrl())
  main.once('ready-to-show', () => main?.show())
  main.webContents.on('did-finish-load', () => startSystemAudio(main))
  main.on('closed', () => {
    main = null
    if (mini) mini.close()
    for (const w of extra.values()) w.close()
    // the page is gone (and its memory with it); HibiQ waits in the tray
    if (!prefs.closeToTray || quitting) return app.quit()
    if (!prefs.trayNote) {
      prefs.trayNote = true
      savePrefs()
      tray?.displayBalloon?.({ title: 'HibiQ is in the tray', content: 'Click its icon to open it again. Right-click it to quit.' })
      return setTimeout(lean, 8000) // once the note has been read
    }
    setTimeout(lean, 300)
  })
}

/** shell prefs the page may change; anything else in a patch is ignored */
function cleanMini(m, base = MINI_DEFAULT) {
  const o = m && typeof m === 'object' ? m : {}
  return {
    size: Object.hasOwn(MINI_SIZES, o.size) ? o.size : base.size,
    opacity: typeof o.opacity === 'number' && Number.isFinite(o.opacity) ? Math.min(1, Math.max(0.3, o.opacity)) : base.opacity,
    snap: typeof o.snap === 'boolean' ? o.snap : base.snap,
  }
}
const areas = () => screen.getAllDisplays().map((d) => d.workArea)
const publicPrefs = () => ({ hotkeys: prefs.hotkeys, mini: prefs.mini, miniPinned: prefs.miniPinned !== false, hotkeyList: hotkeyStatus() })
function broadcastPrefs() {
  const p = publicPrefs()
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('shell:prefs', p)
}

function createMini() {
  const wa = screen.getPrimaryDisplay().workArea
  const size = MINI_SIZES[prefs.mini.size]
  const saved = prefs.miniBounds
  // the saved spot if it is still on a screen, else the primary display's bottom right
  const visible = saved && areas().some((a) => saved.x < a.x + a.width && saved.x + size.width > a.x && saved.y < a.y + a.height && saved.y + size.height > a.y)
  const b = visible
    ? resizeAnchored({ x: saved.x, y: saved.y, width: saved.width ?? size.width, height: saved.height ?? size.height }, size, areas())
    : { ...size, x: wa.x + wa.width - size.width - 20, y: wa.y + wa.height - size.height - 20 }
  mini = baseWindow({ ...b, frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: false, backgroundColor: '#00000000', title: 'HibiQ mini', webPreferences: { backgroundThrottling: false } })
  mini.setAlwaysOnTop(prefs.miniPinned !== false, 'floating')
  mini.loadURL(pageUrl('', '#mini'))
  mini.once('ready-to-show', () => mini.showInactive())
  // dropped near a screen corner: tuck it into that corner (on whichever display it is on)
  mini.on('moved', () => {
    const cur = mini.getBounds()
    const snapped = prefs.mini.snap ? snapToCorner(cur, areas()) : null
    if (snapped && (snapped.x !== cur.x || snapped.y !== cur.y)) mini.setBounds(snapped)
    prefs.miniBounds = snapped ?? cur
    savePrefs()
  })
  mini.on('closed', () => { mini = null; clearInterval(miniHover); buildTray() })
  watchMiniHover()
}

function toggleMini(force) {
  const want = force ?? !mini
  if (want && !mini) {
    createMini()
    main?.minimize()
  } else if (!want && mini) {
    mini.close()
  }
  buildTray()
}

/**
 * Windows gives a drag region no mouse events, so the capsule can't see the pointer itself. While
 * the mini window is open, check where the pointer is a few times a second and tell it on change.
 */
let miniHover = 0
function watchMiniHover() {
  let was = false
  clearInterval(miniHover)
  miniHover = setInterval(() => {
    if (!mini || mini.isDestroyed()) return clearInterval(miniHover)
    const p = screen.getCursorScreenPoint(), b = mini.getBounds()
    const on = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height
    if (on !== was) mini.webContents.send('shell', { type: 'hover', on: (was = on) })
  }, 150)
}

function setMiniSize(size) {
  if (!mini) return
  const b = resizeAnchored(mini.getBounds(), MINI_SIZES[size], areas())
  mini.setBounds(b)
  prefs.miniBounds = b
}

/* ---------- system-wide shortcuts (work while HibiQ is in the background or the tray) ---------- */
// Ctrl+Alt combos rarely clash; the hardware media keys stay with the user's player.
const HOTKEYS = [
  { id: 'show', label: 'Show or hide HibiQ', accel: 'CommandOrControl+Alt+G', run: () => toggleMain() },
  { id: 'mini', label: 'Mini player', accel: 'CommandOrControl+Alt+M', run: () => toggleMini() },
  { id: 'earlier', label: 'Lyrics earlier 50 ms', accel: 'CommandOrControl+Alt+[', run: () => sendShell({ type: 'offset', delta: -50 }) },
  { id: 'later', label: 'Lyrics later 50 ms', accel: 'CommandOrControl+Alt+]', run: () => sendShell({ type: 'offset', delta: 50 }) },
  { id: 'recheck', label: 'Re-check cover and lyrics', accel: 'CommandOrControl+Alt+L', run: () => sendShell({ type: 'recheck' }) },
]
const hotkeyOk = new Map() // id -> registered
function applyHotkeys() {
  for (const h of HOTKEYS) if (hotkeyOk.get(h.id)) globalShortcut.unregister(h.accel)
  hotkeyOk.clear()
  if (!prefs.hotkeys) return
  for (const h of HOTKEYS) {
    let ok = false
    try { ok = globalShortcut.register(h.accel, h.run) } catch { ok = false }
    hotkeyOk.set(h.id, ok)
    if (!ok) log('warn', `shortcut ${h.accel} is taken by another app`)
  }
}
const hotkeyStatus = () => HOTKEYS.map((h) => ({ id: h.id, label: h.label, accel: h.accel, ok: prefs.hotkeys ? !!hotkeyOk.get(h.id) : false }))

function toggleMain() {
  if (main && main.isVisible() && !main.isMinimized() && main.isFocused()) main.hide()
  else showMain()
}

function openOnAllDisplays() {
  const mainDisplay = main ? screen.getDisplayMatching(main.getBounds()).id : screen.getPrimaryDisplay().id
  for (const d of screen.getAllDisplays()) {
    if (d.id === mainDisplay || extra.has(d.id)) continue
    const w = baseWindow({ ...d.bounds, frame: false, fullscreen: true, title: `HibiQ (display ${d.id})` })
    w.loadURL(pageUrl(`?display=${d.id}`))
    w.once('ready-to-show', () => w.show())
    w.on('closed', () => { extra.delete(d.id); buildTray() })
    extra.set(d.id, w)
  }
  buildTray()
}

function setKeepAwake(on) {
  if (on && awakeId === null) awakeId = powerSaveBlocker.start('prevent-display-sleep')
  if (!on && awakeId !== null) { powerSaveBlocker.stop(awakeId); awakeId = null }
  prefs.keepAwake = on
  savePrefs()
}

function showMain() {
  if (!main) return createMain()
  if (main.isMinimized()) main.restore()
  main.show()
  main.focus()
}

function trayIcon() {
  // tray.png plus tray@2x.png: Electron picks the sharper one on high-DPI screens
  const img = nativeImage.createFromPath(TRAY)
  return img.isEmpty() ? nativeImage.createEmpty() : img
}

function sendShell(msg) {
  for (const w of [main, ...extra.values()]) w?.webContents.send('shell', msg)
}

function buildTray() {
  if (!tray) {
    tray = new Tray(trayIcon())
    tray.setToolTip('HibiQ')
    tray.on('click', showMain)
  }
  const login = app.getLoginItemSettings({ args: ['--tray'] }).openAtLogin
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show HibiQ', click: showMain },
    { label: 'Mini player', type: 'checkbox', checked: !!mini, click: () => toggleMini() },
    {
      label: 'Style',
      submenu: styles.list.length
        ? styles.list.map((s) => ({ label: s.name, type: 'radio', checked: s.id === styles.current, click: () => sendShell({ type: 'style', id: s.id }) }))
        : [{ label: 'Open HibiQ to load styles', enabled: false }],
    },
    {
      label: 'Lyrics timing',
      submenu: [
        { label: 'Earlier 50 ms', click: () => sendShell({ type: 'offset', delta: -50 }) },
        { label: 'Later 50 ms', click: () => sendShell({ type: 'offset', delta: 50 }) },
        { label: 'Reset for this song', click: () => sendShell({ type: 'offset', delta: 0 }) },
      ],
    },
    { label: 'Open on all displays', enabled: screen.getAllDisplays().length > 1, click: openOnAllDisplays },
    { type: 'separator' },
    { label: 'Keep screen awake', type: 'checkbox', checked: awakeId !== null, click: (i) => setKeepAwake(i.checked) },
    { label: 'Launch at startup', type: 'checkbox', checked: login, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked, args: ['--tray'] }) },
    { label: 'Keep running in the tray', type: 'checkbox', checked: prefs.closeToTray, click: (i) => { prefs.closeToTray = i.checked; savePrefs() } },
    { type: 'separator' },
    ...(updatesReady() ? [{ label: 'Check for updates', click: () => void checkForUpdates(true) }] : []),
    { label: 'Save log…', click: saveLog },
    { label: `HibiQ ${app.getVersion()}`, enabled: false },
    { label: 'Quit HibiQ', click: () => app.quit() },
  ]))
}

async function saveLog() {
  const r = await dialog.showSaveDialog({ title: 'Save log', defaultPath: path.join(app.getPath('documents'), 'hibiq-log.txt') })
  if (r.canceled || !r.filePath) return
  try {
    if (existsSync(logFile())) copyFileSync(logFile(), r.filePath)
    else writeFileSync(r.filePath, 'Nothing has been logged.\n')
  } catch {
    void dialog.showMessageBox({ type: 'warning', title: 'HibiQ', message: 'Could not save the log there', detail: 'Choose another folder and try again.' })
  }
}

// ---------- IPC ----------
let logged = 0
ipcMain.on('log', (e, m) => { if (fromApp(e) && logged++ < 200) log('page', m) })
const subs = new Map() // webContents id -> unsubscribe
ipcMain.on('np:subscribe', (e) => {
  if (!fromApp(e) || subs.has(e.sender.id)) return
  const wc = e.sender
  const off = bridge.subscribe((line) => { if (!wc.isDestroyed()) wc.send('np', line) })
  subs.set(wc.id, off)
  wc.once('destroyed', () => { off(); subs.delete(wc.id) })
})
ipcMain.on('np:unsubscribe', (e) => { subs.get(e.sender.id)?.(); subs.delete(e.sender.id) })
ipcMain.handle('np:cmd', (e, c) => (fromApp(e) ? bridge.command(c) : false))
ipcMain.on('win:mini', (e, on) => { if (fromApp(e)) toggleMini(typeof on === 'boolean' ? on : undefined) })
// the mini player stays above other windows unless the owner unpins it
ipcMain.on('win:mini-pin', (e, on) => {
  if (!fromApp(e)) return
  prefs.miniPinned = !!on
  savePrefs()
  mini?.setAlwaysOnTop(!!on, 'floating')
})
ipcMain.on('win:expand', (e) => {
  if (!fromApp(e)) return
  toggleMini(false)
  showMain()
})
// keyless YouTube search: YouTube Music's own web search (InnerTube). Search only, never audio; spaced out and backed off.
const ytm = { last: 0, fails: 0, until: 0 }
ipcMain.handle('ytm:search', async (e, q, params) => {
  if (!fromApp(e) || typeof q !== 'string' || !q.trim() || Date.now() < ytm.until) return null
  const wait = ytm.last + 250 - Date.now()
  ytm.last = Math.max(Date.now(), ytm.last + 250)
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  try {
    const r = await net.fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241211.01.00', hl: 'en', gl: 'US' } }, query: q.trim().slice(0, 200), ...(typeof params === 'string' && /^[\w%=-]{4,80}$/.test(params) ? { params } : {}) }),
      signal: AbortSignal.timeout(7000),
    })
    if (!r.ok) throw new Error(String(r.status))
    ytm.fails = 0
    return await r.json()
  } catch (err) {
    ytm.fails++
    ytm.until = Date.now() + Math.min(600_000, 15_000 * 2 ** (ytm.fails - 1))
    log(`ytm search failed: ${err?.message ?? err}`)
    return null
  }
})
// optional YouTube account link (the owner's own OAuth client ID; see ytoauth.mjs)
ipcMain.handle('yt:link', (e, o) => (fromApp(e) ? linkYouTube(o ?? {}, (u) => shell.openExternal(u)) : null))
ipcMain.handle('yt:refresh', (e, o) => (fromApp(e) ? refreshYouTube(o ?? {}) : null))
ipcMain.handle('shell:prefs', (e) => (fromApp(e) ? publicPrefs() : null))
ipcMain.handle('shell:setPrefs', (e, patch) => {
  if (!fromApp(e) || !patch || typeof patch !== 'object') return null
  if (typeof patch.hotkeys === 'boolean' && patch.hotkeys !== prefs.hotkeys) {
    prefs.hotkeys = patch.hotkeys
    applyHotkeys()
  }
  if (patch.mini && typeof patch.mini === 'object') {
    const next = cleanMini(patch.mini, prefs.mini)
    if (next.size !== prefs.mini.size) setMiniSize(next.size)
    prefs.mini = next
  }
  savePrefs()
  broadcastPrefs()
  return publicPrefs()
})

// Export settings and Save lyrics: the page hands over text, the user picks where it goes
const FILE_KINDS = { json: { name: 'HibiQ settings', extensions: ['json'] }, lrc: { name: 'Lyrics', extensions: ['lrc'] } }
const safeName = (n, ext) => (String(n ?? '').replace(new RegExp('\\.' + ext + '$', 'i'), '').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').trim().slice(0, 120) || 'glow') + '.' + ext
ipcMain.handle('file:save', async (e, o) => {
  if (!fromApp(e) || !o || !Object.hasOwn(FILE_KINDS, o.kind) || typeof o.text !== 'string' || o.text.length > 5_000_000) return { ok: false, error: 'bad request' }
  const kind = FILE_KINDS[o.kind]
  const name = safeName(o.name, kind.extensions[0])
  let file = process.env.HIBIQ_TEST_SAVE_DIR ? path.join(process.env.HIBIQ_TEST_SAVE_DIR, name) : null
  if (!file) {
    const w = BrowserWindow.fromWebContents(e.sender)
    const r = await dialog.showSaveDialog(w, { title: o.kind === 'lrc' ? 'Save lyrics' : 'Export settings', defaultPath: path.join(app.getPath('documents'), name), filters: [kind] })
    if (r.canceled || !r.filePath) return { ok: false, canceled: true }
    file = r.filePath
  }
  try {
    writeFileSync(file, o.text, 'utf8')
    return { ok: true, name: path.basename(file) }
  } catch {
    return { ok: false, error: 'Could not save there. Choose another folder.' }
  }
})
ipcMain.handle('file:open', async (e, o) => {
  if (!fromApp(e) || !o || o.kind !== 'json') return { ok: false, error: 'bad request' }
  let file = process.env.HIBIQ_TEST_OPEN_FILE || null
  if (!file) {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Import settings', properties: ['openFile'], filters: [FILE_KINDS.json] })
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true }
    file = r.filePaths[0]
  }
  try {
    if (statSync(file).size > 2_000_000) return { ok: false, error: 'That file is too big to be HibiQ settings.' }
    return { ok: true, text: readFileSync(file, 'utf8') }
  } catch {
    return { ok: false, error: 'Could not read that file.' }
  }
})
ipcMain.on('shell:styles', (e, s) => {
  if (!fromApp(e) || !s || !Array.isArray(s.list)) return
  styles = { list: s.list.slice(0, 40).map((x) => ({ id: String(x.id), name: String(x.name) })), current: String(s.current) }
  buildTray()
})

app.on('second-instance', showMain)
app.on('window-all-closed', () => { if (!prefs.closeToTray || !tray) app.quit() })

// automix starts its next song a while after the click that armed it; let it play with sound
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

// Only HibiQ's own code runs, plus the players it embeds (YouTube, Spotify) and Deezer's artwork
// lookup, which answers as a script. Pictures and radio streams come from many hosts, so those stay
// open to any https address; scripts and frames don't.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://www.youtube.com https://s.ytimg.com https://sdk.scdn.co https://api.deezer.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob: https: wss:",
  "frame-src https://www.youtube.com https://www.youtube-nocookie.com https://sdk.scdn.co",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

process.on('uncaughtException', (e) => log('error', `main: ${e?.stack ?? e}`))
process.on('unhandledRejection', (e) => log('error', `main promise: ${e?.stack ?? e}`))
app.on('child-process-gone', (_e, d) => d.reason !== 'clean-exit' && log('error', `${d.type} gone: ${d.reason} (${d.exitCode})`))

app.whenReady().then(() => {
  // sound capture, and a folder the user picked, for HibiQ's own pages; nothing for anyone else
  const ALLOW = new Set(['media', 'display-capture', 'fileSystem', 'fullscreen', 'clipboard-sanitized-write', 'speaker-selection', 'geolocation'])
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, d) => cb(ALLOW.has(perm) && isOurs(d.requestingUrl ?? wc?.getURL() ?? '')))
  session.defaultSession.setPermissionCheckHandler((_wc, perm, origin) => (perm === 'fullscreen') || (ALLOW.has(perm) && isOurs(String(origin).replace(/\/$/, ''))))
  protocol.handle('hibiq', (req) => {
    const u = new URL(req.url)
    let p = decodeURIComponent(u.pathname)
    if (p === '/' || !path.extname(p)) p = '/index.html'
    const file = path.normalize(path.join(DIST, p))
    if (!file.startsWith(path.normalize(DIST))) return new Response('forbidden', { status: 403 })
    return net.fetch(pathToFileURL(file).toString()).then((r) => {
      const h = new Headers(r.headers)
      h.set('Content-Security-Policy', CSP)
      h.set('X-Content-Type-Options', 'nosniff')
      return new Response(r.body, { status: r.status, headers: h })
    }).catch(() => new Response('not found', { status: 404 }))
  })
  // YouTube's embedded player refuses pages with no HTTP referrer (error 153), and hibiq:// pages
  // send none. YouTube's guidance for players inside apps is to identify the app as the referrer,
  // so embed requests (Drive's city drives, Automix's decks) carry HibiQ's app id. Nothing else does.
  // MusicBrainz asks clients to identify themselves; artwork lookups send a generic app id (no personal details).
  // One listener only: Electron keeps a single onBeforeSendHeaders per session.
  const embeds = ['https://www.youtube.com/embed/*', 'https://www.youtube-nocookie.com/embed/*']
  const artHosts = ['https://musicbrainz.org/*', 'https://coverartarchive.org/*']
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [...embeds, ...artHosts] }, (d, cb) => {
    if (/^https:\/\/(musicbrainz|coverartarchive)\.org\//.test(d.url)) d.requestHeaders['User-Agent'] = `HibiQ/${app.getVersion()} (desktop lyrics app)`
    else if (!d.requestHeaders.Referer) d.requestHeaders.Referer = 'https://app.hibiq.electron/'
    cb({ requestHeaders: d.requestHeaders })
  })
  session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((s) => cb({ video: s[0], audio: 'loopback' })).catch(() => cb({}))
  })
  log('info', `start ${app.getVersion()} ${process.platform} ${process.getSystemVersion()}`)
  if (!process.argv.includes('--tray')) createMain()
  buildTray()
  applyHotkeys()
  setTimeout(() => void checkForUpdates(), 20_000)
  if (prefs.keepAwake) setKeepAwake(true)
  screen.on('display-added', buildTray)
  screen.on('display-removed', (_e, d) => { extra.get(d.id)?.close(); buildTray() })
  // camera-aware glow: re-read the hardware whenever displays change, then tell every window
  void probeMacScreens().then(pushDisplays)
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => void probeMacScreens().then(pushDisplays))
})

// each window learns which display it is on (and whether that display has a notch or a built-in camera)
function pushDisplays() {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('display', infoForWindow(w))
}
app.on('browser-window-created', (_e, w) => {
  let t = 0
  const later = () => { clearTimeout(t); t = setTimeout(() => !w.isDestroyed() && w.webContents.send('display', infoForWindow(w)), 150) }
  w.on('move', later)
  w.on('resize', later)
  w.on('enter-full-screen', later)
  w.on('leave-full-screen', later)
})
ipcMain.handle('display:info', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender)
  return w && fromApp(e) ? infoForWindow(w) : null
})

app.on('before-quit', () => { quitting = true; bridge.stop() })
app.on('will-quit', () => globalShortcut.unregisterAll())
