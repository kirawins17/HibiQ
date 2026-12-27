// A playlist by its link: paste, queue, shuffle on the bar, search inside it. The shell's answer is a stand-in with 150 songs over two pages.
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const OUT = 'tests/shots/own-list'; mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
p.on('pageerror', (e) => { bad++; console.log('FAIL page error', e.message) })
await p.route(/__nowplaying/, (r) => r.abort())
await p.route(/api\.deezer\.com|itunes\.apple\.com/, (r) => r.abort())
await p.addInitScript(() => {
  window.__asked = []
  window.__hibiqEndlessResolve = async () => null
  const ids = Array(5).fill('60ItHLz5WEA')
  const row = (i) => ({ musicResponsiveListItemRenderer: {
    playlistItemData: { videoId: ids[i % 5] },
    thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: `https://i.ytimg.com/vi/${ids[i % 5]}/mqdefault.jpg`, width: 120 }] } } },
    flexColumns: [`Song number ${i + 1}`, i % 2 ? 'Even Band' : 'Odd Band', 'A Long Night'].map((t) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: t }] } } })),
    fixedColumns: [{ musicResponsiveListItemFixedColumnRenderer: { text: { runs: [{ text: '3:20' }] } } }], musicVideoType: 'MUSIC_VIDEO_TYPE_ATV' } })
  const rows = (a, z) => Array.from({ length: z - a }, (_, k) => row(a + k))
  // handed over once the app stands: with a shell from the start it would look for the rest of it
  window.__shell = { onNowPlaying: () => () => {}, ytmList: async (id, more) => {
    window.__asked.push(more ?? id); await new Promise((r) => setTimeout(r, 200))
    if (id.includes('PRIVATE')) return { responseContext: {} }
    return more ? { onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: rows(100, 150) } }] }
      : { a: { musicPlaylistShelfRenderer: { contents: [...rows(0, 100), { continuationItemRenderer: { token: 'NEXT' } }] } }, h: { musicResponsiveHeaderRenderer: { title: { runs: [{ text: 'Late drives' }] } } } }
  } }
})
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => !!window.__hibiqSearch, null, { timeout: 60000 })
p.setDefaultTimeout(8000)
const st = () => p.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return { n: s.queue.length, i: s.index, shuffle: s.shuffle, now: s.queue[s.index]?.title, t: s.queue.slice(s.index + 1).map((q) => q.title) } })
// the bar tucks itself away while the pointer rests
let mx = 500; const wake = async () => { mx = mx === 500 ? 540 : 500; await p.mouse.move(mx, 400); await p.mouse.move(mx + 60, 430, { steps: 3 }); await p.waitForTimeout(500) }
// one song on, then the queue
await p.evaluate(() => window.__hibiqSearch.playNow({ videoId: 'kXYiU_JCYtU', title: 'First', artist: 'Me', rawTitle: '', channel: 'Me', durationMs: 200000, thumb: '' }))
await p.waitForSelector('.transport [data-queue]'); await p.waitForTimeout(1500)
ok(await p.locator('.tp-shuffle').count() === 0, 'no shuffle on the bar without a list')
await wake(); await p.locator('.transport [data-queue]').click(); await p.waitForTimeout(900)
const box = p.getByRole('textbox', { name: 'YouTube playlist or album link' })
await box.fill('https://youtu.be/dQw4w9WgXcQ'); await box.press('Enter')
ok(/single video/.test(await p.locator('.q-msg[role=alert]').innerText()), 'a single video is explained')
await p.evaluate(() => void (window.hibiq = window.__shell))
await box.fill('https://www.youtube.com/playlist?list=PLPRIVATE00000000000'); await box.press('Enter')
await p.waitForFunction(() => /private, empty/.test(document.querySelector('.q-msg[role=alert]')?.textContent ?? ''), null, { timeout: 5000 }); ok(true, 'a private list is explained')
await box.fill('https://www.youtube.com/playlist?list=PLzMiNMX5U5tZLRdlwoOFjU0BySP2McFZV'); await box.press('Enter')
await p.waitForSelector('.q-own-list'); await p.waitForTimeout(700)
let s = await st(); ok(s.n === 151 && s.now === 'First' && s.t[0] === 'Song number 1' && s.t[149] === 'Song number 150', `both pages, in order, after the song on (${s.n})`)
ok(await p.locator('.q-row.next').count() === 40, 'only 40 rows are drawn'); await p.screenshot({ path: `${OUT}/queue.png` })
await p.locator('.q-rest').scrollIntoViewIfNeeded(); await p.locator('.q-rest').click(); await p.waitForTimeout(300); ok(await p.locator('.q-row.next').count() === 80, 'Show more draws the next 40')
await p.keyboard.press('Escape'); await p.waitForTimeout(700); await wake()
const bar = p.locator('.tp-shuffle'); ok(await bar.count() === 1, 'shuffle is on the bar'); await p.locator('.transport').screenshot({ path: `${OUT}/bar.png` })
await wake(); await bar.click(); await p.waitForTimeout(200); s = await st()
ok(s.shuffle && s.t.join() !== [...s.t].sort((a, b) => a.length - b.length || a.localeCompare(b)).join() && new Set(s.t).size === 150, 'it mixes the songs and loses none'); ok(await bar.getAttribute('aria-pressed') === 'true', 'and shows it is on')
await p.keyboard.press('Shift+ArrowRight'); await p.waitForTimeout(900); const two = await st(); ok(two.now === s.t[0], 'next plays the next shuffled song')
await wake(); await bar.click(); await p.waitForTimeout(200); s = await st(); const num = (t) => +t.split(' ')[2]
ok(!s.shuffle && num(s.t[0]) === (num(s.now) % 150) + 1 && s.t.length >= 148, `off again: on in the list's own order (${two.now}, then ${s.now}: ${s.t[0]}, ${s.t.length})`)
// search inside the list
await p.keyboard.press('/'); await p.locator('.sp-sheet').waitFor(); await p.getByRole('radio', { name: 'Album' }).click()
const asked = await p.evaluate(() => window.__asked.length), field = p.locator('.sp-sheet input[role=combobox]')
await field.fill('number 14 odd'); await p.waitForTimeout(300)
ok((await p.getByRole('option').allInnerTexts()).every((t) => /14\d?\b/.test(t) && /Odd/.test(t)) && await p.getByRole('option').count() === 5, 'Album searches the list only'); await p.screenshot({ path: `${OUT}/search.png` })
await field.press('Enter'); await p.waitForTimeout(700); s = await st(); ok(/Song number 14/.test(s.now), `Enter plays it (${s.now})`); ok(await p.evaluate(() => window.__asked.length) === asked, 'without asking YouTube')
await p.keyboard.press('/'); await p.locator('.sp-sheet').waitFor(); ok(await p.getByRole('radio', { name: 'Album' }).getAttribute('aria-checked') === 'true', 'the choice is kept'); await p.getByRole('radio', { name: 'YouTube' }).click(); await field.fill('b'); await p.waitForTimeout(300); ok(!/Song number/.test(await p.locator('.sp-body').last().innerText()), 'YouTube searches everything'); await p.keyboard.press('Escape')
// the other players
for (const pl of ['circle', 'retro']) {
  await p.evaluate(async (v) => (await import('/src/state/settings.ts')).useSettings.getState().setGlobal({ player: v }), pl); await p.waitForTimeout(1200)
  await wake(); await p.screenshot({ path: `${OUT}/${pl}-rest.png` })
  if (pl === 'circle') { await p.locator('.circle-player [aria-haspopup=dialog]').click(); await p.waitForTimeout(900) }
  await wake(); await p.screenshot({ path: `${OUT}/${pl}.png` }); ok(await p.getByRole('button', { name: 'Shuffle' }).count() >= 1, `${pl}: shuffle is there`)
}
await b.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
