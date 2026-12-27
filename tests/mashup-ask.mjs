// A popular mashup of a song is offered as the song starts ("There's a mashup of this song. Play it
// now?"), without naming the other song; Yes plays it at once and the queue carries on after it, No is
// remembered for that song, and no answer means no.
//   URL=http://localhost:5341 node tests/mashup-ask.mjs
import { chromium } from 'playwright'
const URL_ = process.env.URL ?? 'http://localhost:5341'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const yt = (id, title, artist, durationMs) => ({ videoId: id, title, artist, rawTitle: `${artist} - ${title}`, channel: artist, thumb: '', durationMs })
const SONG = yt('60ItHLz5WEA', 'Levitating', 'Dua Lipa', 230000)
const PARTNER = yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000)
const MASH = { ...yt('JGwWNGJdvx8', 'Levitating (mashup)', 'Mashup Channel', 200000), rawTitle: 'Levitating x Dance The Night mashup' }

async function page(b, clear) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  await p.addInitScript(([clear, mash, partner]) => {
    if (clear && !sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear() }
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { djMix: true, autoTransitions: true, startupIntro: false }, version: 5 }))
    localStorage.setItem('hibiq.lastSource', 'desktop')
    window.__finds = 0
    window.__hibiqTransitions = { findMashup: async () => (window.__finds++, { mashup: mash, partner }) }
    window.__hibiqEndlessSources = { related: async () => Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, title: `Stand-in ${i}`, artist: `Artist ${i}`, durationMs: 200000, rank: 900000 - i })) }
    window.__hibiqEndlessResolve = async () => ({ videoId: 'dQw4w9WgXcQ', title: 'Faded', artist: 'Alan Walker', rawTitle: 'Alan Walker - Faded', channel: 'Alan Walker', thumb: '', durationMs: 212000 })
  }, [clear, MASH, PARTNER])
  await p.goto(URL_)
  await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 })
  await p.waitForTimeout(800)
  await p.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
  await p.waitForFunction(() => window.__hibiqSearchPlayer.getState().active, null, { timeout: 30000 })
  return p
}
const ask = (p) => p.locator('.mash-ask')

const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
// 1. Yes
let p = await page(b, true)
await ask(p).waitFor({ timeout: 15000 })
const said = await ask(p).innerText()
ok(/There's a mashup of this song\. Play it now\?/.test(said) && !/Dance The Night/.test(said), `asked, without naming the other song ("${said.replace(/\s+/g, ' ')}")`)
await p.mouse.move(640, 700)
await p.screenshot({ path: 'reference/3.14/mashup-ask.png' })
await ask(p).getByRole('button', { name: 'Yes' }).click()
await p.waitForTimeout(600)
let q = await p.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return { now: s.queue[s.index].title, tr: !!s.queue[s.index].transition, next: s.queue.slice(s.index + 1).map((x) => x.title) } })
ok(q.tr && q.now === 'Levitating (mashup)' && !q.next.includes('Dance The Night'), `Yes: the mashup plays at once (${JSON.stringify(q)})`)
await p.close()

// 2. No, remembered
p = await page(b, true)
await ask(p).waitFor({ timeout: 15000 })
await ask(p).getByRole('button', { name: 'No' }).click()
q = await p.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return s.queue.filter((x) => x.transition).length })
ok(q === 0, 'No: no mashup is queued')
const finds = await p.evaluate(() => window.__finds)
await p.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
await p.waitForTimeout(4000)
ok(!(await ask(p).count()) && (await p.evaluate(() => window.__finds)) === finds, 'No is remembered: that song is not asked about again')
await p.close()

// 3. no answer means no
p = await page(b, true)
await ask(p).waitFor({ timeout: 15000 })
await ask(p).waitFor({ state: 'detached', timeout: 30000 })
q = await p.evaluate(() => window.__hibiqSearchPlayer.getState().queue.filter((x) => x.transition).length)
ok(q === 0, 'no answer: the question goes away and nothing is queued')
await b.close()
process.exit(bad ? 1 : 0)
