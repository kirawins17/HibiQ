// A small local log, for when something goes wrong. It never leaves the computer unless the user
// exports it. No song titles, no file names: only what the app itself did and any error text.
import { app } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import path from 'node:path'

export const logFile = () => path.join(app.getPath('userData'), 'logs', 'hibiq.log')
const MAX = 512 * 1024

/** user folder names are personal: keep them out of the log */
export const scrub = (s) => String(s).replace(/([A-Z]:[\\/]Users[\\/]|\/(?:Users|home)\/)[^\\/\s"']+/gi, '$1~').slice(0, 2000)

export function log(level, msg) {
  try {
    const LOG_FILE = logFile()
    mkdirSync(path.dirname(LOG_FILE), { recursive: true })
    if (existsSync(LOG_FILE) && statSync(LOG_FILE).size > MAX) renameSync(LOG_FILE, LOG_FILE + '.1')
    appendFileSync(LOG_FILE, `${new Date().toISOString()} ${level} ${scrub(msg)}\n`)
  } catch {
    /* a full or read-only disk must not take the app down */
  }
}
