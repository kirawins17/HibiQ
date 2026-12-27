// Saved data from before 3.19 (old names) survives the update: settings, badges, keys and the remembered folder.
//   node tests/rename-keys.mjs http://127.0.0.1:5341
import { chromium } from '@playwright/test'
import { BASE } from './url.mjs'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const ctx = await b.newContext({ viewport: { width: 1300, height: 800 } }), p = await ctx.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(String(e)))
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`${BASE}/rename-keys.js`) // the same origin, without the app
await p.evaluate(async () => {
  localStorage.setItem('glow-lyrics.settings', JSON.stringify({ state: { style: 'karaoke', saved: [{ name: 'mine', preset: { app: 'glow-lyrics', v: 1, style: 'neon', settings: {} } }] }, version: 6 }))
  localStorage.setItem('glow-lyrics.achievements', JSON.stringify({ 'beat-it': 123 }))
  localStorage.setItem('gl.menuTab', '"text"'); localStorage.setItem('glow-lyrics.big', 'x'.repeat(3_000_000)) // more than half of what storage holds
  localStorage.setItem('someone.else', '1')
  await new Promise((res) => { const r = indexedDB.open('glow-lyrics-clips', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => { const t = r.result.transaction('h', 'readwrite'); t.objectStore('h').put({ name: 'My clips' }, 'dir'); t.oncomplete = () => { r.result.close(); res() } } })
})
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 }); await p.waitForTimeout(3500)
const s = await p.evaluate(() => ({ keys: Object.keys(localStorage), st: JSON.parse(localStorage.getItem('hibiq.settings') ?? '{}').state, ach: localStorage.getItem('hibiq.achievements'), tab: localStorage.getItem('hibiq.menuTab'), big: localStorage.getItem('hibiq.big')?.length, other: localStorage.getItem('someone.else') }))
ok(!s.keys.some((k) => /^(glow-lyrics|gl)\./.test(k)), 'no old name is left')
ok(s.st?.style === 'karaoke' && s.st.saved?.[0]?.name === 'mine', 'the style and the saved looks came over'); ok(JSON.parse(s.ach ?? '{}')['beat-it'] === 123, 'badges came over'); ok(s.tab === '"text"', 'the last menu page came over')
ok(s.big === 3_000_000, 'a very large entry came over whole'); ok(s.other === '1', "another program's entry is untouched")
const dir = await p.evaluate(async () => { const m = await import('/src/core/handleStore.ts'); const h = await m.handleStore('hibiq-clips', 'glow-lyrics-clips')('readonly', (x) => x.get('dir')); return { name: h?.name, dbs: (await indexedDB.databases()).map((d) => d.name) } })
ok(dir.name === 'My clips' && !dir.dbs.includes('glow-lyrics-clips'), `the remembered folder came over (${JSON.stringify(dir)})`)
await p.evaluate(() => localStorage.setItem('hibiq.menuTab', '"app"')); await p.reload(); await p.waitForTimeout(2000)
ok(await p.evaluate(() => localStorage.getItem('hibiq.menuTab')) === '"app"', 'and later starts change nothing')
ok(!errs.length, `no page errors ${errs.join(' | ')}`)
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
