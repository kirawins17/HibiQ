// HibiQ desktop shell (Tauri): the same window.hibiq API the Electron preload exposed
// (src/core/bridge.ts HibiqShell), over Tauri commands and channels. Runs before the page's own
// scripts, in HibiQ's own top frame only. The Rust side fills in LABEL, MIGRATION, PACKS and PLAYER.
;(() => {
  if (window.top !== window || window.hibiq) return
  const LABEL = __HIBIQ_LABEL__
  const MIGRATION = __HIBIQ_MIGRATION__
  const PACKS = __HIBIQ_PACKS__
  const PLATFORM = __HIBIQ_PLATFORM__
  const PLAYER = __HIBIQ_PLAYER__ // a Mac: where the page that holds YouTube's player is (os/macos/player.rs)
  const T = () => window.__TAURI__.core
  const call = (cmd, args) => T().invoke(cmd, args)
  const fire = (cmd, args) => void call(cmd, args).catch(() => {})

  // one-time settings move from the Electron build, before the app reads localStorage
  if (MIGRATION) {
    try {
      if (!localStorage.getItem('__hibiq_migrated')) {
        for (const [k, v] of Object.entries(MIGRATION)) localStorage.setItem(k, v)
        localStorage.setItem('__hibiq_migrated', String(Date.now()))
      }
      setTimeout(() => fire('migration_done'), 0)
    } catch {
      /* storage full: try again next start */
    }
  }

  // shell -> page messages share one channel per page: shell, display, prefs
  const subs = { shell: new Set(), display: new Set(), prefs: new Set(), packs: new Set() }
  let events = null
  let npSeq = 0
  const on = (kind, cb) => {
    if (!events) {
      events = new (T().Channel)()
      events.onmessage = (m) => subs[m.kind]?.forEach((f) => { try { f(m.data) } catch (e) { console.error(e) } })
      fire('shell_events', { channel: events })
    }
    subs[kind].add(cb)
    return () => subs[kind].delete(cb)
  }

  window.hibiq = {
    shell: true,
    platform: PLATFORM,
    ...(PLAYER ? { player: PLAYER } : {}),
    // WebKit's page has no folder picker and no battery: the shell stands in (Chromium's page uses its own)
    ...(PLATFORM === 'darwin' ? {
      folderPick: (id) => call('folder_pick', { id }).catch(() => null),
      folderList: (id) => call('folder_list', { id }).catch(() => null),
      folderRead: (id, path) => call('folder_read', { id, path }),
      folderForget: (id) => fire('folder_forget', { id }),
      battery: () => call('battery').catch(() => null),
    } : {}),
    onNowPlaying(cb) {
      const ch = new (T().Channel)()
      let live = true
      // the shell keeps one listener per window, the newest: an older one must not unsubscribe it
      const mine = ++npSeq
      ch.onmessage = (line) => live && cb(line)
      fire('np_subscribe', { channel: ch })
      return () => {
        live = false
        if (mine === npSeq) fire('np_unsubscribe')
      }
    },
    command: (c) => call('np_cmd', { c }).catch(() => false),
    toggleMini: (on) => fire('win_mini', { on: typeof on === 'boolean' ? on : null }),
    expand: () => fire('win_expand'),
    pinMini: (on) => fire('win_mini_pin', { on: !!on }),
    ytmList: (id, more) => call('ytm_list', { id: String(id).slice(0, 70), more: more === undefined ? null : String(more).slice(0, 4000) }).catch(() => null),
    ytmRadio: (id) => call('ytm_radio', { id: String(id).slice(0, 11) }).catch(() => null),
    ytmSearch: (q, params) => call('ytm_search', { q: String(q).slice(0, 200), params: params === undefined ? null : String(params).slice(0, 80) }).catch(() => null),
    deezer: (path) => call('deezer', { path: String(path) }),
    ytLink: (o) => call('yt_link', { o: o ?? {} }).catch(() => null),
    ytRefresh: (o) => call('yt_refresh', { o: o ?? {} }).catch(() => null),
    publishStyles: (list, current) => fire('shell_styles', { list, current: String(current) }),
    log: (m) => fire('log_line', { m: String(m).slice(0, 2000) }),
    uninstall: (step) => call('uninstall', { step: String(step).slice(0, 8) }),
    ...(PLATFORM === 'darwin' ? {} : { webCache: (clear) => call('web_cache', { clear: !!clear }) }),
    logTail: (lines) => call('log_tail', { lines }),
    tidy: () => fire('win_ctl', { action: 'tidy' }),
    displayInfo: () => call('display_info').catch(() => null),
    onDisplay: (cb) => on('display', cb),
    shellPrefs: () => call('shell_prefs').catch(() => null),
    setShellPrefs: (patch) => call('shell_set_prefs', { patch }).catch(() => null),
    onShellPrefs: (cb) => on('prefs', cb),
    saveFile: (o) => call('file_save', { o }).catch(() => ({ ok: false, error: 'bad request' })),
    openFile: (o) => call('file_open', { o }).catch(() => ({ ok: false, error: 'bad request' })),
    onShell: (cb) => on('shell', cb),
    // Google Cast, for the listener's own files (src-tauri/src/cast.rs)
    castFind: () => call('cast_find').catch(() => []),
    castStart: async (id, bytes, o, cb) => {
      await call('cast_file', bytes)
      const ch = new (T().Channel)()
      ch.onmessage = cb
      await call('cast_start', { id, o, channel: ch })
    },
    // 3.9: what HibiQ plays now, live, to the speaker (its own sound, never a download)
    castLive: async (id, o, cb) => {
      const ch = new (T().Channel)()
      ch.onmessage = cb
      await call('cast_live', { id, o: { title: String(o.title ?? '').slice(0, 200), artist: String(o.artist ?? '').slice(0, 200), mute: !!o.mute }, channel: ch })
    },
    // resolves true when done, false when the PC could not be muted
    castPcMute: (on) => call('cast_pc_mute', { on: !!on }).catch(() => false),
    // Bass + space: every app's sound except HibiQ's own (audio::start_others). An empty chunk: it cannot
    othersSound: async (cb) => {
      const ch = new (T().Channel)()
      ch.onmessage = (buf) => cb(buf instanceof ArrayBuffer ? buf : new Uint8Array(buf).buffer)
      const id = await call('audio_start', { channel: ch, others: true })
      return () => fire('audio_stop', { id })
    },
    castCmd: (cmd, value) => fire('cast_cmd', { cmd, value: value ?? null }),
  }

  // System audio for the beat: WebView2 has no loopback capture, so getDisplayMedia answers with a
  // stream built from the shell's WASAPI loopback PCM (mono, 24 kHz), with no picker, like Electron.
  let md = navigator.mediaDevices
  // WebKit may leave it out of a signed app
  if (!md && PLATFORM === 'darwin') Object.defineProperty(navigator, 'mediaDevices', { value: (md = {}) })
  if (md) {
    const loopback = async (constraints) => {
      if (!constraints || !constraints.audio) throw new DOMException('No audio requested', 'NotSupportedError')
      const ctx = new AudioContext({ sampleRate: 24000, latencyHint: 'interactive' })
      await ctx.audioWorklet.addModule('/hibiq-pcm-worklet.js')
      const node = new AudioWorkletNode(ctx, 'hibiq-pcm', { numberOfInputs: 0, outputChannelCount: [1] })
      const dest = ctx.createMediaStreamDestination()
      node.connect(dest)
      if (ctx.state === 'suspended') void ctx.resume()
      const ch = new (T().Channel)()
      ch.onmessage = (buf) => {
        window.__hibiqLoopbackChunks = (window.__hibiqLoopbackChunks | 0) + 1
        const b = buf instanceof ArrayBuffer ? buf : new Uint8Array(buf).buffer
        node.port.postMessage(b, [b])
      }
      const id = await call('audio_start', { channel: ch })
      const track = dest.stream.getAudioTracks()[0]
      const stop = track.stop.bind(track)
      let stopped = false
      track.stop = () => {
        if (stopped) return
        stopped = true
        stop()
        fire('audio_stop', { id })
        void ctx.close()
      }
      return new MediaStream([track])
    }
    // WebKit may let go of this object between two uses, and a function set on it goes with it: then its own picker
    // ("Share a Window or Entire Screen") came up over the song. The class keeps it, and the object is held as well
    if (PLATFORM === 'darwin') {
      window.__hibiqMedia = md
      if (window.MediaDevices) Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', { value: loopback, configurable: true, writable: true })
    }
    md.getDisplayMedia = loopback
  }

  // style packages (src/state/packs.ts), in builds that leave styles out of the exe
  if (PACKS) window.hibiq.packs = {
    all: PACKS,
    get(id, cb) {
      const ch = new (T().Channel)()
      ch.onmessage = cb
      return call('pack_get', { id: String(id).slice(0, 40), channel: ch })
    },
    drop: (id) => call('pack_drop', { id: String(id).slice(0, 40) }),
    on: (cb) => on('packs', cb),
  }
  // the list above was fixed when the window opened; after a reload ask for today's
  const fresh = (tries) => {
    if (!window.__TAURI__?.core) return void (tries > 0 && setTimeout(() => fresh(tries - 1), 25))
    call('pack_state').then((all) => {
      if (!all || typeof all !== 'object') return
      window.hibiq.packs.all = all
      subs.packs.forEach((f) => { try { f(all) } catch (e) { console.error(e) } })
    }, () => {})
  }
  if (PACKS) fresh(80)

  // Electron's main process calls this after load; queue the call if the app hasn't defined it yet
  let startAudio = null
  let wantAudio = false
  Object.defineProperty(window, '__hibiqStartSystemAudio', {
    configurable: true,
    get: () => startAudio ?? (() => void (wantAudio = true)),
    set: (f) => {
      startAudio = f
      if (wantAudio && f) { wantAudio = false; f() }
    },
  })

  // Electron showed no browser menu on right click
  addEventListener('contextmenu', (e) => e.preventDefault())

  // CSS drag regions (-webkit-app-region) move the window, as in Electron
  const region = (el) => {
    for (; el && el.nodeType === 1; el = el.parentElement) {
      const css = getComputedStyle(el)
      const r = css.getPropertyValue('app-region') || css.getPropertyValue('-webkit-app-region') || css.getPropertyValue('--drag').trim()
      if (r === 'drag' || r === 'no-drag') return r
      if (el.matches('button, a, input, select, textarea, [role="button"], [role="slider"]')) return 'no-drag'
    }
    return null
  }
  addEventListener('mousedown', (e) => {
    if (e.button !== 0 || region(e.target) !== 'drag') return
    if (e.detail === 2 && LABEL === 'main') fire('win_ctl', { action: 'toggleMaximize' })
    else if (e.detail === 1) fire('win_ctl', { action: 'drag' })
  }, true)

  // the main window's caption buttons (Electron drew these with titleBarOverlay, symbols #f3ece2, 36 px).
  // A Mac has its own traffic lights over the page
  if (LABEL !== 'main' || PLATFORM === 'darwin') return
  const css = `
#hibiq-caption{position:fixed;top:0;right:0;height:36px;display:flex;z-index:2147483646;-webkit-app-region:no-drag;app-region:no-drag}
#hibiq-caption button{all:unset;width:46px;height:36px;display:grid;place-items:center;color:#f3ece2;font:10px "Segoe Fluent Icons","Segoe MDL2 Assets";cursor:default}
#hibiq-caption button:hover{background:rgba(255,255,255,.1)}
#hibiq-caption button:active{background:rgba(255,255,255,.18)}
#hibiq-caption button.x:hover{background:#c42b1c;color:#fff}
#hibiq-caption button.x:active{background:#c42b1ccc}`
  const mount = () => {
    if (document.getElementById('hibiq-caption')) return
    const style = document.createElement('style')
    style.textContent = css
    const bar = document.createElement('div')
    bar.id = 'hibiq-caption'
    const btn = (glyph, label, action, cls = '') => {
      const b = document.createElement('button')
      b.textContent = glyph
      b.title = label
      b.setAttribute('aria-label', label)
      if (cls) b.className = cls
      b.addEventListener('click', () => fire('win_ctl', { action }))
      bar.append(b)
      return b
    }
    btn('', 'Minimize', 'minimize')
    const max = btn('', 'Maximize', 'toggleMaximize')
    btn('', 'Close', 'close', 'x')
    const sync = () => call('win_ctl', { action: 'isMaximized' }).then((m) => {
      max.textContent = m ? '' : ''
      max.title = m ? 'Restore' : 'Maximize'
    }).catch(() => {})
    addEventListener('resize', sync)
    sync()
    document.head.append(style)
    document.body.append(bar)
  }
  if (document.body) mount()
  else addEventListener('DOMContentLoaded', mount)
})()
