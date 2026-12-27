// Car edit.
// Edits: plays COUNT (default 30) videos of the pool through the YouTube embeds (skipping ahead so it
// doesn't take an hour), checking each is landscape, offered at 1080p or better, fills the screen with
// no side bars (none in the player and none burned into the video), carries its creator tag, never
// repeats, never follows a video of the same creator or theme, and that no theme dominates the run.
// Then reloads the page (a new launch) and checks it starts on a video it has not played. Checks the
// lyric title effect, that Still is offered, and fps. (Still has its own test: caredit-still.mjs.)
//   node tests/caredit.mjs        (dev server on 127.0.0.1:5173; needs the internet for YouTube)
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { BASE } from './url.mjs'
mkdirSync('reference/caredit', { recursive: true })
// Full Chromium (new headless), not the default headless shell: the shell stops producing frames or
// crashes after some YouTube handovers (docs/perf.md, v2.11). Full Chromium and Electron don't.
const b = await chromium.launch({ channel: 'chromium', headless: !process.env.HEADED, args: ['--site-per-process', '--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
await p.addInitScript(() => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'caredit' }, version: 5 })) })
await p.goto(BASE)
await demo(p).click()

// ---- Edits
const pool = await p.evaluate(async () => (await import('/src/styles/caredit/pool.ts')).EDITS.map((e) => ({ id: e.id, creator: e.creator, event: e.event, aspect: e.aspect, energy: e.energy })))
const COUNT = +(process.env.COUNT ?? 30)
const byId = Object.fromEntries(pool.map((e) => [e.id, e]))
const played = []
const bars = []
let lastId = null
for (let n = 0; n < COUNT; n++) {
  // wait for the next video to be on screen and playing
  try {
    await p.waitForFunction((last) => { const s = window.__hibiqEdits?.now(); return s && s.started && s.id && s.id !== last && s.levels.length && s.slots[s.cur].on }, lastId, { timeout: 45000 })
  } catch (err) {
    console.log('STUCK', JSON.stringify(await p.evaluate(() => window.__hibiqEdits?.now())))
    throw err
  }
  await p.waitForTimeout(1200)
  const s = await p.evaluate(() => window.__hibiqEdits.now())
  const tag = await p.locator('.ce-tag').textContent().catch(() => '')
  const e = byId[s.id]
  const hd = s.levels.some((q) => ['hd1080', 'hd1440', 'hd2160', 'highres'].includes(q))
  const ratio = s.box.w / s.box.h
  const fills = s.box.w >= 1599 && s.box.h >= 899
  // burned-in pillarbox: the outer 4% strips both near-black with no highlights, at two moments
  await p.addStyleTag({ content: '.ed-grade,.ed-lyrics,.ce-tag,.drive-chip,.transport,.menu-btn,.edge,.ambient{visibility:hidden!important}' })
  let pill = true
  for (const t of [0, 1]) {
    if (t) await p.waitForTimeout(1500)
    const f = `reference/caredit/v${n}.png`
    try {
      await p.screenshot({ path: f, timeout: 15000 })
    } catch (err) {
      const alive = await Promise.race([p.evaluate(() => ({ t: performance.now(), raf: new Promise((r) => requestAnimationFrame(() => r(1))) })).then(() => 'js ok'), new Promise((r) => setTimeout(() => r('js frozen'), 5000))])
      const raf = await Promise.race([p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r('frames ok')))), new Promise((r) => setTimeout(() => r('no frames'), 5000))])
      console.log('SCREENSHOT TIMEOUT', alive, raf)
      throw err
    }
    const out = spawnSync('ffmpeg', ['-v', 'info', '-i', f, '-filter_complex', '[0]split=5[a][b][c][d][e];[a]crop=60:500:14:200,signalstats,metadata=print:key=lavfi.signalstats.YMAX[x];[b]crop=60:500:1526:200,signalstats,metadata=print:key=lavfi.signalstats.YMAX[y];[c]crop=800:40:400:12,signalstats,metadata=print:key=lavfi.signalstats.YMAX[z];[d]crop=800:40:400:848,signalstats,metadata=print:key=lavfi.signalstats.YMAX[w];[e]crop=600:300:500:300,signalstats,metadata=print:key=lavfi.signalstats.YMAX[v]', '-map', '[x]', '-f', 'null', '-', '-map', '[y]', '-f', 'null', '-', '-map', '[z]', '-f', 'null', '-', '-map', '[w]', '-f', 'null', '-', '-map', '[v]', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
    const ymax = [...out.matchAll(/YMAX=(\d+)/g)].map((m) => +m[1])
    // side bars (left and right both black) or letterbox (top and bottom both black)
    // a dark frame (an intro card, a night shot) is no evidence: the picture itself must have light
    if (!(ymax.length === 5 && ymax[4] > 60 && ((ymax[0] < 30 && ymax[1] < 30) || (ymax[2] < 30 && ymax[3] < 30)))) pill = false
  }
  await p.evaluate(() => document.querySelectorAll('style').forEach((st) => st.textContent?.includes('.ed-grade,.ed-lyrics') && st.remove()))
  if (pill) bars.push(s.id)
  played.push(s.id)
  console.log(`${String(n + 1).padStart(2)} ${s.id} @${e?.creator} q=${s.quality} levels=${s.levels[0]} box=${Math.round(s.box.w)}x${Math.round(s.box.h)} tag="${tag?.trim()}" ${pill ? 'BARS IN THE PICTURE' : ''}`)
  ok(!!e && e.aspect > 1.3 && hd && fills && tag.includes(e.creator), `#${n + 1} ${s.id}: landscape (${ratio.toFixed(2)}), 1080p+ offered, fills the screen, tagged @${e?.creator}`)
  lastId = s.id
  // the refresh button beside Edits asks for another one, like the end of a video does (every third play)
  if (n % 3 === 2) { await p.mouse.move(700, 400); await p.mouse.move(60, 40); await p.locator('.ce-refresh').click() } else await p.evaluate(() => window.__hibiqEdits.skip())
}
ok(new Set(played).size === COUNT, `${COUNT} plays, no repeats (${new Set(played).size} distinct of a pool of ${pool.length})`)
const clash = played.filter((id, i) => i && (byId[id].creator === byId[played[i - 1]].creator || byId[id].event === byId[played[i - 1]].event))
ok(clash.length === 0, `no creator or theme back to back${clash.length ? ': ' + clash.join(', ') : ''}`)
const run = (e) => { let best = 0, k = 0; for (const id of played) best = Math.max(best, (k = byId[id].energy === e ? k + 1 : 0)); return best }
ok(run('calm') <= 1 && run('drift') <= 2, `energy alternates: calm runs of ${run('calm')} (max 1), drift runs of ${run('drift')} (max 2); ${played.filter((id) => byId[id].energy === 'calm').length} of ${COUNT} calm`)
const themes = {}
for (const id of played) themes[byId[id].event] = (themes[byId[id].event] ?? 0) + 1
ok(Math.max(...Object.values(themes)) <= Math.ceil(COUNT * 0.25), `no theme dominates: ${JSON.stringify(themes)}`)
const skipped = await p.evaluate(() => window.__hibiqCarEdit?.skipped() ?? [])
console.log('skipped by the player:', JSON.stringify(skipped))
ok(bars.length === 0, `no video has bars burned into the frame${bars.length ? ': ' + bars.join(', ') : ''}`)
writeFileSync('reference/caredit/edits-played.json', JSON.stringify({ played, bars, skipped }, null, 1))

