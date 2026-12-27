// Ku Lo Sa with Camila Cabello: the takeover, its badge, its clip in step with the song, and clean leaving.
//   npx vite --port 5364 --strictPort, then: node tests/kulosa.mjs http://127.0.0.1:5364 [shots | only-shots]
// Uses Edge (H.264 for the clip). Writes frames to tests/shots/kulosa/.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { BASE, args } from './url.mjs'
import { boot, play, seek, songAt, COLLAB, SOLO, OTHER } from './kulosa-lib.mjs'

const OUT = 'tests/shots/kulosa'
mkdirSync(`${OUT}/dense`, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })

async function open(w, h, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, ...opts })
  const p = await ctx.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text()))
  // a clip load cut short by leaving is aborted on purpose
  p.on('requestfailed', (r) => !/__nowplaying|lrclib|ytimg|youtube|googleapis/.test(r.url()) && !(r.url().startsWith('blob:') && /ABORTED/.test(r.failure()?.errorText ?? '')) && errs.push(`request failed ${r.url()} ${r.failure()?.errorText}`))
  // count WebGL contexts so leaving can be checked
  await p.addInitScript(() => {
    window.__gls = []
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (k, o) { const c = get.call(this, k, o); if (c && /webgl/.test(k)) window.__gls.push({ c, el: this }); return c }
  })
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await p.waitForTimeout(2500)
  await boot(p)
  await p.evaluate(() => { window.__settings.getState().setStyle('karaoke'); window.__k.ach.resetAchievements?.() })
  return { p, ctx, errs }
}
const scene = (p) => p.evaluate(() => { const k = document.querySelector('.kulosa'); return k ? { phase: k.dataset.phase, song: +k.dataset.song, still: k.classList.contains('still'), wrap: k.closest('.style-wrap')?.dataset.id } : null })
const wrapId = (p) => p.evaluate(() => [...document.querySelectorAll('.style-wrap')].map((e) => e.dataset.id).pop() ?? null)
const vid = (p) => p.evaluate(() => { const v = document.querySelector('.kulosa video'); return v ? { t: v.currentTime, paused: v.paused, rate: v.playbackRate, ready: v.readyState, sync: +document.querySelector('.kulosa').dataset.sync, clip: document.querySelector('.kulosa').dataset.clip } : null })
const clipWant = (song) => (song - 88.9) * 1.1 - 0.5

// ---------- 1. matching, takeover, badge, leaving ----------
const only = args.includes('only-shots')
if (!only) {
  const { p, errs } = await open(1153, 673)
  await play(p, OTHER, 20); await wait(3000)
  ok((await wrapId(p)) === 'karaoke' && !(await scene(p)), 'another song plays in the owner\'s style')
  await play(p, SOLO, 20); await wait(1500)
  ok(!(await scene(p)) && (await wrapId(p)) === 'karaoke', 'the solo Ku Lo Sa does not take over')
  await play(p, COLLAB, 20); await wait(1500)
  const s1 = await scene(p)
  ok(s1?.wrap === 'ku-lo-sa', `the collab takes over from Karaoke ${JSON.stringify(s1)}`)
  ok(await p.locator('.ach-badge').isVisible(), 'the badge shows on the first play')
  const first = await p.evaluate(() => JSON.parse(localStorage.getItem('hibiq.achievements') ?? '{}')['ku-lo-sa'])
  await p.screenshot({ path: `${OUT}/badge-1153.png` })
  await wait(5200)
  ok(!(await p.locator('.ach-badge').count()), 'the badge leaves by itself')
  await play(p, OTHER, 30); await wait(1500)
  ok(!(await scene(p)) && (await wrapId(p)) === 'karaoke', 'a song change gives the owner\'s style back')
  await play(p, { ...COLLAB, id: 'test:kulosa-2' }, 10); await wait(1500)
  ok(await p.locator('.ach-badge').isVisible(), 'the badge shows again on the next play')
  const second = await p.evaluate(() => JSON.parse(localStorage.getItem('hibiq.achievements') ?? '{}')['ku-lo-sa'])
  ok(first && first === second, 'the unlock is recorded once')
  // the same song reported again under a new id keeps the scene
  await p.evaluate(() => window.__k.eggs.useEggStage.setState({ badge: null }))
  await p.evaluate((t) => window.__playback.getState().set({ track: t }), { ...COLLAB, id: 'yt:kulosa-video' }); await wait(1200)
  ok(!!(await scene(p)) && !(await p.locator('.ach-badge').count()), 'the same song under a new id keeps the scene, no second badge')
  for (const st of ['loading', 'none']) {
    await play(p, OTHER, 5); await wait(900)
    await play(p, { ...COLLAB, id: `test:kulosa-${st}` }, 40, st); await wait(1500)
    ok(!!(await scene(p)), `the scene runs with lyrics ${st}`)
  }
  await p.evaluate(() => window.__playback.getState().set({ mode: 'none', track: null, playing: false })); await wait(1200)
  ok(!(await scene(p)), 'the scene leaves when the source goes away')
  const leak = await p.evaluate(() => ({ gl: window.__gls.filter((g) => !g.c.isContextLost() && !g.el.isConnected && g.el.classList.contains('kl-sky')).length, live: window.__gls.filter((g) => g.el.classList.contains('kl-sky') && !g.c.isContextLost()).length, video: document.querySelectorAll('.kulosa video').length }))
  ok(leak.gl === 0 && leak.live === 0 && leak.video === 0, `nothing left after leaving ${JSON.stringify(leak)}`)
  ok(!errs.length, `no console errors ${errs.slice(0, 4).join(' | ')}`)
  await p.close()
}

