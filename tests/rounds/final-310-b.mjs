// final-310 item 4: easter eggs with YouTube playing (mix), cards, real media via OPFS-backed folder, still-dre
import { readFileSync } from 'node:fs'
import { start, sleep, join, mkdtempSync, rmSync, tmpdir, DANCE, ov } from './final-310-lib.mjs'
const MEDIA = process.argv[2]; const MODE = process.argv[3] || 'cards'; const EGG = process.argv[4]; const SZ = (process.argv[5] || '1280x800').split('x').map(Number)
const dd = mkdtempSync(join(tmpdir(), 'hibiq-f310b-'))
const S = await start(dd)
const BAD = /[\u2013\u2014]|\p{Extended_Pictographic}| - /u
try {
  const { w, errs, setSize, shot, rect } = S
  const texts = []
  await setSize(1280, 800)
  await w.evaluate((a) => window.__hibiqSearch.playNow(a), DANCE); await sleep(8000)
  console.log('mode', await w.evaluate(() => window.__hibiqSearchPlayer.getState().error ?? 'ok'))
  const dump = () => w.evaluate(() => ({ pop: document.querySelector('.egg-69')?.innerText ?? null, media: document.querySelector('.egg-media')?.innerText ?? null, note: document.querySelector('.egg-note')?.innerText ?? null, toasts: [...document.querySelectorAll('[role=status]')].map((e) => e.innerText).filter(Boolean) }))
  if (MODE === 'cards') {
  // 69
  await w.evaluate(() => window.__hibiqEgg('reset')); await sleep(400)
  await w.evaluate(() => window.__hibiqEgg('69')); await sleep(1500); await shot('egg-69-popup-1280x800')
  const p = await dump(); texts.push(p.pop)
  const want = "69 tracks straight and still going?! Certified crazy music lover energy. Fueling those lock-in sessions hits different, and we appreciate your kind more than you know. That's why we're here for the people, and why we're locked in for you. #stayfreaky"
  console.log('69 popup verbatim', (p.pop ?? '').replace(/\s+/g, ' ').includes(want), JSON.stringify(p.pop))
  console.log('69 popup rect', JSON.stringify(await S.rect('.egg-69')), 'tile', JSON.stringify(await S.rect('.yt-win')), 'focus', await w.evaluate(() => document.activeElement?.textContent))
  await w.keyboard.press('Escape'); await sleep(800)
  console.log('69 closed no RIB: popup', await w.locator('.egg-69').count(), 'ls', await w.evaluate(() => localStorage.getItem('hibiq.achievements')))
  await w.evaluate(() => window.__hibiqEgg('69')); await sleep(1200)
  await w.getByRole('button', { name: /Run It Back/i }).click(); await sleep(350); await shot('egg-69-confetti')
  console.log('69 RIB confetti nodes', await w.locator('.egg-fx *').count(), 'ls', await w.evaluate(() => localStorage.getItem('hibiq.achievements')))
  await sleep(3500)
  // the cards at two sizes
  const cardCheck = async (id, tag) => {
    await w.evaluate((id) => window.__hibiqEgg(id), id); await sleep(4300)
    const m = await w.evaluate(() => {
      const r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }
      const q = (s) => document.querySelector(s)
      const card = q('.egg-note'); if (!card) return { none: true }
      const cr = r(card)
      // visible text nodes of the stage outside the card, bar, nav, tile, menu
      const skip = '.egg-slot, .transport, .dock-nav, .yt-win, #hibiq-menu, .toasts, [role=status]'
      const hits = []; const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let n; (n = tw.nextNode());) { const el = n.parentElement; if (!el || !n.textContent.trim() || el.closest(skip)) continue; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue; const rg = document.createRange(); rg.selectNodeContents(n); const b = rg.getBoundingClientRect(); if (b.width && b.left < cr[2] && cr[0] < b.right && b.top < cr[3] && cr[1] < b.bottom) hits.push(n.textContent.trim().slice(0, 30)) }
      const toast = [...document.querySelectorAll('[role=status]')].filter((e) => !e.classList.contains('egg-note') && e.innerText.trim()).map((e) => ({ t: e.innerText.trim(), r: r(e) }))
      return { card: cr, text: card.innerText, tile: q('.yt-win') && r(q('.yt-win')), bar: q('.transport') && r(q('.transport')), nav: q('.dock-nav') && r(q('.dock-nav')), vw: [innerWidth, innerHeight], lyricHits: hits, toast, scroll: [card.scrollHeight, card.clientHeight] }
    })
    texts.push(m.text); await shot(`egg-${id}-${tag}`)
    const o = []; if (m.tile && ov(m.card, m.tile)) o.push('tile'); if (m.bar && ov(m.card, m.bar)) o.push('bar'); if (m.nav && ov(m.card, m.nav)) o.push('nav'); for (const t of m.toast ?? []) if (ov(m.card, t.r)) o.push('toast:' + t.t.slice(0, 30))
    console.log(id, tag, JSON.stringify({ card: m.card, vw: m.vw, tile: m.tile, bar: m.bar, text: m.text?.replace(/\n/g, ' / '), overlaps: o, lyricTextUnderCard: m.lyricHits, toast: m.toast, scroll: m.scroll }))
    await w.evaluate(() => window.__hibiqEgg('reset')); await sleep(500)
  }
  for (const [sw, sh] of [[1280, 800], [600, 420]]) { await setSize(sw, sh); await sleep(800); for (const id of ['ku-lo-sa', 'beat-it', 'tokyo-drift']) await cardCheck(id, `${sw}x${sh}`) }
  }
  if (MODE === 'media') {
  // real media: dummy files in an OPFS folder behind a stubbed picker (the real picker is a native dialog)
  const files = ['ku-lo-sa.mp4', 'ku-lo-sa.txt', 'tokyo-drift.mp4', 'tokyo-drift.txt']
  const payload = Object.fromEntries(files.map((f) => [f, readFileSync(join(MEDIA, f)).toString('base64')]))
  await w.evaluate(async (pl) => {
    const root = await navigator.storage.getDirectory(); const dir = await root.getDirectoryHandle('eggtest', { create: true })
    for (const [n, b64] of Object.entries(pl)) { const fh = await dir.getFileHandle(n, { create: true }); const ws = await fh.createWritable(); await ws.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); await ws.close() }
    window.showDirectoryPicker = async () => dir
  }, payload)
  await setSize(1280, 800); await sleep(600)
  await w.evaluate(() => window.__hibiqEgg('ku-lo-sa')); await sleep(4300)
  await w.getByRole('button', { name: 'Choose folder' }).click(); await sleep(1200)
  console.log('folder chosen, card gone', await w.locator('.egg-note').count() === 0)
  await setSize(SZ[0], SZ[1]); await sleep(800)
  const media = async (id, tag) => {
    await w.evaluate((id) => window.__hibiqEgg(id), id)
    let found = false; for (let i = 0; i < 50 && !found; i++) { await sleep(150); found = (await w.locator('.egg-media').count()) > 0 }
    await sleep(700); await shot(`egg-media-${id}-${tag}`)
    const m = await w.evaluate(() => { const r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }; const f = document.querySelector('.egg-media'); if (!f) return null; const v = f.querySelector('video'); const q = (s) => document.querySelector(s); return { r: r(f), text: f.innerText.replace(/\n/g, ' / '), v: v && { w: v.videoWidth, t: v.currentTime, paused: v.paused, rate: v.playbackRate }, attr: document.body.dataset.eggMedia ?? null, tile: q('.yt-win') && r(q('.yt-win')), bar: q('.transport') && r(q('.transport')), vw: [innerWidth, innerHeight] } })
    console.log('MEDIA', id, tag, JSON.stringify(m)); if (m) { texts.push(m.text); if (ov(m.r, m.tile)) console.log('  media OVERLAPS tile'); if (m.bar && ov(m.r, m.bar)) console.log('  media OVERLAPS bar') }
    await sleep(3500)
    console.log('  after video end: media', await w.locator('.egg-media').count(), 'attr', await w.evaluate(() => document.body.dataset.eggMedia ?? null))
  }
  await media(EGG, SZ.join('x'))
  }
  if (MODE === 'dre') {
  // still-dre
  await setSize(1280, 800); await sleep(600)
  const vid = () => w.evaluate(() => ({ id: window.__hibiqSearch.active()?.getVideoData?.().video_id, tile: document.querySelector('.yt-win')?.innerText.slice(0, 80).replace(/\n/g, ' / ') }))
  console.log('before dre', JSON.stringify(await vid()))
  await w.evaluate(() => window.__hibiqEgg('still-dre')); await sleep(7000); await shot('egg-still-dre-mix')
  console.log('after dre', JSON.stringify(await vid()), 'ls', await w.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('hibiq.achievements') || '{}'))))
  }
  const bad = texts.filter(Boolean).filter((t) => BAD.test(t)); console.log('TEXT checked', texts.filter(Boolean).length, 'dash/emoji hits', JSON.stringify(bad))
  console.log('errors', JSON.stringify(errs.filter((e) => !/plugins|503|pagead|ERR_FAILED/.test(e))))
} finally { await S.close(); try { rmSync(dd, { recursive: true, force: true }) } catch {} }
