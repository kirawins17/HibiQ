// Shared manager for the PowerShell media bridge. Used by the Vite plugin (browser) and by the
// Electron main process. It owns one child process, fans its JSON lines out to listeners, and
// validates commands against a fixed allowlist before they reach the bridge's stdin.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// PowerShell can't read inside the packaged archive, so the installer unpacks this one file
const SCRIPT = fileURLToPath(new URL('./smtc-bridge.ps1', import.meta.url)).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')

/** Command validation: only these verbs and argument shapes ever reach PowerShell. */
export function sanitizeCommand(c) {
  if (!c || typeof c !== 'object') return null
  switch (c.cmd) {
    case 'play':
    case 'pause':
    case 'toggle':
    case 'next':
    case 'prev':
    case 'hush': // fade out and pause every other player
    case 'repick': // follow the next app that is playing
      return { cmd: c.cmd }
    case 'seek': {
      const ms = Number(c.ms)
      return Number.isFinite(ms) && ms >= 0 && ms < 24 * 3600_000 ? { cmd: 'seek', ms: Math.round(ms) } : null
    }
    case 'volume': {
      const v = Number(c.value)
      return Number.isFinite(v) ? { cmd: 'volume', value: Math.max(0, Math.min(1, v)) } : null
    }
    case 'mute':
    case 'shuffle':
      return typeof c.on === 'boolean' ? { cmd: c.cmd, on: c.on } : null
    case 'repeat':
      return ['none', 'track', 'list'].includes(c.mode) ? { cmd: 'repeat', mode: c.mode } : null
    default:
      return null
  }
}

export function createBridge({ app = '', idleStopMs = 20_000 } = {}) {
  const listeners = new Set()
  let child = null
  let last = null
  let stopTimer = null
  let restartTimer = null

  const emit = (line) => {
    if (!line.startsWith('{')) return
    if (!line.startsWith('{"ack"')) last = line
    for (const fn of listeners) fn(line)
  }

  const start = () => {
    if (child || process.platform !== 'win32') return
    child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-App', app], { windowsHide: true })
    let buf = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      buf += chunk
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        emit(buf.slice(0, i).trim())
        buf = buf.slice(i + 1)
      }
    })
    child.stderr.on('data', (d) => emit(JSON.stringify({ ok: false, error: String(d).trim().slice(0, 300) })))
    child.on('exit', () => {
      child = null
      if (listeners.size) restartTimer = setTimeout(start, 2000) // crashed while in use
    })
  }

  const stop = () => {
    clearTimeout(restartTimer)
    if (child) {
      child.stdin.end()
      child.kill()
      child = null
    }
    last = null
  }

  return {
    supported: process.platform === 'win32',
    /** Subscribe; starts the bridge. Returns an unsubscribe function. */
    subscribe(fn) {
      listeners.add(fn)
      clearTimeout(stopTimer)
      if (last) fn(last)
      start()
      return () => {
        listeners.delete(fn)
        if (!listeners.size) stopTimer = setTimeout(stop, idleStopMs)
      }
    },
    /** Validate and forward a command. Returns false when rejected. */
    command(raw) {
      const c = sanitizeCommand(raw)
      if (!c || !child) return false
      child.stdin.write(JSON.stringify(c) + '\n')
      return true
    },
    stop,
  }
}
