// The album view: only the cover closes it, the water answers, the words fill and read, nothing piles up.
//   node tests/album-view.mjs [picture folder]      (URL=http://127.0.0.1:5341)
import { mkdirSync } from 'node:fs'
import { SIZES, COVERS, launch, open, play, album, frames, fakeLines } from './album-lib.mjs'
const OUT = process.argv[2] ?? 'reference/album-027'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await launch()
const isOpen = (p) => p.locator('.album-view').count().then((n) => n > 0)
const gone = (p) => p.waitForTimeout(1900)
const playing = (p) => p.evaluate(() => window.__playback.getState().playing)
const lum = (r, g, b) => [r, g, b].map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
const ratio = (a, c) => (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05)
/** the brightest pixel in a box of the page */
const brightest = async (p, clip) => {
  const png = (await p.screenshot({ clip })).toString('base64')
  return p.evaluate(async (png) => {
    const im = new Image(); im.src = `data:image/png;base64,${png}`; await im.decode()
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height
    const g = c.getContext('2d'); g.drawImage(im, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data
    let m = -1, at = [0, 0, 0]
    for (let i = 0; i < d.length; i += 4) { const l = d[i] * .21 + d[i + 1] * .72 + d[i + 2] * .07; if (l > m) { m = l; at = [d[i], d[i + 1], d[i + 2]] } }
    return at
  }, png)
}

// closing it
{
  const p = await open(b, [1280, 800])
  await play(p, 'square'); await album(p)
  await p.mouse.click(150, 300); await gone(p)
  ok(await isOpen(p), 'a click on the water does not close it')
  ok(await p.evaluate(() => { const c = getComputedStyle(document.querySelector('.album-view')).cursor; return c !== 'zoom-out' }), 'no zoom-out cursor')
  await p.evaluate(() => document.activeElement?.blur())
  const was = await playing(p)
  await p.keyboard.press('Space'); await p.waitForTimeout(300)
  ok(await playing(p) !== was && await isOpen(p), 'Space plays or pauses while the cover is not focused')
  await p.keyboard.press('Space'); await p.waitForTimeout(300)
  const cover = p.getByRole('button', { name: 'Back to lyrics', exact: true }).and(p.locator('.av-cover'))
  ok(await cover.count() === 1, 'the cover is a button named Back to lyrics')
  await cover.click(); await gone(p)
  ok(!await isOpen(p), 'a click on the cover closes it')
  for (const key of ['Space', 'Enter']) {
    await album(p); await p.keyboard.press('Tab'); await cover.focus()
    if (key === 'Space') { ok(await cover.evaluate((e) => getComputedStyle(e).outlineStyle === 'solid'), 'the focused cover shows a ring'); await p.screenshot({ path: `${OUT}/focus.png` }) }
    const now = await playing(p)
    await p.keyboard.press(key); await gone(p)
    ok(!await isOpen(p) && await playing(p) === now, `${key} on the cover closes it and leaves the song alone`)
  }
  for (const key of ['v', 'Escape']) { await album(p); await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press(key); await gone(p); ok(!await isOpen(p), `${key} closes it`) }
  await album(p); await p.mouse.move(400, 400); await p.locator('.dock-art').click(); await gone(p)
  ok(!await isOpen(p), "the player's cover closes it")

  // at rest everything goes, the cursor too, even over the cover
  await album(p, 1500); await p.mouse.move(640, 280); await p.waitForTimeout(4600)
  const rest = await p.evaluate(() => ({ cls: document.querySelector('.app').className, bar: getComputedStyle(document.querySelector('.transport')).opacity, cur: getComputedStyle(document.elementFromPoint(640, 280)).cursor }))
  ok(/\bidle\b/.test(rest.cls) && rest.bar === '0' && rest.cur === 'none', `at rest the player and the cursor are gone (${rest.bar}, ${rest.cur})`)
  await p.keyboard.press('v'); await gone(p)

  // ten rounds leave nothing behind
  const live = () => p.evaluate(() => [...window.__gls].filter((g) => !g.isContextLost()).length)
  const before = await live()
  for (let i = 0; i < 10; i++) { await p.keyboard.press('v'); await p.waitForTimeout(700); await p.keyboard.press('v'); await p.waitForTimeout(1500) }
  await p.waitForTimeout(800)
  ok(await live() <= before, `WebGL contexts: ${before} before, ${await live()} after ten rounds`)
  ok(!p.errs.length, `no errors ${p.errs.slice(0, 3).join(' | ')}`)
  await p.close()
}

// every size: the words fill, the cover holds still, and the worst spot under the words still reads
for (const [w, h] of SIZES) {
  const at = `${w}x${h}`
  const p = await open(b, [w, h])
  await play(p, 'square', { sec: 2.4 }); await album(p, 2200)
  const cover = () => p.evaluate(() => { const c = document.querySelector('.av-cover'); return [c.offsetLeft, c.offsetTop, c.offsetWidth].join() })
  const sum = () => p.evaluate(() => [...document.querySelectorAll('.av-pair:last-child .av-w')].reduce((s, e) => s + +e.style.getPropertyValue('--p'), 0))
  await p.evaluate(() => window.__k.clock.sync(3000, true, performance.now(), true)); await p.waitForTimeout(200)
  const c1 = await cover(), s1 = await sum(); await p.waitForTimeout(500); const s2 = await sum()
  ok(s2 > s1 && s1 > 0, `${at}: the line fills (${s1.toFixed(2)} to ${s2.toFixed(2)} words)`)
  await p.evaluate(() => window.__k.clock.sync(9300, true, performance.now(), true)); await p.waitForTimeout(900)
  const fit = await p.evaluate(() => {
    const q = (s) => document.querySelector(s).getBoundingClientRect(), l = document.querySelector('.av-line'), m = q('.av-meta'), bar = q('.transport'), n = q('.av-next')
    return { rows: Math.round(l.offsetHeight / parseFloat(getComputedStyle(l).lineHeight)), in: n.bottom <= bar.top && m.left >= 0 && m.right <= innerWidth, size: Math.round(parseFloat(getComputedStyle(l).fontSize)) }
  })
  ok(fit.rows === 2 && fit.in && await cover() === c1, `${at}: a long line takes ${fit.rows} rows at ${fit.size}px, clear of the bar, cover not moved`)
  await p.mouse.move(w * 0.04, h * 0.3); await p.mouse.move(w * 0.05, h * 0.62, { steps: 8 }); await p.mouse.click(w * 0.04, h * 0.7); await p.waitForTimeout(700)
  await p.screenshot({ path: `${OUT}/album-${at}.png` })
  const ft = await frames(p)
  ok(ft.p50 < 25, `${at}: frame time ${ft.p50} ms, slow ones ${ft.p95} ms`)

  await play(p, 'white', { sec: 9.4 }); await p.waitForTimeout(2200)
  const box = await p.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s), g = document.createRange(); g.selectNodeContents(e); const b = g.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height } }
    const rgb = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3) }
    const l = getComputedStyle(document.querySelector('.av-line'))
    return { line: r('.av-line'), next: r('.av-next'), artist: r('.av-artist'), wait: rgb(l.getPropertyValue('--wait')), nc: rgb(getComputedStyle(document.querySelector('.av-next')).color), ac: rgb(getComputedStyle(document.querySelector('.av-artist')).color) }
  })
  await p.addStyleTag({ content: '.av-meta > * { visibility: hidden !important } .weather-fade { display: none }' })
  // the brightest pixel under the words over a few seconds of waves
  const worst = { line: 99, next: 99, artist: 99 }
  await p.mouse.click(box.line.x + box.line.width / 2, box.line.y + box.line.height / 2)
  for (let i = 0; i < 5; i++) {
    await p.waitForTimeout(150)
    for (const [k, c] of [['line', box.wait], ['next', box.nc], ['artist', box.ac]]) worst[k] = Math.min(worst[k], ratio(lum(...c), lum(...await brightest(p, box[k]))))
  }
  ok(Object.values(worst).every((v) => v >= 4.5), `${at}: contrast at the worst spot on a white cover: unsung ${worst.line.toFixed(1)}, next ${worst.next.toFixed(1)}, artist ${worst.artist.toFixed(1)}`)
  ok(!p.errs.length, `${at}: no errors ${p.errs.slice(0, 3).join(' | ')}`)
  await p.close()
}

