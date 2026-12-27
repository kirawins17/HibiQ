// final-310 items 1-3: menu header, pest control, achievements, persistence across a restart
import { demo } from '../_demo.mjs'
import { start, sleep, join, mkdtempSync, rmSync, tmpdir, DANCE, OUT, ov } from './final-310-lib.mjs'
const dd = mkdtempSync(join(tmpdir(), 'hibiq-f310a-'))
let S = await start(dd)
try {
  let { w, errs, setSize, shot, rect, openMenu, closeMenu } = S
  const net = []; w.on('request', (r) => { if (/docs\.google|forms\.gle|spreadsheets/.test(r.url())) net.push(r.url()) })
  await setSize(1280, 800)
  await w.evaluate((a) => window.__hibiqSearch.playNow(a), DANCE); await sleep(8000)
  for (const [sw, sh] of [[1280, 800], [1920, 1080], [900, 600], [600, 420]]) {
    const tag = `${sw}x${sh}`
    await setSize(sw, sh); await sleep(900)
    await openMenu(); await shot(`menu-header-${tag}`)
    const m = await w.evaluate(() => {
      const r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }
      const q = (s) => document.querySelector(s)
      const tools = [...document.querySelectorAll('#hibiq-menu .mn-tool')].map((e) => ({ tag: e.tagName, t: e.title, a: e.getAttribute('aria-label'), r: r(e), txt: e.innerText.trim(), tab: e.tabIndex }))
      const now = q('.mn-now'); const nowCs = now && getComputedStyle(now)
      return { head: q('.mn-head') && r(q('.mn-head')), now: now && { r: r(now), disp: nowCs.display, txt: now.innerText.trim(), art: !!now.querySelector('img') }, close: r(q('.mn-close')), tools, tile: q('.yt-win') && r(q('.yt-win')), vw: innerWidth, badge: q('.mn-tool-badge')?.textContent ?? null }
    })
    console.log(tag, JSON.stringify(m))
    const items = [['now', m.now && m.now.disp !== 'none' ? m.now.r : null], ['bug', m.tools[0]?.r], ['trophy', m.tools[1]?.r], ['close', m.close], ['tile', m.tile]]
    let bad = 0
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (ov(items[i][1], items[j][1])) { bad++; console.log(tag, 'OVERLAP', items[i][0], items[j][0], JSON.stringify(items[i][1]), JSON.stringify(items[j][1])) }
    // is the head clear of the tile
    if (m.tile && m.head && m.head[2] > m.tile[0] && m.head[3] > m.tile[1]) console.log(tag, 'HEAD under tile', JSON.stringify(m.head), JSON.stringify(m.tile))
    if (m.now && m.now.disp !== 'none' && (m.now.r[2] - m.now.r[0] < 60 || (!m.now.txt && !m.now.art))) console.log(tag, 'EMPTY/SLIVER PILL', JSON.stringify(m.now))
    console.log(tag, 'overlaps', bad)
    // keyboard: Tab through from close, see that both buttons get focus
    await w.locator('.mn-close').focus(); const seen = []
    for (let i = 0; i < 12; i++) { await w.keyboard.press('Tab'); seen.push(await w.evaluate(() => (document.activeElement?.title || document.activeElement?.getAttribute('aria-label') || document.activeElement?.className || '').toString().slice(0, 30))) }
    console.log(tag, 'tab order after Close:', JSON.stringify(seen))
    await w.locator('.mn-close').focus(); await w.keyboard.press('Shift+Tab'); const back = []
    for (let i = 0; i < 3; i++) { back.push(await w.evaluate(() => document.activeElement?.title || document.activeElement?.getAttribute('aria-label') || document.activeElement?.className)); await w.keyboard.press('Shift+Tab') }
    console.log(tag, 'shift-tab back', JSON.stringify(back))
    for (const name of ['Pest control', 'Achievements']) {
      await w.locator(`#hibiq-menu .mn-tool[title="${name}"]`).focus(); await w.keyboard.press('Enter'); await sleep(900)
      const t = await w.evaluate(() => ({ panel: document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]')?.innerText.replace(/\n+/g, ' | ').slice(0, 700), head: document.querySelector('#hibiq-menu .mn-title, #hibiq-menu h2')?.textContent, sw: (() => { const p = document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]'); return p ? [p.scrollWidth, p.clientWidth] : null })() }))
      console.log(tag, name, JSON.stringify(t)); await shot(`panel-${name === 'Pest control' ? 'pest' : 'achievements'}-${tag}`)
    }
    await closeMenu(); console.log(tag, 'after Esc open', await w.locator('#hibiq-menu.open').count())
  }
  // item 2 details at 1280x800
  await setSize(1280, 800); await openMenu()
  await w.locator('#hibiq-menu .mn-tool[title="Pest control"]').click(); await sleep(800)
  const id1 = await w.locator('.pest-id, .pest code').first().innerText().catch(() => '?')
  await w.evaluate(() => { const o = navigator.clipboard.writeText.bind(navigator.clipboard); window.__cp = null; navigator.clipboard.writeText = (t) => { window.__cp = t; return o(t) } })
  await w.locator('.pest-copy').click(); await sleep(500)
  console.log('PEST id', id1, 'copied', await w.evaluate(() => window.__cp), 'label', await w.locator('.pest-copy').innerText())
  console.log('PEST google requests', JSON.stringify(net), 'errs', JSON.stringify(errs.filter((e) => !/plugins|503|compute-pressure/.test(e))))
  await closeMenu()
  // eggs to earn achievements
  await w.evaluate(() => window.__hibiqEgg('reset')); await sleep(500)
  await openMenu(); await w.locator('#hibiq-menu .mn-tool[title="Achievements"]').click(); await sleep(700)
  await shot('achievements-before'); console.log('ACH before', await w.evaluate(() => document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]')?.innerText.replace(/\n+/g, ' | ')), 'badge', await w.evaluate(() => document.querySelector('.mn-tool-badge')?.textContent ?? null))
  await closeMenu()
  await w.evaluate(() => window.__hibiqEgg('69')); await sleep(1500)
  await w.keyboard.press('Escape'); await sleep(800)  // close without Run It Back
  console.log('after close 69 without run-it-back, ls:', await w.evaluate(() => localStorage.getItem('hibiq.achievements')))
  for (const id of ['ku-lo-sa', 'beat-it', 'tokyo-drift', 'still-dre']) { await w.evaluate((id) => window.__hibiqEgg(id), id); await sleep(4500) }
  await w.evaluate(() => window.__hibiqEgg('69')); await sleep(1200); await w.getByRole('button', { name: /Run It Back/i }).click(); await sleep(1000)
  await openMenu(); await w.locator('#hibiq-menu .mn-tool[title="Achievements"]').click(); await sleep(800); await shot('achievements-earned')
  console.log('ACH after', await w.evaluate(() => document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]')?.innerText.replace(/\n+/g, ' | ')), 'badge', await w.evaluate(() => document.querySelector('.mn-tool-badge')?.textContent ?? null), 'aria', await w.locator('#hibiq-menu .mn-tool[title="Achievements"]').getAttribute('aria-label'))
  await closeMenu()
  const ls1 = await w.evaluate(() => localStorage.getItem('hibiq.achievements')); console.log('ls before restart', ls1)
  console.log('errors run1', JSON.stringify(errs))
  await S.close()
  // restart on the same dir
  S = await start(dd); ({ w, errs, setSize, shot, openMenu, closeMenu } = S)
  await setSize(1280, 800)
  const ls2 = await w.evaluate(() => localStorage.getItem('hibiq.achievements')); console.log('ls after restart', ls2, 'same', ls1 === ls2)
  await demo(w).click(); await sleep(4000); await openMenu(); console.log('menu open after restart', await w.locator('#hibiq-menu.open').count(), await w.evaluate(() => document.body.innerText.slice(0,100)))
  await w.locator('#hibiq-menu .mn-tool[title="Pest control"]').click({ timeout: 8000 }); await sleep(800)
  const id2 = await w.locator('.pest-id, .pest code').first().innerText().catch(() => '?'); console.log('PEST id after restart', id2, 'stable', id1 === id2); await shot('pest-after-restart')
  await w.locator('#hibiq-menu .mn-tool[title="Achievements"]').click(); await sleep(800); await shot('achievements-after-restart')
  console.log('ACH after restart', await w.evaluate(() => document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]')?.innerText.replace(/\n+/g, ' | ')), 'badge', await w.evaluate(() => document.querySelector('.mn-tool-badge')?.textContent ?? null))
  await closeMenu()
  await w.evaluate(() => window.__hibiqEgg('reset')); await sleep(600)
  await openMenu(); await w.locator('#hibiq-menu .mn-tool[title="Achievements"]').click(); await sleep(800); await shot('achievements-reset')
  console.log('ACH after reset', await w.evaluate(() => document.querySelector('#hibiq-menu [role=tabpanel][data-state=active]')?.innerText.slice(0, 60).replace(/\n+/g, ' | ')), 'ls', await w.evaluate(() => localStorage.getItem('hibiq.achievements')))
  console.log('errors run2', JSON.stringify(errs))
} finally { await S.close(); try { rmSync(dd, { recursive: true, force: true }) } catch {} }
