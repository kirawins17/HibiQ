// The menu's header (23 December): title, note and tools never meet or leave the window, the page casts a soft
// shadow under the header while scrolled and at the bottom while there is more, and the three header buttons
// (Get styles, Pest control, Achievements) lead back to the page they were opened from, where it was.
// node tests/menu-head.mjs [url] [chromium|webkit] [picture folder]
import { demo } from './_demo.mjs'
import * as pw from 'playwright'
import { mkdirSync } from 'node:fs'
const [url = 'http://127.0.0.1:5361', engine = 'chromium', pics] = process.argv.slice(2)
if (pics) mkdirSync(pics, { recursive: true })
const b = await pw[engine].launch(engine === 'chromium' ? { args: ['--mute-audio'] } : {})
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const errs = []
const LONG = 'A very long song title that keeps on going (Extended Club Mix featuring Everyone We Know)'
const PAGES = ['style', 'light', 'text', 'together', 'app', 'store', 'pest', 'achievements']
const TOOL = { store: 'Get styles', pest: 'Pest control', achievements: 'Achievements' }
const WORD = { style: 'Look', light: 'Light', text: 'Words', together: 'Listen', app: 'App', store: 'Get styles', pest: 'Pest control', achievements: 'Achievements' }

async function start(w, h, { shell = false, state = {}, tab, calm = false } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, reducedMotion: calm ? 'reduce' : 'no-preference' })
  await p.route(/__nowplaying/, (r) => r.abort())
  // a Deezer reply that lands after its own timeout (src/core/automix.ts) is the network's, not the menu's
  p.on('pageerror', (e) => (engine === 'webkit' && /AudioContext/.test(e)) || /__hibiqDz/.test(e) || errs.push(String(e).slice(0, 200)))
  await p.addInitScript(([s, tab]) => {
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, ...s }, version: 6 }))
    if (tab !== undefined) tab === null ? localStorage.removeItem('hibiq.menuTab') : localStorage.setItem('hibiq.menuTab', JSON.stringify(tab))
  }, [state, tab])
  // the desktop shell's look (its class on the app, which moves the menu down for the title bar); a faked bridge hides the demo
  if (shell) await p.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    const keep = () => document.querySelector('.app:not(.shell)')?.classList.add('shell')
    new MutationObserver(keep).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
  }))
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await opened(p)
  return p
}
/** the demo playing with a long title, and the menu open and still */
async function opened(p) {
  await demo(p).click()
  await p.evaluate(async (title) => {
    const { usePlayback } = await import('/src/state/playback.ts')
    await new Promise((r) => { const t = setInterval(() => usePlayback.getState().track && (clearInterval(t), r()), 50) })
    const set = () => { const t = usePlayback.getState().track; if (t && t.title !== title) usePlayback.setState({ track: { ...t, title, artist: 'Somebody With A Long Name and Their Friends' } }) }
    set(); usePlayback.subscribe(set)
  }, LONG)
  await p.keyboard.press('Escape')
  await p.waitForSelector('#hibiq-menu.open .mn-title-w')
  await p.waitForFunction(() => +getComputedStyle(document.querySelector('#hibiq-menu .mn')).opacity === 1)
  await settle(p)
}
const frames = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const word = (p) => p.locator('.mn-title-w').textContent()
const settle = (p) => p.evaluate(() => Promise.all(document.querySelector('#hibiq-menu').getAnimations({ subtree: true }).filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {})))).then(() => frames(p))
let reopened = 0
/** the app drops the menu when the silent demo runs out (mode 'none'): start the demo and open the menu again */
async function ensure(p) {
  if (await p.locator('#hibiq-menu.open').count()) return false
  reopened++
  if (await p.locator('#hibiq-menu').count()) { await p.keyboard.press('Escape'); await p.waitForSelector('#hibiq-menu.open .mn-title-w'); await settle(p) } else await opened(p)
  return true
}
async function go(p, id) {
  await ensure(p)
  if (TOOL[id]) {
    if (await word(p) !== WORD[id]) await p.locator(`.mn-tool[aria-label^="${TOOL[id]}"]`).click()
  } else await p.evaluate(async (id) => (await import('/src/state/intents.ts')).requestMenuSection(id), id)
  await p.waitForFunction((w) => document.querySelector('.mn-title-w')?.textContent === w, WORD[id], { timeout: 5000 }).catch(() => {})
  await settle(p)
}

