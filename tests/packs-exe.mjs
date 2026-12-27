// Style packages in the real exe: a build with the styles taken out, and the packages in a folder.
//   node tests/packs-exe.mjs [exe]     (build it with HIBIQ_PACKS_URL set; needs release/packs)
//   node tests/packs-exe.mjs [exe] --real   from the address built into the exe (the real host): every
//   style and Vespera download over the internet; the damaged-file and offline checks need the local copy
import { demo } from './_demo.mjs'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const REAL = process.argv.includes('--real')
const exe = process.argv.slice(2).find((a) => a.endsWith('.exe')) ?? 'src-tauri/target/release/hibiq.exe', OUT = 'reference/3.13/packs'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const from = mkdtempSync(join(tmpdir(), 'hibiq-packs-')), data = mkdtempSync(join(tmpdir(), 'hibiq-tauri-'))
cpSync('release/packs', from, { recursive: true })
const index = JSON.parse(readFileSync('dist/packs.json', 'utf8')).packs
const errors = []
let now = 'start'
async function start() {
  const app = await launch(exe, { dataDir: data, env: REAL ? {} : { HIBIQ_PACKS: resolve(from) } })
  const w = await app.page(isMain)
  w.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  // YouTube's own player trips over Tauri's script in its frame; 3.12 does the same, and nothing is lost by it
  w.on('pageerror', (e) => /reading 'plugins'/.test(e.message) || errors.push(`${now}: ${e.stack}`))
  await demo(w).waitFor({ timeout: 60000 })
  return { app, w }
}
const styleNow = (w) => w.evaluate(() => JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{"style":"reel"}}').state.style)
const pick = (w, id) => w.evaluate((id) => window.__hibiqSetStyle(id), id)
/** the style has left "on its way" and no error page stands in its place */
const settled = (w) => w.waitForFunction(() => !document.querySelector('.sl[data-on]') && !document.querySelector('.app')?.dataset.pending, null, { timeout: 60000 })
const broken = (w) => w.getByRole('button', { name: 'Switch to Karaoke' }).count()

let { app, w } = await start()
await demo(w).click()
await sleep(3500)
ok((await styleNow(w)) === 'reel' && await w.locator('.stage').count(), 'opens on Messages, which is built in')
const st = await w.evaluate(() => window.hibiq.packs.all)
ok(Object.keys(st).length === Object.keys(index).length && Object.values(st).every((x) => !x.have), `${Object.keys(st).length} packages known, none on this PC`)
const styles = Object.keys(index).filter((x) => x !== 'vespera')
for (const id of styles) {
  const t = Date.now()
  now = id
  await pick(w, id)
  await w.waitForFunction((id) => document.querySelector('.app').dataset.style === id, id)
  await settled(w)
  await sleep(1300)
  const at = await styleNow(w), pictures = await w.evaluate(() => [...document.querySelectorAll('.stage img')].filter((i) => i.complete && !i.naturalWidth && !i.hidden).map((i) => i.src))
  ok(at === id && !(await broken(w)) && !pictures.length, `${id}: downloaded, drawn (${Date.now() - t - 1300} ms) ${pictures.slice(0, 2)}`)
  await w.screenshot({ path: `${OUT}/${id}.png` })
}
ok(!errors.length, `no console errors through all of them: ${[...new Set(errors)].slice(0, 4).join(' | ')}`)
errors.length = 0

// the valley, its own download
await pick(w, 'ipod'); await settled(w); await sleep(1200)
const door = w.locator('.ipod-menu')
const says = await w.locator('.ipod-hint').innerText()
ok(says.includes(`gets Vespera (${Math.round(st.vespera.size / 1e6)} MB)`), `the player says what it costs: "${says}"`)
await door.click()
await w.waitForSelector('iframe[title*="Vespera"]', { timeout: 60000 })
const f = await (await w.waitForSelector('iframe[title*="Vespera"]')).contentFrame()
await f.locator('#g-med').click({ timeout: 60000 }) // it asks for Low or Medium the first time
await f.waitForFunction(() => window.vespera?.on, null, { timeout: 60000 }).catch(() => {})
await sleep(9000)
ok(await f.evaluate(() => !!window.vespera && !!document.querySelector('canvas')), 'Vespera runs out of its package')
await w.screenshot({ path: `${OUT}/vespera.png` })
ok(!errors.length, `no console errors in there: ${[...new Set(errors)].slice(0, 4).join(' | ')}`)
if (REAL) {
  await app.close()
  console.log(bad ? `${bad} FAILED` : 'ALL PASS (from the real host)')
  process.exit(bad ? 1 : 0)
}

// the picker
await pick(w, 'koi'); await sleep(2500)
await w.evaluate(() => window.hibiq.packs.drop('lock')); await sleep(400)
await w.keyboard.press('p'); await sleep(1500)
await w.screenshot({ path: `${OUT}/picker.png` })
await w.keyboard.press('Escape'); await sleep(600)

// shared files stay for the style that still needs them
await w.evaluate(() => window.hibiq.packs.drop('scrawl')); await pick(w, 'caredit'); await settled(w); await sleep(2500)
ok((await styleNow(w)) === 'caredit' && !(await broken(w)) && await w.evaluate(() => [...document.querySelectorAll('.stage img')].every((i) => !i.complete || i.naturalWidth)), 'Car edit draws its photos, which stay in the app for Scrawl (built in since 3.16)')
// the style on screen taken away
await pick(w, 'koi'); await settled(w); await sleep(800)
await w.evaluate(() => window.hibiq.packs.drop('koi')); await sleep(1500)
ok((await styleNow(w)) === 'karaoke' && !(await broken(w)), 'removing the style on screen goes to Karaoke')
// brought back without a restart: the window must not remember the missing file's answer
await pick(w, 'koi'); await settled(w); await sleep(1000)
ok((await styleNow(w)) === 'koi' && !(await broken(w)), 'and it can be downloaded again at once')

// a wrong file
await w.evaluate(() => window.hibiq.packs.drop('vinyl')); await sleep(300)
const [, sha, size] = index.vinyl.find(([p]) => p.endsWith('.webp'))
const good = readFileSync(join(from, sha))
writeFileSync(join(from, sha), Buffer.alloc(size, 7))
await pick(w, 'vinyl'); await sleep(2500)
ok((await styleNow(w)) === 'koi' && /could not start/.test(await w.evaluate(() => document.body.innerText)), 'a damaged download is refused, said, and the old style stays')
await w.screenshot({ path: `${OUT}/refused.png` })
writeFileSync(join(from, sha), good)
await app.close(); await sleep(1500)

// a saved style whose files are gone, with nowhere to download from
const shelf = join(data, 'packs')
for (const [, s] of index.koi) rmSync(join(shelf, s), { force: true })
const away = readdirSync(from).length; rmSync(from, { recursive: true, force: true })
errors.length = 0
;({ app, w } = await start())
await demo(w).click(); await sleep(4000)
ok(away && (await styleNow(w)) === 'karaoke' && !(await broken(w)), `starts without its saved style and without a network: Karaoke (${await styleNow(w)})`)
await pick(w, 'neon'); await settled(w); await sleep(800)
ok((await styleNow(w)) === 'neon' && !(await broken(w)), 'what was downloaded before works offline after a restart')
await app.close()
process.exit(bad ? 1 : 0)
