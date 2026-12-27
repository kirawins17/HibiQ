// The lyrics status pill and lookup while PAUSED: a paused song still gets its lyrics found and shown,
// with "Finding lyrics" then "Lyrics found"; an unknown song shows "No lyrics available" + Retry.
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1400, height: 860 } })
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'karaoke' }, version: 5 })) } })
await p.goto(process.env.URL ?? 'http://127.0.0.1:5173')
await p.waitForTimeout(800)
const play = (title, artist, durationMs) =>
  p.evaluate(({ title, artist, durationMs }) => import('/src/core/session.ts').then((m) => m.startExternal({ track: { id: `t:${title}`, title, artist, album: '', durationMs }, position: () => 30000, playing: () => false, toggle: () => {}, seek: () => {} })), { title, artist, durationMs })

await play('Heat Waves', 'Some Uploader', 238000) // paused the whole time
await p.waitForSelector('.lyrics-pill', { timeout: 5000 }).catch(() => {})
const t1 = await p.locator('.lyrics-pill').textContent().catch(() => '')
ok(/Finding lyrics|Lyrics found/.test(t1), `pill appears while searching (${t1})`)
await p.waitForFunction(() => window.__hibiqProbe?.().lyrics === 'ready' || document.querySelector('.karaoke-list'), null, { timeout: 20000 }).catch(() => {})
await p.waitForTimeout(600)
const t2 = await p.locator('.lyrics-pill').textContent().catch(() => '')
const shown = (await p.locator('.karaoke-list, .scroll-plane').count()) > 0
ok(shown, 'lyrics on screen while the song is paused')
ok(/Lyrics found/.test(t2), `"Lyrics found" (${t2})`)
await p.screenshot({ path: 'reference/lyrics-pill-found.png' })
await p.waitForTimeout(4600)
ok((await p.locator('.lyrics-pill').count()) === 0, 'the found pill leaves on its own')

await play('Zzqx Nonexistent Tune', 'Nobody', 151000)
await p.waitForTimeout(8000)
const t3 = await p.locator('.lyrics-pill').textContent().catch(() => '')
ok(/No lyrics available/.test(t3), `unknown song: "${t3}"`)
ok(await p.getByRole('button', { name: 'Search for the lyrics again' }).isVisible(), 'Retry button')
await p.screenshot({ path: 'reference/lyrics-pill-none.png' })
await b.close()
process.exit(fails ? 1 : 0)
