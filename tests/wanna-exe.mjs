// Do I Wanna Know? in the real exe, over a real YouTube song: the takeover replaces the style, the badge
// drops with its ping and goes again, and the YouTube player stays on top and visible the whole time.
// Throwaway data, muted, bridge to other players off.   node tests/wanna-exe.mjs [exe] [outdir]
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
import { winSetRect } from './tauri-win32.mjs'
const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'
const out = process.argv[3] ?? 'reference/3.17/wanna'
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-wanna-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
winSetRect(app.child.pid, 'HibiQ', 80, 60, 1296, 839)
await w.mouse.move(700, 300)
await w.keyboard.press('/')
await w.getByRole('combobox', { name: 'Search any song' }).pressSequentially('blinding lights', { delay: 40 })
await sleep(1500)
await w.getByRole('option').first().click()
const ytTime = async () => { for (const f of w.frames()) if (f.url().startsWith('https://www.youtube.com/embed/')) return f.evaluate(() => document.querySelector('video')?.currentTime ?? 0).catch(() => 0); return 0 }
let t = 0
for (let i = 0; i < 40 && t < 3; i++) { await sleep(500); t = await ytTime() }
ok(t >= 3, `a YouTube song plays (t=${t.toFixed(1)} s)`)
await w.waitForFunction(() => typeof window.__hibiqEgg === 'function', null, { timeout: 15000 })

// the YouTube player: visible, and the topmost thing at its own centre
const tile = () => w.evaluate(() => {
  const y = document.querySelector('.yt-win'); if (!y) return { there: false }
  const r = y.getBoundingClientRect(), cs = getComputedStyle(y)
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
  return { there: true, visible: cs.visibility === 'visible' && +cs.opacity > 0.5 && r.width > 50, onTop: !!top && y.contains(top), w: Math.round(r.width) }
})
const clash = () => w.evaluate(() => { const b = document.querySelector('.ach-badge')?.getBoundingClientRect(); if (!b) return null; const g = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let hit = ''; for (let n; (n = g.nextNode());) { if (!n.data.trim() || n.parentElement.closest('.ach-badge, script, style')) continue; const cs = getComputedStyle(n.parentElement); if (cs.visibility === 'hidden' || parseFloat(cs.fontSize) < 30) continue; const r = document.createRange(); r.selectNodeContents(n); for (const q of r.getClientRects()) if (q.width > 2 && q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top) hit = n.data.trim() } return hit })
const before = await tile()
console.log('     tile before:', JSON.stringify(before))

// the films' clips are never in the page itself: keep hold of them, to see that they really play in the exe
await w.evaluate(() => { const make = document.createElement.bind(document); window.__clips = []; document.createElement = (t, o) => { const e = make(t, o); if (t === 'video') window.__clips.push(e); return e } })
const clipsPlay = async (m) => {
  await sleep(1500)
  // three seconds of it: there in nearly every look, and further on at the end (a clip that cannot seek falls back to 0)
  const seen = await w.evaluate(async () => {
    const by = new Map(); let n = 0
    for (; n < 30; n++) { for (const v of window.__clips) if (v.readyState >= 2 && !v.paused && !v.seeking) by.set(v, [...(by.get(v) ?? []), v.currentTime]); await new Promise((r) => setTimeout(r, 100)) }
    return [...by.values()].map((t) => ({ share: t.length / n, went: t[t.length - 1] - t[0] }))
  })
  ok(seen.some((x) => x.share > 0.8 && x.went > 1), `${m}: its film clips play (${seen.map((x) => `${Math.round(x.share * 100)} % of the time, ${x.went.toFixed(1)} s on`).join('; ') || 'none'})`)
  await w.evaluate(() => { window.__clips.length = 0 })
}
await w.evaluate(() => window.__hibiqEgg('do-i-wanna-know'))
await sleep(900)
ok(await w.locator('.egg-film[data-film="do-i-wanna-know"]').count() > 0, 'the takeover replaces the style')
ok(await w.locator('.ach-badge').count() === 1, 'the badge drops in')
const over = await clash()
ok(over === '', `the badge covers no big words${over ? `: "${over}"` : ''}`)
await w.screenshot({ path: join(out, 'takeover-badge.png') })
const during = await tile()
ok(!before.there || (during.visible && during.onTop), `the YouTube player stays visible and on top (${JSON.stringify(during)})`)
const stored = await w.evaluate(() => Object.keys(localStorage).filter((k) => /achiev/i.test(k)).map((k) => localStorage.getItem(k)).join(' '))
ok(stored.includes('do-i-wanna-know'), 'the achievement is saved')
await sleep(5000)
ok(await w.locator('.ach-badge').count() === 0, 'the badge goes again by itself')
await clipsPlay('Do I Wanna Know?')
await w.screenshot({ path: join(out, 'takeover.png') })
ok(await w.locator('.egg-film[data-film="do-i-wanna-know"]').count() > 0, 'and the takeover carries on with the song')
await w.evaluate(() => window.__hibiqEgg('do-i-wanna-know'))
await sleep(900)
ok(await w.locator('.ach-badge').count() === 0, 'a second time: no badge, it was already won')
// the other film drawn for a whole song: also over the YouTube song, with its own badge
await w.evaluate(() => window.__hibiqEgg('dooron-dooron'))
ok(await w.waitForSelector('.egg-film[data-film="dooron-dooron"] .film-cv', { timeout: 15000 }).then(() => true, () => false), 'Dooron Dooron: the film is there')
ok(await w.locator('.ach-badge').count() === 1, 'Dooron Dooron: its badge drops in')
await clipsPlay('Dooron Dooron')
await w.screenshot({ path: join(out, 'dooron.png') })
const over2 = await tile()
ok(!before.there || (over2.visible && over2.onTop), `Dooron Dooron: the YouTube player stays visible and on top (${JSON.stringify(over2)})`)
await app.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