// ---------- 2. the clip in step with the song, pause, seeks ----------
{
  const { p, errs } = await open(1920, 1080)
  // land early and let the clip arrive: it is 10 MB, and in a real song it has a minute and a half
  await play(p, COLLAB, 70); const asked = Date.now()
  await p.waitForFunction(() => document.querySelector('.kl-vid')?.readyState >= 1, null, { timeout: 15000 }).catch(() => {})
  ok(Date.now() - asked < 10000, `the clip arrives in time (${Date.now() - asked} ms)`)
  await p.evaluate(() => window.__k.eggs.useEggStage.setState({ badge: null }))
  await seek(p, 88.8, true)
  const samples = []
  const t0 = Date.now()
  while (Date.now() - t0 < 15500) {
    const s = await songAt(p)
    const v = await vid(p)
    if (s > 90.6 && s < 102.3 && v) samples.push({ s, sync: v.sync, t: v.t, err: v.t - clipWant(s), clip: v.clip, rate: v.rate })
    await wait(120)
  }
  const errsMs = samples.map((x) => Math.abs(x.sync)).filter(Number.isFinite).sort((a, b) => a - b)
  const med = errsMs[Math.floor(errsMs.length / 2)]
  const p95 = errsMs[Math.floor(errsMs.length * 0.95)]
  const adv = samples.length > 2 && samples.at(-1).t - samples[0].t > 8
  ok(adv, `the clip really played (${samples[0]?.t.toFixed(2)} to ${samples.at(-1)?.t.toFixed(2)} s, ${samples.length} samples)`)
  ok(med < 50 && p95 < 120, `sync error while playing: median ${med} ms, p95 ${p95} ms (presented frames)`)
  const off = samples.filter((x) => x.clip !== 'on')
  ok(!off.length, `the clip was on screen all through the edit ${JSON.stringify(off.slice(0, 3))}`)
  const after = await scene(p)
  ok(after?.phase === 'sky' && after.song > 103, `back on the sky after the edit (${JSON.stringify(after)})`)

  await seek(p, 95, true); await wait(1500)
  await seek(p, await songAt(p), false); await wait(600)
  const pa = await vid(p); const s0 = await scene(p); await wait(1000); const s1 = await scene(p); const pb = await vid(p)
  ok(pa.paused && Math.abs(pa.t - pb.t) < 0.01 && s0.song === s1.song, `pause holds the clip and the scene (${pa.t.toFixed(3)} ${pb.t.toFixed(3)})`)
  ok(Math.abs(pa.t - clipWant(s0.song)) < 0.08, `paused on the right frame (off ${((pa.t - clipWant(s0.song)) * 1000).toFixed(0)} ms)`)
  await seek(p, s1.song, true); await wait(1000)
  const r = await vid(p)
  ok(!r.paused && Math.abs(r.t - clipWant(await songAt(p))) < 0.1, `resume continues in step (${((r.t - clipWant(await songAt(p))) * 1000).toFixed(0)} ms)`)
  for (const [from, to, name] of [[70, 93, 'into'], [93, 99.5, 'inside'], [99.5, 115, 'out of']]) {
    await seek(p, from, true); await wait(800)
    await seek(p, to, true); await wait(450)
    const s = await scene(p); const v = await vid(p)
    const inEdit = to > 89.9 && to < 102.5
    const good = inEdit ? s.phase === 'edit' && Math.abs(v.t - clipWant(await songAt(p))) < 0.15 : s.phase === 'sky' && v.paused
    ok(good, `seek ${name} the edit: ${JSON.stringify({ phase: s.phase, t: v.t.toFixed(2), want: clipWant(await songAt(p)).toFixed(2) })}`)
  }
  ok(!errs.length, `no console errors ${errs.slice(0, 4).join(' | ')}`)

  // dense frames, 12 a second, paused on each so every one is exact
  if (args.includes('shots') || only) {
    await seek(p, 89, true); await wait(1500)
    const frames = []
    for (let i = 0; ; i++) {
      const t = 89.5 + i / 12
      if (t > 104) break
      await seek(p, t, false); await p.waitForTimeout(i % 12 === 0 ? 260 : 130)
      const f = `${OUT}/dense/f${String(i).padStart(3, '0')}.png`
      await p.screenshot({ path: f, scale: 'css' })
      frames.push(f)
    }
    for (let k = 0; k * 48 < frames.length; k++) {
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-start_number', String(k * 48), '-i', `${OUT}/dense/f%03d.png`, '-frames:v', '1', '-vf', "scale=320:-1,tile=8x6", `${OUT}/edit-sheet-${k + 1}.png`])
    }
    for (const t of [5, 20, 45, 70, 110, 140]) {
      await seek(p, t - 1, true); await wait(1100); await seek(p, t, false); await wait(500)
      await p.screenshot({ path: `${OUT}/still-${t}.png` })
    }
  }
  await p.close()
}

