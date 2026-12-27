// Updates, only in an installed build that was packaged with an update address.
// Nothing is checked, downloaded or sent in any other build.
import { app, dialog } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { log } from './log.mjs'

export const updatesReady = () => app.isPackaged && existsSync(path.join(process.resourcesPath, 'app-update.yml'))
let updater = null
async function get() {
  if (updater) return updater
  const m = await import('electron-updater')
  updater = (m.default ?? m).autoUpdater
  updater.autoDownload = true
  updater.autoInstallOnAppQuit = true
  updater.logger = null
  updater.on('error', (e) => log('warn', `update: ${e?.message ?? e}`))
  updater.on('update-downloaded', async (i) => {
    const r = await dialog.showMessageBox({ type: 'info', title: 'HibiQ', message: `HibiQ ${i.version} is ready`, detail: 'Restart to update now, or it installs when you quit.', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1 })
    if (r.response === 0) updater.quitAndInstall()
  })
  return updater
}
export async function checkForUpdates(byHand = false) {
  if (!updatesReady()) return
  try {
    const r = await (await get()).checkForUpdates()
    if (byHand && !r?.isUpdateAvailable) void dialog.showMessageBox({ type: 'info', title: 'HibiQ', message: 'You have the latest version of HibiQ.' })
  } catch (e) {
    log('warn', `update check: ${e?.message ?? e}`)
    if (byHand) void dialog.showMessageBox({ type: 'info', title: 'HibiQ', message: 'Could not check for updates', detail: 'Check your connection and try again.' })
  }
}
