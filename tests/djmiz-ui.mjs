// DJMIZ's options in the queue: every way of changing songs has its own switch. Also the clips' credits in the menu.
//   URL=http://localhost:5342 node tests/djmiz-ui.mjs [shots folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'reference/djmiz'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
await p.addInitScript(() => { localStorage.setItem('hibiq.settings', JSON.stringify({ state: { djMix: true, startupIntro: false }, version: 6 })); localStorage.setItem('hibiq.lastSource', 'desktop'); window.__hibiqEndlessResolve = async () => null })
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(process.env.URL ?? 'http://localhost:5342', { waitUntil: 'domcontentloaded' })
await p.waitForFunction(() => window.__hibiqSearch, null, { timeout: 60000 })
await p.waitForTimeout(1000)
await p.evaluate(() => {
  const y = (videoId, title, artist, more) => ({ videoId, title, artist, rawTitle: title, channel: artist, thumb: '', durationMs: 200000, ...more })
  const s = window.__hibiqSearch
  s.playNow(y('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa')); s.addToQueue(y('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', { mix: true, why: 'same style, 110 BPM fits' }))
})
await p.waitForTimeout(500)
await p.evaluate(async () => {
  ;(await import('/src/state/intents.ts')).setQueueOpen(true)
})
await p.waitForTimeout(1200)
ok(await p.getByText('same style, 110 BPM fits').isVisible(), 'the queue says why the mix picked a song')
await p.getByRole('button', { name: 'Mix options' }).click()
await p.waitForTimeout(400)
await p.screenshot({ path: `${OUT}/options.png` })
const moves = () => p.evaluate(() => JSON.parse(localStorage.getItem('hibiq.settings')).state.mixMoves)
const sw = (name) => p.getByRole('switch', { name: new RegExp('^' + name) })
ok(JSON.stringify(await moves() ?? null) === 'null' || !(await moves()).some((m) => ['scratch', 'rewind', 'riser'].includes(m)), 'no recorded sound is on at the start')
for (const n of ['Beat blends', 'Soft fades', 'Quick swaps', 'Loops and stutters']) ok(await sw(n).isChecked(), `${n} starts on`)
for (const n of ['Build-ups', 'Scratches', 'Rewinds']) ok(!(await sw(n).isChecked()), `${n} starts off`)
await sw('Rewinds').click()
ok((await moves()).includes('rewind'), 'a switch adds its move')
await p.getByRole('button', { name: 'Only soft fades' }).click()
ok(JSON.stringify(await moves()) === '["fade"]' && !(await sw('Rewinds').isChecked()), 'only soft fades leaves just that one on')
await sw('Soft fades').click()
ok(await sw('Soft fades').isChecked(), 'the last one cannot be switched off')
await p.getByRole('button', { name: 'Back to the start set' }).click()
ok((await moves()).length === 4, 'the start set comes back')
ok(!/music folder/i.test(await p.locator('.mix-pop').innerText()), 'the music folder is gone')
await sw('Rewinds').scrollIntoViewIfNeeded()
await p.screenshot({ path: `${OUT}/moves.png` })
ok(await p.evaluate(() => { const q = document.querySelector('.mix-pop'); return [...q.querySelectorAll('.q-moves *')].every((e) => e.getBoundingClientRect().right <= q.getBoundingClientRect().right + 1) }), 'nothing runs out of the panel')
const c = await p.evaluate(async () => (await import('/src/ui/credits.ts')).OTHER_CREDITS.filter((g) => g.id.startsWith('djmiz')).map((g) => [g.title, g.credit.who.length]))
ok(c.length === 1 && c.every(([, n]) => n > 6), `credits list ${JSON.stringify(c)}`)
ok(!errors.length, `no page errors ${errors.join(' | ')}`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
