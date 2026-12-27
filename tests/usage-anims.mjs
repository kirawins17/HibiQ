// What keeps the screen redrawing in Karaoke: running CSS animations and who asks for frames.   node tests/usage-anims.mjs [exe]
import { demo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe')
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
await demo(w).click(); await sleep(2500); await w.evaluate((s) => window.__hibiqSetStyle(s), process.argv[3] ?? 'karaoke'); await sleep(9000)
console.log(JSON.stringify(await w.evaluate(async () => {
  const anims = {}; for (const a of document.getAnimations()) { if (a.playState !== 'running') continue; const e = a.effect.target, k = `${a.animationName ?? a.transitionProperty ?? 'waapi'} on .${String(e.className?.baseVal ?? e.className).split(' ')[0]}${a.effect.pseudoElement ?? ''}${e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? '' : ' HIDDEN'}`; anims[k] = (anims[k] ?? 0) + 1 }
  const who = {}, raf = window.requestAnimationFrame; let n = 0
  window.requestAnimationFrame = (f) => { const k = f.toString().replace(/\s+/g, ' ').slice(0, 130); who[k] = (who[k] ?? 0) + 1; return raf.call(window, f) }
  await new Promise((r) => { const t = performance.now(), f = () => { n++; performance.now() - t < 2000 ? raf.call(window, f) : r() }; raf.call(window, f) }); window.requestAnimationFrame = raf
  return { fps: n / 2, anims, who: Object.entries(who).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v / 2}/s ${k}`) }
}), null, 1))
await app.close(); process.exit(0)
