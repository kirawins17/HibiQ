// The queue grows out of its button, keeps every tool it had, and steps aside for nothing but itself.
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.14/queue'; mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const open = async (opt = {}) => {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, ...opt })).newPage()
  p.on('pageerror', (e) => { bad++; console.log('FAIL page error', e.message) })
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto('http://127.0.0.1:5341'); await p.waitForFunction(() => !!window.__hibiqSearch, null, { timeout: 40000 })
  const S = (id, title, artist) => ({ videoId: id, title, artist, channel: artist, durationMs: 200000, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` })
  const songs = [S('60ItHLz5WEA', 'Faded', 'Alan Walker'), S('dQw4w9WgXcQ', 'Never Gonna Give You Up', 'Rick Astley'), S('fJ9rUzIMcZQ', 'Bohemian Rhapsody', 'Queen'), S('kXYiU_JCYtU', 'Numb', 'Linkin Park'), S('hTWKbfoikeg', 'Smells Like Teen Spirit', 'Nirvana'), S('YQHsXMglC9A', 'Hello', 'Adele'), S('JGwWNGJdvx8', 'Shape of You', 'Ed Sheeran')]
  await p.evaluate((l) => { const s = window.__hibiqSearch; s.playNow(l[0]); l.slice(1).forEach((x) => s.addToQueue(x)) }, songs)
  await p.waitForSelector('.transport [data-queue]'); await p.waitForTimeout(3500)
  return p
}
const p = await open()
const btn = p.locator('[data-queue]')
const at = await btn.boundingBox()
// film the opening from inside the page, so the times are the animation's and not the screenshot's
const film = (ms) => p.evaluate(async (ms) => {
  document.querySelector('[data-queue]').click()
  const t0 = performance.now(), rows = []
  while (performance.now() - t0 < ms) {
    await new Promise((r) => requestAnimationFrame(r))
    const q = document.querySelector('.sp-queue'); if (!q) { rows.push({ t: performance.now() - t0, gone: true }); continue }
    const r = q.getBoundingClientRect(), m = /inset\(([\d.]+)px [\d.]+px [\d.]+px ([\d.]+)px/.exec(q.querySelector('.lm-skin').style.clipPath)
    rows.push({ t: performance.now() - t0, x: r.x + (m ? +m[2] : 0), y: r.y + (m ? +m[1] : 0), w: r.width - (m ? +m[2] : 0), h: r.height - (m ? +m[1] : 0) })
  }
  return rows
}, ms)
const up = await film(1500)
const a = up.find((r) => r.w), z = up.at(-1)
ok(Math.abs(a.x + a.w / 2 - (at.x + at.width / 2)) < 30 && Math.abs(a.y + a.h / 2 - (at.y + at.height / 2)) < 60, `it starts on the Queue button (${Math.round(a.w)} x ${Math.round(a.h)} at its centre)`)
ok(a.w < 260 && z.w > 440, `it opens from ${Math.round(a.w)} to ${Math.round(z.w)} px wide`)
const done = up.find((r) => Math.abs(r.w - z.w) < 2 && Math.abs(r.h - z.h) < 2).t
ok(done > 450 && done < 1000, `and settles in ${Math.round(done)} ms`)
const gaps = up.slice(1).map((r, i) => r.t - up[i].t).sort((x, y) => x - y)
console.log('frame gaps: median', gaps[gaps.length >> 1].toFixed(1), 'worst', gaps.at(-1).toFixed(1))
await p.screenshot({ path: `${OUT}/open.png` })
const names = await p.$$eval('.q-row.next .sp-meta b', (l) => l.map((e) => [e.textContent, e.scrollWidth <= e.clientWidth + 1]))
ok(names.length === 6 && names.every((n) => n[1]), `every song name fits (${names.length})`)
const queue = () => p.evaluate(() => window.__hibiqSearch.usePlayer?.getState?.().queue.map((q) => q.title) ?? [...document.querySelectorAll('.q-row.next .sp-meta b')].map((e) => e.textContent))
// drag, remove, move
const before = await queue()
const grip = await p.locator('.q-grip').nth(0).boundingBox()
await p.mouse.move(grip.x + 8, grip.y + 20); await p.mouse.down(); await p.mouse.move(grip.x + 8, grip.y + 60, { steps: 6 }); await p.mouse.move(grip.x + 8, grip.y + 90, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(500)
const after = await queue(); ok(before.join() !== after.join() && after.length === before.length, 'dragging a song changes the order')
await p.locator('.q-item').nth(1).hover(); await p.getByRole('button', { name: /^Remove/ }).nth(1).click(); await p.waitForTimeout(400)
ok((await queue()).length === before.length - 1, 'a song can be removed')
await p.getByRole('button', { name: 'Mix options' }).click(); await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/mix.png` })
const sw = p.getByRole('switch', { name: /Keep playing/ }); const was = await sw.getAttribute('aria-checked'); await sw.click(); ok(was !== (await sw.getAttribute('aria-checked')), 'Keep playing switches'); await sw.click()
await p.keyboard.press('Escape'); await p.waitForTimeout(500); ok(await p.locator('.mix-pop').count() === 0 && await p.locator('.sp-queue').count() === 1, 'Esc closes the mix options and leaves the queue')
await p.locator('.lm-bar').hover({ position: { x: 60, y: 30 } }); await p.waitForTimeout(60); ok(await p.locator('.lm-roll.up').count() === 1, 'its name rolls under the pointer')
await p.getByRole('button', { name: 'Clear next songs' }).click(); await p.waitForTimeout(500); ok(await p.locator('.q-row.next').count() === 0 && await p.locator('.sp-queue').count() === 1, 'the next songs clear and it stays open')
// closing: button, X, Esc, a press outside
const shut = await film(1200); const gone = shut.find((r) => r.gone); ok(!!gone && gone.t < 900, `the button closes it again (${Math.round(gone?.t)} ms)`)
for (const [name, act] of [['the X', () => p.getByRole('button', { name: 'Close queue' }).click()], ['Esc', () => p.keyboard.press('Escape')], ['a press outside', () => p.mouse.click(400, 300)]]) {
  await btn.click(); await p.waitForTimeout(1000); await act(); await p.waitForTimeout(900); ok(await p.locator('.sp-queue').count() === 0, `${name} closes it`)
}
// opened and closed quickly it must not get stuck half open
for (let i = 0; i < 5; i++) { await btn.click(); await p.waitForTimeout(90) } await p.waitForTimeout(1200)
const half = await p.evaluate(() => { const q = document.querySelector('.sp-queue'); return q && { clip: q.querySelector('.lm-skin').style.clipPath, o: getComputedStyle(q).opacity } })
ok(half && /inset\(0px( 0px 0px 0px)? round/.test(half.clip) && half.o === '1', `five quick presses end fully open (${JSON.stringify(half)})`)
const m = await open({ reducedMotion: 'reduce' }); await m.mouse.move(600, 400); await m.mouse.move(620, 420); await m.waitForTimeout(600); await m.locator('[data-queue]').click(); await m.waitForTimeout(250)
ok(await m.evaluate(() => getComputedStyle(document.querySelector('.sp-queue')).opacity === '1' && !document.querySelector('.lm-skin').style.clipPath), 'reduced motion: it fades in and nothing grows'); await m.screenshot({ path: `${OUT}/reduced.png` })
// stills along the way, slowed down, to look at
const f = await open(); await f.evaluate(() => { document.querySelector('[data-queue]').click() })
for (let i = 0; i < 6; i++) await f.screenshot({ path: `${OUT}/f${i}.png`, clip: { x: 640, y: 80, width: 640, height: 720 } })
await b.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
