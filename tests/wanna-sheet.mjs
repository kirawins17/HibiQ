// Every picture of the Do I Wanna Know? film on contact sheets, with invented lines.   node tests/wanna-sheet.mjs <folder> [seconds into a line, e.g. 0.2,1.2,2.6] [scenes] [reduced]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const [out, at = '0.25,1.2,3', only = '', mode = ''] = process.argv.slice(2); mkdirSync(out, { recursive: true })
export const SAYS = { cheeks: 'cheek of the lamp', stuck: 'a shift in the wall', teeth: 'teeth of the comb', sleeve: 'the sleeve is long', deep: 'a deep blue pool', week: 'one week of rain', secrets: 'a secret in the drawer', tune: 'the tune on the stairs', repeat: 'repeat the last page', spill: 'spill the paint slowly',
  question: 'do i turn left', flow: 'rivers flow at noon', leaving: 'sad to paint it', hoping: 'stay by the kettle', pair: 'we both know chess', night: 'nights of the market', morning: 'tomorrow there is bread', guts: 'guts of the piano', heart: 'heart of the clock', clock: 'what time is supper',
  simmer: 'simmer the soup', edge: 'on the cusp of may', kiss: 'kiss the coin', mirror: 'the same as snow', together: 'together at the fair', door: 'if you want tea', busy: 'busy little harbour', receiver: 'callin the ferry', last: 'crawl under the fence', road: 'plain wooden table' }
const names = Object.keys(SAYS).filter((k) => !only || only.split(',').includes(k))
const LINES = names.flatMap((k) => [0, 1, 2].map(() => SAYS[k]))
const b = await chromium.launch({ args: ['--mute-audio'] }), p = await b.newPage({ viewport: { width: 480, height: 270 } }), errs = []
await p.route(/__nowplaying/, (r) => r.abort()); p.on('pageerror', (e) => errs.push(e.message))
await p.goto(process.env.URL ?? 'http://127.0.0.1:5341'); await p.waitForTimeout(2500)
await p.evaluate(async ({ texts, reduced }) => {
  const React = (await import('/node_modules/.vite/deps/react.js')).default
  const RD = await import('/node_modules/.vite/deps/react-dom_client.js')
  const { clock } = await import('/src/core/clock.ts'), W = (await import('/src/ui/egg/WannaFilm.tsx')).default
  const lines = texts.map((text, i) => { const start = 20000 + i * 4000, ws = text.split(' '); return { index: i, start, end: start + 3500, text, kind: 'main', words: ws.map((t, k) => ({ text: t, start: start + k * 420, end: start + k * 420 + 400 })) } })
  const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000'; document.body.append(el); window.__clock = clock
  RD.default?.createRoot ? RD.default.createRoot(el).render(React.createElement(W, { lyrics: { lines, synced: true }, track: { title: 'Do I Wanna Know?', artist: 'x', durationMs: 20000 + texts.length * 4000 + 20000 }, reduced, lite: false })) : RD.createRoot(el).render(React.createElement(W, { lyrics: { lines, synced: true }, track: { title: 'Do I Wanna Know?', artist: 'x', durationMs: 20000 + texts.length * 4000 + 20000 }, reduced, lite: false }))
}, { texts: LINES, reduced: mode === 'reduced' })
await p.waitForSelector('.film-cv'); await p.waitForTimeout(800)
const grab = async (ms) => { await p.evaluate((ms) => window.__clock.sync(ms, false, undefined, true), ms); await p.waitForTimeout(70); return p.evaluate(() => document.querySelector('.film-cv').toDataURL('image/jpeg', 0.85)) }
const shots = []
const times = at.split(',').map(Number)
if (!only) for (const s of [1.5, 3, 6, 9, 11.5, 14, 17, 19]) shots.push([`open ${s}`, await grab(s * 1000)])
for (const [k, n] of names.entries()) for (const take of [0, 1]) for (const s of times) shots.push([`${n} ${take} ${s}`, await grab(20000 + (k * 3 + take) * 4000 + s * 1000)])
if (!only) for (const s of [1, 5, 9, 14]) shots.push([`end ${s}`, await grab(20000 + LINES.length * 4000 + s * 1000)])
await p.setViewportSize({ width: 1932, height: 1100 })
const per = 6 * 8
for (let i = 0; i * per < shots.length; i++) {
  await p.setContent(`<style>body{margin:0;background:#333;display:grid;grid-template-columns:repeat(6,320px);gap:2px;font:11px sans-serif;color:#fff}div{position:relative}img{width:320px;display:block}b{position:absolute;left:3px;top:2px;background:#000a}</style>` + shots.slice(i * per, (i + 1) * per).map(([n, u]) => `<div><img src="${u}"><b>${n}</b></div>`).join(''))
  await p.waitForTimeout(200); await p.screenshot({ path: `${out}/sheet-${i}.png`, fullPage: true })
}
console.log(shots.length, 'pictures; errors:', errs.slice(0, 4)); await b.close()
