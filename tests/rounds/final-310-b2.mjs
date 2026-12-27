// probe: does __hibiqEgg survive a media egg ending?
import { readFileSync } from 'node:fs'
import { start, sleep, join, mkdtempSync, rmSync, tmpdir, DANCE } from './final-310-lib.mjs'
const MEDIA = process.argv[2]; const MODE = process.argv[3] || 'end'
const dd = mkdtempSync(join(tmpdir(), 'hibiq-f310b2-'))
const S = await start(dd)
try {
  const { w, errs, setSize } = S
  w.on('framenavigated', (f) => console.log('NAV', f.url().slice(0, 60)))
  w.on('load', () => console.log('LOAD'))
  await setSize(1280, 800)
  await w.evaluate((a) => window.__hibiqSearch.playNow(a), DANCE); await sleep(8000)
  const files = ['ku-lo-sa.mp4', 'ku-lo-sa.txt']
  const payload = Object.fromEntries(files.map((f) => [f, readFileSync(join(MEDIA, f)).toString('base64')]))
  await w.evaluate(async (pl) => {
    const root = await navigator.storage.getDirectory(); const dir = await root.getDirectoryHandle('eggtest', { create: true })
    for (const [n, b64] of Object.entries(pl)) { const fh = await dir.getFileHandle(n, { create: true }); const ws = await fh.createWritable(); await ws.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); await ws.close() }
    window.showDirectoryPicker = async () => dir
  }, payload)
  await w.evaluate(() => window.__hibiqEgg('ku-lo-sa')); await sleep(4300)
  await w.getByRole('button', { name: 'Choose folder' }).click(); await sleep(1200)
  await w.evaluate(() => window.__hibiqEgg('ku-lo-sa'))
  if (MODE === 'x') { await sleep(1500); await w.locator('.egg-x').click(); await sleep(1500); console.log('after X', JSON.stringify(await w.evaluate(() => ({ hook: typeof window.__hibiqEgg, body: document.body.innerText.length, root: document.getElementById('root')?.children.length })))); await S.shot('egg-media-x-close-' + MODE); console.log('errs', JSON.stringify(S.errs.slice(-3))); throw new Error('done') }
  for (let i = 0; i < 40; i++) { await sleep(250); console.log(i, await w.evaluate(() => ({ hook: typeof window.__hibiqEgg, media: !!document.querySelector('.egg-media'), pb: window.__hibiqSearchPlayer?.getState?.().index, tt: document.querySelector('.yt-win')?.innerText.slice(0, 20) }))) }
  console.log('after end', JSON.stringify(await w.evaluate(() => ({ body: document.body.innerText.length, root: document.getElementById('root')?.children.length })))); await S.shot('egg-media-end-blank'); console.log('errs', JSON.stringify(errs.slice(-5)))
} finally { await S.close(); try { rmSync(dd, { recursive: true, force: true }) } catch {} }
