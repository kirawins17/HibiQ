// Does giving memory back make HibiQ stutter? Frame times from a style standing until well past the clean-up, and across a new song's.
//   node tests/tidy-exe.mjs <exe> [styles]
import { demo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, styles = 'aurora,caredit'] = process.argv.slice(2); let bad = 0
const app = await launch(exe), w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const take = (ms) => w.evaluate((ms) => new Promise((res) => { const d = [], t0 = performance.now(); let l = t0; const f = (t) => { if (t > l) d.push([Math.round(l - t0), Math.round(t - l)]); l = t; t - t0 < ms ? requestAnimationFrame(f) : res({ n: d.length, long: d.filter((x) => x[1] > 34).map((x) => `${x[1]} ms at ${(x[0] / 1000).toFixed(1)} s`), worst: Math.max(...d.map((x) => x[1])) }) }; requestAnimationFrame(f) }), ms)
const say = (what, r, limit) => { const ok = r.worst <= limit; if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${what}: longest frame ${r.worst} ms; over 34 ms: ${r.long.join(', ') || 'none'}`) }
try {
  await (await w.context().newCDPSession(w)).send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await w.evaluate(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, lowPower: 'off' }, version: 7 }))); await w.reload(); await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await sleep(3000)
  await demo(w).click(); await sleep(14000) // past the start's own clean-up and the song's
  for (const id of styles.split(',')) {
    await w.evaluate((s) => window.__hibiqSetStyle(s), id); await sleep(600); await w.waitForFunction(() => !document.querySelector('.sl[data-on]'), null, { timeout: 20000 })
    await sleep(2500); say(`${id}, 2.5 to 10.5 s after its loader`, await take(8000), 120)
  }
  // a real song, muted: its clean-up comes 12 s after it starts
  await w.mouse.move(600, 300); await w.keyboard.press('/'); await w.locator('.sp-sheet input[role=combobox]').waitFor(); await w.getByRole('combobox', { name: 'Search any song' }).pressSequentially('blinding lights', { delay: 40 }); await sleep(2500); await w.getByRole('option').first().click()
  await sleep(8000); say('a new song, 8 to 17 s in', await take(9000), 120)
} finally { await app.close() }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