// songs without word times, without lyrics, a cover the page may not read, and the still picture
{
  const p = await open(b, [1280, 800])
  await play(p, 'none', { sec: 3, lines: fakeLines().map((l) => ({ ...l, words: [] })) }); await album(p)
  ok(await p.locator('.av-line .av-w').count() === 1 && await p.evaluate(() => +document.querySelector('.av-w').style.getPropertyValue('--p') > 0), 'a line without word times fills as one piece')
  await play(p, 'black', { lines: null }); await p.waitForTimeout(900)
  ok(!await p.locator('.av-lyric').count() && await p.locator('.av-title').innerText() === 'Glasshouse Hours', 'no lyrics: only title and artist')
  await p.screenshot({ path: `${OUT}/no-lyrics.png` })
  await p.route('**/nocors.png', async (r) => r.request().headers()['origin'] || r.request().resourceType() !== 'image' ? r.abort() : r.fulfill({ contentType: 'image/svg+xml', body: decodeURIComponent(COVERS.square.split(',')[1]) }))
  await play(p, 'https://covers.invalid/nocors.png'); await p.waitForTimeout(1500)
  ok(await p.locator('.av-water.css').count() === 1, 'a cover without CORS gets the CSS ground')
  await play(p, 'square'); await p.waitForTimeout(1500)
  ok(await p.locator('canvas.av-water[data-ready]').count() === 1, 'and the next song gets the water back')
  await p.close()
}
for (const [name, opts] of [['reduced', { settings: { reducedMotion: 'on' } }], ['low-power', { settings: { lowPower: 'on' } }]]) {
  const p = await open(b, [1280, 800], opts)
  await play(p, 'square', { sec: 9.5, playing: false }); await album(p, 2600)
  await p.evaluate(() => { const c = WebGLRenderingContext.prototype, d = c.drawArrays; window.__draws = 0; c.drawArrays = function (...a) { if (this.canvas.classList.contains('av-water')) window.__draws++; return d.apply(this, a) } })
  await p.mouse.move(200, 300); await p.mouse.move(300, 500, { steps: 5 }); await p.waitForTimeout(800)
  ok(await p.evaluate(() => window.__draws) === 0 && await p.locator('.av-water[data-ready]').count() === 1, `${name}: one still picture (${await p.evaluate(() => window.__draws)} draws)`)
  await p.screenshot({ path: `${OUT}/${name}.png` })
  await p.close()
}