// ---------- 3. every size: fills the window, words inside and readable, in the sky and in the edit ----------
const lum = (r, g, bb) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bb) }
const ratio = (a, c) => (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05)
for (const [w, h] of only ? [] : [[600, 700], [800, 600], [1153, 673], [1920, 1080], [2560, 1080]]) {
  const { p, errs } = await open(w, h)
  await play(p, COLLAB, 19); await wait(1600)
  await p.evaluate(() => window.__k.eggs.useEggStage.setState({ badge: null }))
  await seek(p, 20.5, false); await wait(700)
  const m = await p.evaluate(() => {
    const k = document.querySelector('.kulosa').getBoundingClientRect()
    const wds = document.querySelector('.kl-main')?.getBoundingClientRect()
    return { k: [k.left, k.top, k.width, k.height], words: wds && [wds.left, wds.top, wds.right, wds.bottom], gl: !!document.querySelector('canvas.kl-sky') && document.querySelector('.kl-fallback').hidden }
  })
  ok(m.k[0] === 0 && m.k[1] === 0 && m.k[2] === w && m.k[3] === h, `${w}x${h}: the scene fills the window`)
  ok(m.words && m.words[0] >= 0 && m.words[2] <= w && m.words[1] >= 0 && m.words[3] <= h, `${w}x${h}: the line is inside the window ${JSON.stringify(m.words?.map(Math.round))}`)
  ok(m.gl, `${w}x${h}: the WebGL sky is up`)
  // contrast: the sky right behind the words, with the words hidden
  await p.screenshot({ path: `${OUT}/size-${w}x${h}.png` })
  await p.addStyleTag({ content: '.kl-words{visibility:hidden!important}' }); await wait(200)
  const buf = await p.screenshot({ clip: { x: Math.max(0, m.words[0]), y: Math.max(0, m.words[1]), width: Math.min(w, m.words[2]) - Math.max(0, m.words[0]), height: m.words[3] - m.words[1] } })
  const worst = await p.evaluate(async ({ src, ink }) => {
    const im = new Image(); im.src = src; await im.decode()
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height
    const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
    const lum = (r, g, b) => 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    let w = 99
    // the sky only: an ink speck drifting through is not the background
    for (let i = 0; i < d.length; i += 16) { const L = lum(d[i], d[i + 1], d[i + 2]); if (L < 0.3) continue; for (const k of ink) w = Math.min(w, (Math.max(L, k) + 0.05) / (Math.min(L, k) + 0.05)) }
    return w
  }, { src: 'data:image/png;base64,' + buf.toString('base64'), ink: [lum(0x42, 0x46, 0x4f), lum(0x14, 0x16, 0x1b)] })
  ok(worst >= 4.5, `${w}x${h}: words at least 4.5:1 over the sky behind them (worst ${worst.toFixed(2)})`)
  await p.addStyleTag({ content: '.kl-words{visibility:visible!important}' })
  // the edit: the line inside the window on every cut, lettered the same on every one
  const bad = []
  let lettered = 0, seen = 0
  await seek(p, 90.5, true); await wait(900)
  for (let t = 90.45; t < 102.4; t += 0.3) {
    await seek(p, t, false); await wait(110)
    // the letters' own box, and their lettering: an ink outline under a white fill laid over it
    const r = await p.evaluate(() => {
      const ws = [...document.querySelectorAll('.kl-words.night .kl-main .kl-w')]
      const rs = ws.map((e) => e.getBoundingClientRect())
      const ok = ws.every((e) => getComputedStyle(e).textShadow.split('rgb(').length > 16 && getComputedStyle(e, '::after').content === JSON.stringify(e.dataset.t))
      return { ok, b: rs.length ? [Math.min(...rs.map((q) => q.left)), Math.min(...rs.map((q) => q.top)), Math.max(...rs.map((q) => q.right)), Math.max(...rs.map((q) => q.bottom))] : null }
    })
    if (!r.b) continue
    seen++; if (r.ok) lettered++
    if (r.b[0] < -1 || r.b[1] < -1 || r.b[2] > w + 1 || r.b[3] > h + 1) bad.push({ t: +t.toFixed(2), b: r.b.map(Math.round) })
  }
  ok(!bad.length, `${w}x${h}: the edit's line stays in the window ${JSON.stringify(bad.slice(0, 2))}`)
  ok(seen > 10 && lettered === seen, `${w}x${h}: the edit's words are lettered (ink outline, white fill on top) every time (${lettered}/${seen})`)
  await seek(p, 94.3, false); await wait(400)
  await p.screenshot({ path: `${OUT}/size-${w}x${h}-edit.png` })
  ok(!errs.length, `${w}x${h}: no console errors ${errs.slice(0, 3).join(' | ')}`)
  await p.close()
}

