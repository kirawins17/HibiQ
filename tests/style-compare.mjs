// Screenshots every style in the Electron build and in the Tauri build, same silent demo song,
// throwaway profiles, muted, detached from the real player. Never touches the installed HibiQ.
//   node tests/style-compare.mjs electron|tauri [outDir]
import { demo } from './_demo.mjs'
import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'

const which = process.argv[2]
const out = join(process.argv[3] ?? 'reference/style-compare', which)
mkdirSync(out, { recursive: true })

let w, done
if (which === 'electron') {
  const app = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'hibiq-cmp-e-'))], env: { ...process.env, HIBIQ_BRIDGE_APP: 'no-such-player' } })
  w = await app.firstWindow()
  done = () => app.close()
} else {
  const app = await launch(process.argv[4] ?? 'src-tauri/target/release/hibiq.exe')
  w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
  done = () => app.close()
}
await w.waitForLoadState('load')
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 }).catch(() => {})
await demo(w).click({ timeout: 30000 })
await sleep(4000)

const list = [...readFileSync('src/styles/index.ts', 'utf8').matchAll(/\{ id: '([a-z-]+)', group:/g)].map((m) => m[1])
for (const id of list) {
  await w.evaluate((id) => window.__hibiqSetStyle(id), id)
  await sleep(4500)
  await w.mouse.move(5, 400)
  await w.screenshot({ path: join(out, `${id}.png`) })
  console.log('shot', which, id)
}
await done()
