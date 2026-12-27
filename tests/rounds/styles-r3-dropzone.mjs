// Round 3: dropzone frame vs nav/bar. Usage: HIBIQ_TEST_PORT_BASE=9300 node tests/rounds/styles-r3-dropzone.mjs
import { demo } from '../_demo.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-r3d-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
await demo(w).click({ timeout: 30000 })
await sleep(2500)
await w.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.mp3', { type: 'audio/mpeg' })); window.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })) })
await sleep(600)
const r = await w.evaluate(() => { const e = document.querySelector('.dropzone'); if (!e) return null; const b = e.getBoundingClientRect(); const n = document.querySelector('.dock-nav').getBoundingClientRect(); return { zone: [b.left, b.top, b.right, b.bottom].map(Math.round), nav: [n.left, n.top, n.right, n.bottom].map(Math.round), vw: innerWidth, vh: innerHeight } })
console.log(JSON.stringify(r))
await w.screenshot({ path: 'reference/3.9-rounds/round-3/styles/probe/dropzone-1280x800.png' })
await app.close()
