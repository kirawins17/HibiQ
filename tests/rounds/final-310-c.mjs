// final-310 item 6 (loyal) and item 7 (ascii)
import { execFileSync } from 'node:child_process'
import { start, sleep, join, mkdtempSync, rmSync, tmpdir, DANCE, OUT, ov } from './final-310-lib.mjs'
import { treeStats } from './win32.mjs'
const ps = (s) => console.log('show', execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-File', 'tests/rounds/final-310-show.ps1', String(s[0]), String(s[1])], { encoding: 'utf8' }).trim())
const dd = mkdtempSync(join(tmpdir(), 'hibiq-f310c-'))
const S = await start(dd)
try {
  const { w, errs, setSize, shot, rect, app } = S
  await setSize(1280, 800)
  await w.evaluate((a) => window.__hibiqSearch.playNow(a), DANCE); await sleep(8000)
  const toasts = () => w.evaluate(() => [...document.querySelectorAll('[role=status],[class*=toast]')].map((e) => e.innerText.trim()).filter((t) => /loyal/i.test(t)))
  const timeline = async (n) => { const l = []; for (let i = 0; i < n; i++) { await sleep(1000); l.push((await toasts()).length) } return l }
  if (process.argv[2] !== 'ascii') {
  await w.evaluate(() => window.__hibiqLoyalBridge(true))
  const t1 = []; for (let i = 0; i < 16; i++) { await sleep(1000); const t = await toasts(); t1.push(t.length); if (i === 3) { await shot('loyal-toast'); console.log('LOYAL text', JSON.stringify(t)) } }
  console.log('LOYAL overlap1 per second', t1.join(''), '(toast rising edges:', t1.filter((v, i) => v && !t1[i - 1]).length + ')')
  await w.evaluate(() => window.__hibiqLoyalBridge(false)); await sleep(1500)
  await w.evaluate(() => window.__hibiqLoyalBridge(true))
  const t2 = []; for (let i = 0; i < 8; i++) { await sleep(1000); t2.push((await toasts()).length) }
  console.log('LOYAL after false then true', t2.join(''), 'rising edges', t2.filter((v, i) => v && !t2[i - 1]).length)
  await w.evaluate(() => window.__hibiqLoyalBridge(false)); await sleep(1500)
  await w.evaluate(() => window.__hibiqSearch.active().pauseVideo()); await sleep(2500)
  console.log('paused state', await w.evaluate(() => window.__hibiqSearch.active().getPlayerState?.()))
  await w.evaluate(() => window.__hibiqLoyalBridge(true))
  const t3 = []; for (let i = 0; i < 7; i++) { await sleep(1000); t3.push((await toasts()).length) }
  console.log('LOYAL while paused', t3.join(''))
  await w.evaluate(() => window.__hibiqSearch.active().playVideo()); const t4 = []; for (let i = 0; i < 6; i++) { await sleep(1000); t4.push((await toasts()).length) }
  console.log('LOYAL after resume', t4.join(''))
  await w.evaluate(() => window.__hibiqLoyalBridge(false))
  }
  // ascii
  const pid = app.child.pid
  for (const [sw, sh] of [[1280, 800], [1920, 1080], [900, 600], [600, 900]]) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh); await w.evaluate(() => window.__hibiqSetStyle('ascii')); await sleep(3500)
    await w.mouse.move(8, sh / 2); await w.mouse.move(14, sh / 2 + 6); await sleep(500)
    await shot(`ascii-${tag}`)
    const m = await w.evaluate(() => { const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }; const c = document.querySelector('.ascii canvas, .style-wrap canvas'); return { canvas: R(c), transport: R(document.querySelector('.transport')), nav: R(document.querySelector('.dock-nav')), tile: R(document.querySelector('.yt-win')), vw: [innerWidth, innerHeight] } })
    const fps = await w.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(n / 3) }; requestAnimationFrame(f) }))
    console.log('ASCII', tag, 'fps', fps.toFixed(1), 'overlap bar', ov(m.canvas, m.transport), 'nav', ov(m.canvas, m.nav), JSON.stringify(m))
  }
  // CPU visible vs hidden at 1280x800
  await setSize(1280, 800); await sleep(2500)
  const cpu = async () => { const a = treeStats(pid), ta = Date.now(); await sleep(6000); const b = treeStats(pid); return (((b.cpuSec - a.cpuSec) / ((Date.now() - ta) / 1000)) * 100).toFixed(1) }
  const vis = await cpu(); ps([pid, 6]); await sleep(2500)
  console.log('ASCII hidden?', await w.evaluate(() => document.hidden))
  const hid = await cpu(); ps([pid, 9]); await sleep(2000)
  console.log('ASCII CPU% visible', vis, 'minimised', hid, 'hidden flag was above')
  // reduced motion
  await w.emulateMedia({ reducedMotion: 'reduce' }); await sleep(2500)
  console.log('ASCII reduced: app.reduced', await w.evaluate(() => !!document.querySelector('.app.reduced')))
  await shot('ascii-reduced-1280x800')
  const f2 = await w.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(n / 3) }; requestAnimationFrame(f) }))
  const cpuR = await cpu(); console.log('ASCII reduced fps', f2.toFixed(1), 'cpu%', cpuR)
  console.log('errors', JSON.stringify(errs.filter((e) => !/plugins|503|pagead|ERR_FAILED/.test(e))))
} finally { await S.close(); try { rmSync(dd, { recursive: true, force: true }) } catch {} }