// ---------- 4. reduced motion: the still picture and the words, no clip ----------
if (!only) {
  const { p, errs } = await open(1153, 673, { reducedMotion: 'reduce' })
  await play(p, COLLAB, 94); await wait(1500)
  const r = await p.evaluate(() => ({ still: document.querySelector('.kulosa')?.classList.contains('still'), canvas: document.querySelectorAll('.kulosa canvas').length, video: document.querySelectorAll('.kulosa video').length, img: document.querySelector('.kl-fallback img')?.complete }))
  ok(r.still && !r.canvas && !r.video && r.img, `reduced motion: still picture, no clip ${JSON.stringify(r)}`)
  await p.screenshot({ path: `${OUT}/reduced.png` })
  ok(!errs.length, `reduced: no console errors ${errs.slice(0, 3).join(' | ')}`)
  await p.close()
}

// ---------- 5. the app's own controls over the scene: dock, player bar, Esc menu, album view, the YouTube tile layer ----------
if (!only) {
  const { p, ctx, errs } = await open(1153, 673)
  // whoever answers a click at the middle of el: it must be el itself, never the scene
  const onTop = (sel) => p.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return 'missing'; const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return el.contains(top) ? 'ok' : top?.className ?? 'nothing' }, sel)
  for (const [at, name] of [[20, 'sky'], [94.3, 'edit']]) {
    await play(p, COLLAB, at); await wait(1800)
    ok((await scene(p))?.phase === name, `in the ${name}`)
    await p.mouse.move(576, 600); await wait(600) // the bar hides when idle, as in every style
    for (const sel of ['.dock-art', '.transport-buttons', '.transport-seek']) { const r = await onTop(sel); ok(r === 'ok', `${name}: ${sel} is not covered (${r})`) }
    // a stand-in at the YouTube window's layer (fixed, z 95) must stay on top of the scene
    const yt = await p.evaluate(() => { const d = document.createElement('div'); d.className = 'yt-win-probe'; d.style.cssText = 'position:fixed;z-index:95;right:20px;top:80px;width:356px;height:200px'; document.body.append(d); const r = d.getBoundingClientRect(); const top = document.elementFromPoint(r.x + 100, r.y + 100); d.remove(); return top === d })
    ok(yt, `${name}: nothing in the scene rises over the YouTube window's layer`)
    await p.keyboard.press('Escape'); await wait(700)
    ok(await p.locator('#hibiq-menu').isVisible(), `${name}: Esc opens the menu`)
    await p.keyboard.press('Escape'); await wait(1500)
    ok(!(await p.locator('#hibiq-menu').isVisible()) && (await scene(p))?.wrap === 'ku-lo-sa', `${name}: Esc closes it and the scene carries on`)
    await p.locator('.dock-art').click(); await wait(1500)
    ok(!(await scene(p)) && await p.locator('.dock-art.on').count() === 1, `${name}: the album view opens over it`)
    if (name === 'edit') await p.screenshot({ path: `${OUT}/album-over-edit.png` })
    await p.keyboard.press('Escape'); await wait(1500)
    ok((await scene(p))?.wrap === 'ku-lo-sa', `${name}: Esc closes the album and the scene comes back`)
    await p.screenshot({ path: `${OUT}/controls-${name}.png` })
  }
  ok(!errs.length, `no console errors ${errs.join(' | ')}`)
  await ctx.close()
}

await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
