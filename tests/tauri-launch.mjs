// Launch helper for the Tauri build in tests: a throwaway data folder, detached from the real
// player, muted, never touching the installed HibiQ or its profile. Drives the WebView2 pages over
// the remote debugging port with Playwright.
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

/**
 * Runs in the page: the beat feed gets a generated pulse (120 a minute) in place of the PC's sound, so
 * a test never captures what the owner is listening to. Set HIBIQ_TEST_REAL_LOOPBACK=1 to use the real one.
 */
function fakeLoopback() {
  const md = navigator.mediaDevices
  if (!md || window.__fakeLoopback) return
  window.__fakeLoopback = true
  const start = async () => {
    const ctx = new AudioContext({ sampleRate: 24000 }), o = ctx.createOscillator(), g = ctx.createGain(), out = ctx.createMediaStreamDestination()
    o.frequency.value = 70; g.gain.value = 0
    for (let i = 0; i < 2400; i++) { const t = ctx.currentTime + i / 2; g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.01, t + 0.3) }
    o.connect(g).connect(out); o.start()
    const track = out.stream.getAudioTracks()[0], stop = track.stop.bind(track)
    track.stop = () => { stop(); void ctx.close().catch(() => {}) }
    return out.stream
  }
  Object.defineProperty(md, 'getDisplayMedia', { configurable: true, get: () => start, set() {} })
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * @param {string} exe
 * @param {{ dataDir?: string, migrateFrom?: string, port?: number, env?: Record<string,string>, args?: string[] }} o
 */
export async function launch(exe, o = {}) {
  // never the owner's installed copy or its data, and never anything that could reach it
  if (/AppData[\\/]Local[\\/]HibiQ/i.test(exe)) throw new Error('refusing to launch the installed HibiQ: ' + exe)
  const dataDir = o.dataDir ?? mkdtempSync(join(tmpdir(), 'hibiq-tauri-'))
  if (/app\.(glowlyrics|hibiq)\.desktop/i.test(dataDir) || o.env?.HIBIQ_DATA_DIR !== undefined) throw new Error('refusing a data folder that is not a test folder')
  // parallel workers each set their own HIBIQ_TEST_PORT_BASE (e.g. 9300, 9400, ...) so ports never collide
  const base = Number(process.env.HIBIQ_TEST_PORT_BASE) || 9300
  const port = o.port ?? base + Math.floor(Math.random() * (process.env.HIBIQ_TEST_PORT_BASE ? 100 : 500))
  const child = spawn(exe, o.args ?? [], {
    stdio: 'ignore',
    env: {
      ...process.env,
      HIBIQ_DATA_DIR: dataDir,
      HIBIQ_BRIDGE_APP: 'no-such-player',
      // with HIBIQ_DATA_DIR set the single-instance plugin is not loaded, so a test never forwards
      // to the owner's running HibiQ. Hotkeys are not registered at all ("none", honoured only because
      // HIBIQ_DATA_DIR is set); a test of the hotkeys passes HIBIQ_TEST_HOTKEY_MODS in o.env.
      HIBIQ_TEST_HOTKEY_MODS: 'none',
      // never the owner's real Electron profile: an empty folder unless a test passes a copy
      HIBIQ_MIGRATE_FROM: o.migrateFrom ?? join(dataDir, 'no-electron-profile'),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --mute-audio --autoplay-policy=no-user-gesture-required`,
      ...o.env,
    },
  })
  let browser = null
  for (let i = 0; i < 100 && !browser; i++) {
    await sleep(300)
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null)
  }
  if (!browser) throw new Error('no WebView2 debugging port')
  // finds the page whose url matches; on a loaded machine the page can still read about:blank for a
  // while, so it keeps looking, and tries again (3 rounds) before it gives up
  const faked = new WeakSet()
  const page = async (pred, ms = 20000) => {
    let seen = ''
    for (let round = 0; round < 3; round++) {
      const end = Date.now() + ms
      while (Date.now() < end) {
        for (const c of browser.contexts()) for (const p of c.pages()) if (pred(p.url())) {
          if (process.env.HIBIQ_TEST_REAL_LOOPBACK !== '1' && !faked.has(p)) {
            faked.add(p)
            await p.addInitScript(fakeLoopback)
            await p.evaluate(fakeLoopback).catch(() => {})
          }
          // the first-run welcome (3.16) is for people; a test that wants it passes { welcome: true }
          if (!o.welcome) await p.evaluate(() => localStorage.setItem('hibiq.welcomed', '1')).catch(() => {})
          return p
        }
        await sleep(200)
      }
      seen = browser.contexts().flatMap((c) => c.pages().map((p) => p.url())).join(' ')
      await sleep(1000)
    }
    throw new Error('page not found: ' + seen)
  }
  const close = async () => {
    await browser.close().catch(() => {})
    child.kill()
    await sleep(800)
  }
  return { child, browser, page, close, dataDir, port }
}