/** the header's pieces, measured by their boxes and by their text (nowrap text can spill out of its box) */
const measure = (p) => p.evaluate(() => {
  // a box; for text, widened by any text that runs out of it sideways (the pill clips its own, so it is a box only)
  const box = (e, text) => {
    if (!e || !e.getClientRects().length) return null
    const a = e.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e)
    const xs = [a, ...(text ? [...r.getClientRects()].filter((x) => x.width > 0) : [])]
    return { l: Math.min(...xs.map((x) => x.left)), t: a.top, r: Math.max(...xs.map((x) => x.right)), b: a.bottom }
  }
  const items = {}
  const word = document.querySelector('.mn-title-w'), note = document.querySelector('.mn-title-note')
  items.word = box(word, true); items.note = box(note, true)
  const n = document.querySelector('.mn-title-n'); if (getComputedStyle(n).display !== 'none') items.n = box(n, true)
  items.pill = box(document.querySelector('.mn-now'))
  document.querySelectorAll('.mn-tool').forEach((e, i) => (items[`tool${i}`] = box(e)))
  items.close = box(document.querySelector('.mn-close'))
  for (const k in items) if (!items[k]) delete items[k]
  const hit = []
  const ks = Object.keys(items)
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
    const a = items[ks[i]], c = items[ks[j]]
    if (a.l < c.r - .5 && c.l < a.r - .5 && a.t < c.b - .5 && c.t < a.b - .5) hit.push(`${ks[i]}x${ks[j]}`)
  }
  const out = ks.filter((k) => items[k].l < -.5 || items[k].t < -.5 || items[k].r > innerWidth + .5 || items[k].b > innerHeight + .5)
  // the note's longest word, set alone in the note's font
  const s = document.createElement('span'); s.style.cssText = `position:absolute;white-space:nowrap;font:${getComputedStyle(note).font}`
  document.body.append(s)
  const longest = Math.max(...note.textContent.split(/\s+/).map((w) => { s.textContent = w; return s.getBoundingClientRect().width }))
  s.remove()
  const fs = parseFloat(getComputedStyle(word).fontSize)
  const small = [...document.querySelectorAll('.mn-tool, .mn-close')].filter((e) => { const r = e.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5 })
  return { hit, out, noteW: note.getBoundingClientRect().width, longest, oneLine: word.getClientRects().length === 1 && items.word.b - items.word.t < fs * 1.7, fs, pill: !!items.pill, small: small.length, ellipsis: (() => { const t = document.querySelector('.mn-now-text b'); return t ? t.scrollWidth > t.clientWidth : null })() }
})

const SIZES = [[600, 700], [800, 600], [1000, 640], [1153, 673], [1440, 900], [1920, 1080], [600, 1080], [1000, 1080], [900, 520], [1280, 520]]
// one still page per run (reduced motion, so nothing is mid-move when measured), resized between sizes
const still = await start(1153, 673, { calm: true })
const shellPage = await start(1153, 673, { calm: true, shell: true })
for (const shell of [false, true]) {
  const p = shell ? shellPage : still
  for (const [w, h] of shell ? [[800, 600], [1153, 673], [1920, 1080]] : SIZES) {
    await p.setViewportSize({ width: w, height: h }); await frames(p)
    if (shell) ok(await p.evaluate(() => document.querySelector('.app').classList.contains('shell')), `${w}x${h}: the page is in the shell`)
    ok(await p.locator('.mn-now-text b').textContent().catch(() => '') === LONG || !(await p.locator('.mn-now').isVisible()), `${w}x${h}: the pill carries the long title`)
    for (const id of PAGES) {
      await go(p, id)
      const m = await measure(p)
      const good = !m.hit.length && !m.out.length && m.noteW >= m.longest - .5 && m.oneLine && !m.small
      ok(good, `${shell ? 'shell ' : ''}${w}x${h} ${id}: nothing meets or leaves the window, word on one line (${m.fs}px), note ${m.noteW.toFixed(0)} >= ${m.longest.toFixed(0)}, pill ${m.pill ? 'shown' : 'gone'}${good ? '' : ' ' + JSON.stringify(m)}`)
      if (pics && !shell && ['style', 'pest', 'achievements', 'store'].includes(id) && [[1153, 673], [800, 600]].some(([a, c]) => a === w && c === h)) await p.screenshot({ path: `${pics}/${engine}-${w}x${h}-${id}.png` })
    }
    if (shell && pics && w === 1153) await p.screenshot({ path: `${pics}/${engine}-shell-${w}x${h}-achievements.png` })
  }
}
await shellPage.close()

