// Screenshot styles in the built app: STYLES=a,b OUT=dir WAIT=ms
import { demo } from './_demo.mjs'
import { _electron as electron } from '@playwright/test'
const app = await electron.launch({ args: ['.', '--mute-audio', `--user-data-dir=${process.env.TEMP}/hibiq-perf-profile`], env: { ...process.env, HIBIQ_DEV_URL: '' } })
const win = await app.firstWindow()
const errs = []
win.on('pageerror', (e) => errs.push(e.message)); win.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 0, y: 0, width: 1600, height: 900 }))
await win.waitForTimeout(2500)
await demo(win).click()
if (process.env.OFFLINE) await win.context().setOffline(true)
for (const id of process.env.STYLES.split(',')) { await win.evaluate((i) => window.__hibiqSetStyle(i), id); await win.waitForTimeout(+(process.env.WAIT ?? 5000)); await win.screenshot({ path: `${process.env.OUT ?? 'reference/shots'}/${id}.png` }) }
console.log('errors', JSON.stringify([...new Set(errs)].slice(0, 12)))
await Promise.race([app.close(), new Promise((r) => setTimeout(r, 3000))]); process.exit(0)