// the covers on the bar and the deck
await Promise.all(['bar', 'retro'].map(async (player) => {
  const p = await open(b, [1280, 800], { player })
  for (const c of Object.keys(COVERS)) {
    await play(p, c); await p.mouse.move(300, 300); await p.mouse.move(320, 310); await p.waitForTimeout(700)
    const cut = await p.evaluate(() => getComputedStyle(document.querySelector('.dock-art img, .rd-art img')).objectViewBox !== 'none')
    ok(cut === ['bars', 'black', 'colour', 'strip'].includes(c), `${player}: ${c} ${cut ? 'cut to the cover' : 'shown whole'}`)
    const r = await p.locator(player === 'bar' ? '.transport' : '.retro-deck').boundingBox()
    await p.screenshot({ path: `${OUT}/${player}-${c}.png`, clip: { x: r.x - 10, y: r.y - 10, width: 420, height: r.height + 20 } })
  }
  await p.close()
}))
{
  const p = await open(b, [1000, 560])
  await play(p, 'square'); await p.mouse.move(300, 200); await p.waitForTimeout(700)
  ok(await p.evaluate(() => { const a = document.querySelector('.dock-art').getBoundingClientRect(); for (let e = document.querySelector('.dock-art').parentElement; e && !e.matches('.transport'); e = e.parentElement) if (getComputedStyle(e).overflow !== 'visible' && e.getBoundingClientRect().right < a.right) return false; return a.width === a.height }), '1000x560: the bar does not cut the cover off')
  await p.close()
}
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