// a new launch: the history is kept, so it starts on something not yet played
await p.reload()
await demo(p).click()
await p.waitForFunction(() => { const s = window.__hibiqEdits?.now(); return s && s.started && s.id && s.slots[s.cur].on }, null, { timeout: 60000 })
const relaunch = await p.evaluate(() => window.__hibiqEdits.now().id)
ok(!played.includes(relaunch), `a new launch starts on an unplayed video (${relaunch})`)

// the lyric title (between lines there is none: wait for the next)
await p.waitForSelector('.ed-line', { timeout: 60000 })
const fx = await p.evaluate(() => { const l = document.querySelector('.ed-line:not(.out)'); if (!l) return null; const c = getComputedStyle(l); const a = getComputedStyle(l, '::before'); return { text: l.dataset.text, font: c.fontStyle + ' ' + c.fontWeight, transform: c.transform, before: a.content, words: l.querySelectorAll('span[data-t]').length } })
ok(fx && fx.font === 'normal 700' && fx.transform === 'none' && fx.before === 'none' && fx.words > 0, `lyric: upright, no skew, no glitch layers, word spans (${JSON.stringify(fx)})`)
await p.screenshot({ path: 'reference/caredit/edits.png' })

ok((await p.getByRole('button', { name: 'Still', exact: true }).count()) === 1, 'Still mode is offered')
const fps = await p.evaluate(() => new Promise((r) => { const ts = []; const s = performance.now(); const f = (t) => { ts.push(t); t - s < 3000 ? requestAnimationFrame(f) : r(Math.round((ts.length - 1) * 1000 / (ts.at(-1) - ts[0]))) }; requestAnimationFrame(f) }))
ok(fps >= 55, `Edits run at ${fps} fps`)
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '))
await b.close()
process.exit(fails ? 1 : 0)
