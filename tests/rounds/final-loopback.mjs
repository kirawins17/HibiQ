import { demo } from '../_demo.mjs'
﻿import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
for (let i = 0; i < 3; i++) {
  const a = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-lb-')) })
  try {
    const w = await a.page(isMain)
    await demo(w).waitFor({ state: 'visible', timeout: 60000 })
    await sleep(15000)
    const idle = await w.evaluate(() => window.__hibiqLoopbackChunks ?? 0)
    await demo(w).click()
    await sleep(15000)
    const play = await w.evaluate(() => window.__hibiqLoopbackChunks ?? 0)
    console.log(JSON.stringify({ run: i + 1, idle, playing: play }))
  } finally { await a.close().catch(() => {}) }
}
