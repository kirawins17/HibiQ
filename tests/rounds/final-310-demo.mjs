import { demo } from '../_demo.mjs'
import { start, sleep, join, mkdtempSync, rmSync, tmpdir } from './final-310-lib.mjs'
const dd = mkdtempSync(join(tmpdir(), 'hibiq-f310d-'))
const S = await start(dd)
try {
  const { w, errs, setSize, shot } = S
  await setSize(1280, 800)
  await demo(w).click(); await sleep(5000)
  await w.evaluate(() => { window.__osc = 0; const o = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { window.__osc++; return o.call(this) }; window.__tiles = 0 })
  console.log('mode before', await w.evaluate(() => ({ tile: !!document.querySelector('.yt-win'), body: document.body.innerText.slice(0, 60).replace(/\n/g, ' / ') })))
  await w.evaluate(() => window.__hibiqEgg('still-dre')); await sleep(7000); await shot('egg-still-dre-demo')
  console.log('demo after', JSON.stringify(await w.evaluate(() => ({ osc: window.__osc, tile: !!document.querySelector('.yt-win'), iframe: [...document.querySelectorAll('iframe')].map((f) => f.src.slice(0, 50)), ls: Object.keys(JSON.parse(localStorage.getItem('hibiq.achievements') || '{}')), toast: [...document.querySelectorAll('[role=status]')].map((e) => e.innerText) }))))
  console.log('errors', JSON.stringify(errs.filter((e) => !/plugins|503/.test(e))))
} finally { await S.close(); try { rmSync(dd, { recursive: true, force: true }) } catch {} }