// shadows: none at the top until scrolled, one at the bottom while there is more below
const shade = (p) => p.evaluate(() => {
  const s = document.querySelector('.mn-stage'), c = document.querySelector('.mn-card[data-state=active]')
  const op = (k) => +getComputedStyle(s, k).opacity
  const bar = c.querySelector('.sp-top')?.getBoundingClientRect()
  const top = c.getBoundingClientRect().top + parseFloat(getComputedStyle(s, '::before').marginTop)
  const bg = getComputedStyle(s, '::before').backgroundImage
  return { up: op('::before'), down: op('::after'), more: c.scrollHeight > c.clientHeight + 1, st: c.scrollTop, max: c.scrollHeight - c.clientHeight, under: bar ? Math.abs(top - bar.bottom) < 1.5 : null, red: /rgba\(56, 0, 4/.test(bg) }
})
// after the scroll, two frames for the attributes and the shadows' fade to finish
const scroll = async (p, to) => {
  await p.evaluate((to) => { const c = document.querySelector('.mn-card[data-state=active]'); c.scrollTop = to === 'end' ? c.scrollHeight : to }, to)
  await frames(p)
  await p.evaluate(() => { const s = document.querySelector('.mn-stage'); return Promise.all(s.getAnimations({ subtree: true }).filter((a) => a.effect?.target === s && a.effect.pseudoElement && a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))) })
}
for (const [w, h] of [[1153, 673], [800, 600]]) {
  const p = still
  await p.setViewportSize({ width: w, height: h }); await frames(p)
  for (const id of ['style', 'light', 'app', 'store', 'pest', 'achievements']) {
    const results = []
    const check = (c, m) => results.push([c, m])
    for (let tries = 0; tries < 2; tries++) {
      results.length = 0
      await shadows(p, w, h, id, check)
      if (!await ensure(p)) break
    }
    for (const [c, m] of results) ok(c, m)
  }
}
await still.close()

async function shadows(p, w, h, id, ok) {
  {
    await go(p, id); await scroll(p, 0)
    let s = await shade(p)
    ok(s.up === 0 && s.down === (s.more ? 1 : 0) && s.red, `${w}x${h} ${id}: at the top, no shadow above, ${s.more ? 'one below' : 'none below (nothing more)'} ${JSON.stringify(s)}`)
    if (!s.more) return
    await scroll(p, Math.min(60, s.max / 2)); s = await shade(p)
    ok(s.up === 1 && (s.down === 1 || s.st >= s.max - 1) && s.under !== false, `${w}x${h} ${id}: scrolled a little, a shadow at the top${s.under === null ? '' : ', under the stuck search bar'} ${JSON.stringify(s)}`)
    if (pics && id === 'style') await p.screenshot({ path: `${pics}/${engine}-${w}x${h}-style-scrolled.png` })
    const peek = await p.evaluate(() => { const c = document.querySelector('.mn-card[data-state=active]'), r = c.getBoundingClientRect(); return [0.2, 0.5, 0.8].some((f) => c.contains(document.elementFromPoint(r.left + r.width * f, r.top - 2))) })
    ok(!peek, `${w}x${h} ${id}: nothing of the page shows above its top edge`)
    await scroll(p, 'end'); s = await shade(p)
    ok(s.up === 1 && s.down === 0, `${w}x${h} ${id}: at the end, shadow above and none below ${JSON.stringify(s)}`)
    if (pics && id === 'style') await p.screenshot({ path: `${pics}/${engine}-${w}x${h}-style-end.png` })
  }
}

