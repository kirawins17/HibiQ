// A real YouTube playlist by its link in the real exe: it is read, shown, shuffled and plays. Muted, throwaway data.
//   node tests/list-exe.mjs <exe> <playlist id>
import { demo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, id] = process.argv.slice(2); let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const app = await launch(exe), w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
try {
  await demo(w).click(); await sleep(3000)
  const wake = async () => { await w.mouse.move(500, 300); await w.mouse.move(640, 420, { steps: 4 }); await sleep(500) }
  await wake(); await w.locator('.transport [data-queue]').click(); await sleep(900)
  const box = w.getByRole('textbox', { name: 'YouTube playlist or album link' })
  await box.fill(`https://www.youtube.com/playlist?list=${id}`); await box.press('Enter')
  await w.locator('.q-own-list').waitFor({ timeout: 25000 })
  const said = (await w.locator('.q-own-list').innerText()).replace(/\s+/g, ' '); ok(/still to come/.test(said), `the list is in: ${said}`)
  const first = () => w.locator('.q-row.next').first().innerText(); const a = await first()
  await w.locator('.q-shuffle').click(); await sleep(600); ok(await w.locator('.q-shuffle').getAttribute('aria-pressed') === 'true', 'shuffle is on'); await w.locator('.q-shuffle').click(); await sleep(600); ok(await first() === a, 'and off again brings its own order back')
  const time = () => w.evaluate(() => [...document.querySelectorAll('.transport *')].map((e) => e.childElementCount ? '' : e.textContent).find((t) => /^\d+:\d\d$/.test(t)))
  let t0 = null, moved = false; for (let i = 0; i < 25 && !moved; i++) { await sleep(1500); const t = await time(); if (t0 && t !== t0 && !/HibiQ demo/.test(await w.locator('.transport').innerText())) moved = true; t0 = t }
  await wake(); ok(moved, `a song from it plays (${(await w.locator('.transport').innerText()).replace(/\s+/g, ' ').slice(0, 90)})`)
  await w.screenshot({ path: 'tests/shots/own-list/exe.png' })
} catch (e) { ok(false, String(e.message).split('\n').slice(0, 2).join(' ')); await w.screenshot({ path: 'tests/shots/own-list/exe.png' }).catch(() => {}) }
await app.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