// the toggle: each button opens its page; pressed again it goes back to the ordinary page, where it was
{
  const p = await start(1153, 673, { state: { reducedMotion: 'off' } })
  await go(p, 'style')
  await p.locator('.sp-more').first().click().catch(() => {})
  await frames(p)
  await scroll(p, 900)
  const at = () => p.evaluate(() => {
    const c = document.querySelector('.mn-card[data-state=active]'), top = c.getBoundingClientRect().top + 120
    const first = [...c.querySelectorAll('.sp-card')].find((e) => e.getBoundingClientRect().bottom > top)
    return { st: Math.round(c.scrollTop), first: first?.querySelector('.sp-name')?.textContent, open: c.querySelectorAll('.sp-card').length }
  })
  const before = await at()
  const btn = (n) => p.locator(`.mn-tool[aria-label^="${n}"]`)
  await btn('Get styles').click(); await settle(p)
  ok(await word(p) === 'Get styles' && await btn('Get styles').getAttribute('aria-pressed') === 'true', 'Download opens Get styles')
  const anim = await p.evaluate(() => document.querySelector('.mn-card[data-state=active]').getAnimations().map((a) => [a.animationName, a.effect.getComputedTiming().duration]))
  await btn('Pest control').click(); await settle(p)
  ok(await word(p) === 'Pest control', 'Bug opens Pest control')
  const label = await btn('Pest control').getAttribute('aria-label'), title = await btn('Pest control').getAttribute('title')
  ok(/press again to go back to Look/.test(label) && title === 'Back to Look', `the pressed button says where it leads (${label} / ${title})`)
  await btn('Pest control').click()
  const back = await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(document.querySelector('.mn-card[data-state=active]').getAnimations().map((a) => [a.animationName, a.effect.getComputedTiming().duration])))))
  await settle(p)
  const after = await at()
  ok(await word(p) === 'Look', 'Bug again goes back to Look, not to Get styles')
  ok(Math.abs(after.st - before.st) <= 2 && after.first === before.first && after.open === before.open, `Look comes back where it was ${JSON.stringify({ before, after })}`)
  ok(await btn('Pest control').getAttribute('aria-pressed') === 'false' && await btn('Pest control').getAttribute('aria-label') === 'Pest control', 'and the button is plain again')
  ok(JSON.stringify(anim) === '[["mn-pop",260]]' && JSON.stringify(back) === '[["mn-fall",180]]', `an extra page pops up, the way back drops down ${JSON.stringify({ anim, back })}`)
  // through the strip to Light, then an extra and back: Light
  await go(p, 'light'); await scroll(p, 'end'); const lt = await p.evaluate(() => document.querySelector('.mn-card[data-state=active]').scrollTop)
  await btn('Achievements').click(); await settle(p)
  ok(await btn('Achievements').getAttribute('aria-label').then((l) => /go back to Light/.test(l)), 'Achievements knows the way back to Light')
  await btn('Achievements').click(); await settle(p)
  ok(await word(p) === 'Light' && Math.abs(await p.evaluate(() => document.querySelector('.mn-card[data-state=active]').scrollTop) - lt) <= 2, 'Trophy twice: Light, at its end')
  // close and open again on an extra page
  await btn('Pest control').click(); await settle(p)
  await p.keyboard.press('Escape')
  ok(await p.waitForSelector('#hibiq-menu.open', { state: 'detached', timeout: 3000 }).then(() => true, () => false), 'Esc closes the menu from Pest control')
  await p.keyboard.press('Escape'); await p.waitForSelector('#hibiq-menu.open'); await settle(p)
  ok(await word(p) === 'Pest control', 'opened again it is still on Pest control')
  await btn('Pest control').click(); await settle(p)
  ok(await word(p) === 'Light', 'and Bug still goes back to Light')
  await p.close()
}
// a stored tab that is an extra page, missing or unknown: the menu opens on Look and Bug still goes and comes back
const q = await start(1153, 673)
for (const tab of ['pest', null, 'nonsense']) {
  await q.evaluate((tab) => (tab === null ? localStorage.removeItem('hibiq.menuTab') : localStorage.setItem('hibiq.menuTab', JSON.stringify(tab))), tab)
  await q.reload({ waitUntil: 'domcontentloaded' }); await opened(q)
  const w0 = await word(q)
  await q.locator('.mn-tool[aria-label^="Pest control"]').click(); await settle(q)
  const w1 = await word(q)
  await q.locator('.mn-tool[aria-label^="Pest control"]').click(); await settle(q)
  const w2 = await word(q)
  ok(w0 === 'Look' && w1 === 'Pest control' && w2 === 'Look', `stored tab ${JSON.stringify(tab)}: opens on Look, Bug goes and comes back (${w0}, ${w1}, ${w2})`)
}
// with reduced motion, from the system or from the app's own switch, nothing moves
const moving = () => q.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(['.mn-card[data-state=active]', '.mn-title', '.mn-jump'].reduce((n, k) => n + (document.querySelector(k)?.getAnimations().length ?? 0), 0)))))
for (const what of ['the system setting', 'the reduced motion switch']) {
  if (what === 'the system setting') await q.emulateMedia({ reducedMotion: 'reduce' })
  else {
    await q.emulateMedia({ reducedMotion: 'no-preference' })
    await q.evaluate(async () => (await import('/src/state/settings.ts')).useSettings.getState().setGlobal({ reducedMotion: 'on' }))
    await q.waitForSelector('.app.reduced')
  }
  await q.locator('.mn-tool[aria-label^="Achievements"]').click(); const a1 = await moving()
  await q.locator('.mn-tool[aria-label^="Achievements"]').click(); const a2 = await moving()
  ok(a1 === 0 && a2 === 0, `with ${what}, nothing moves (${a1}, ${a2})`)
}
await q.close()

ok(!errs.length, `no page errors ${errs.join(' | ')}`)
if (reopened) console.log(`note: the menu had shut by itself ${reopened} time(s) and was opened again`)
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
