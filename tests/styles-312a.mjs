// 3.12 stage 7, part A: the same pictures and the same measurements for any build, so two can be compared.
//   BASE=http://127.0.0.1:5391 node tests/styles-312a.mjs shots neon,vinyl --out reference/3.12/styles-a/after [--cases demo,hindi] [--sizes 1280x800]
//   BASE=http://127.0.0.1:5391 node tests/styles-312a.mjs perf neon,vinyl,depth
//   BASE=http://127.0.0.1:5391 node tests/styles-312a.mjs intro caredit   (Car edit's opening credits, frame by frame)
// Needs a dev server (it swaps lyrics in through /src modules). Muted, throwaway profile, and the
// now-playing bridge is blocked so nothing else playing on this PC is ever touched.
import { demo } from './_demo.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'

const [cmd = 'shots', ids = 'neon'] = process.argv.slice(2).filter((a) => !a.startsWith('http'))
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const STYLES = ids.split(',')
const SIZES = arg('sizes', '1280x800,900x600,600x900').split(',').map((s) => s.split('x').map(Number))
const gpu = ['--mute-audio', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// each case: lyrics (null = the demo's own), where to stand, and what is different about the song or the app
const rep = (a) => Array.from({ length: 14 }, (_, i) => `[00:${String(2 + i * 4).padStart(2, '0')}.00]${a[i % a.length]}`).join('\n')
export const CASES = {
  demo: { at: 38.6 },
  long: { at: 39.4, lrc: rep(['I keep the engine running underneath a thousand windows while the whole wide city sleeps and never wonders where we are', 'And every single streetlight on the avenue remembers all the promises we made before the summer ended']) },
  short: { at: 39.4, lrc: rep(['Hey', 'Oh no', 'Stay']) },
  hindi: { at: 39.4, lrc: rep(['तेरी गलियों में रात ठहर जाती है', 'चाँद भी धीरे से मुस्कुराता है', 'दिल की बात होंठों तक आती है']) },
  korean: { at: 39.4, lrc: rep(['밤하늘 아래 우리 둘이 걸어가', '네온 불빛이 물 위에 번져', '멈추지 말아 줘 이 순간을']) },
  japanese: { at: 39.4, lrc: rep(['夜の街に光が揺れている', 'あなたの声が聞こえた気がした', '朝が来るまでここにいて']) },
  nocover: { at: 38.6, nocover: true },
  reduced: { at: 38.6, reduced: true },
  song2: { at: 38.6, id: 'song-2' },
  song3: { at: 38.6, id: 'song-3' },
  song4: { at: 38.6, id: 'song-5' },
}
const cases = arg('cases', Object.keys(CASES).join(',')).split(',')

export async function open(b, style, [width, height], c = {}) {
  const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: c.reduced ? 'reduce' : 'no-preference' })
  const p = await ctx.newPage()
  p.errs = []
  p.on('pageerror', (e) => p.errs.push(e.message))
  p.on('console', (m) => (m.type() === 'error' || /ERROR: 0:|GL_INVALID/.test(m.text())) && !/Failed to load resource|ERR_/.test(m.text()) && p.errs.push(m.text().slice(0, 300)))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((style) => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style, startupIntro: false }, version: 5 })) }, style)
  await p.goto(BASE, { timeout: 120000, waitUntil: 'domcontentloaded' })
  await demo(p).click({ timeout: 90000 })
  await p.waitForFunction(() => window.__playback?.getState().lyrics.status === 'ready')
  await p.evaluate(async ({ lrc, nocover, id, title }) => {
    const { usePlayback } = await import('/src/state/playback.ts')
    const { lyricsFromLrc } = await import('/src/core/lyrics/lrc.ts')
    const st = usePlayback.getState()
    const set = {}
    if (lrc) set.lyrics = { status: 'ready', lyrics: lyricsFromLrc(lrc, 'local', 90000) }
    if (lrc || nocover || id) set.track = { ...st.track, id: id ?? 'test:' + (lrc ?? 'x').length, title: title ?? st.track.title, ...(nocover ? { artUrl: undefined } : {}) }
    usePlayback.setState(set)
  }, { lrc: c.lrc, nocover: c.nocover, id: c.id, title: c.title })
  return p
}
export const seek = (p, s) => p.evaluate(async (ms) => { const { clock } = await import('/src/core/clock.ts'); clock.sync(ms, true, performance.now(), true) }, s * 1000)

if (cmd === 'shots') {
  const out = arg('out', 'reference/3.12/styles-a/after')
  const b = await chromium.launch({ args: gpu })
  let bad = 0
  const jobs = STYLES.flatMap((style) => SIZES.flatMap((size) => cases.map((name) => ({ style, size, name }))))
  const one = async ({ style, size, name }) => {
    mkdirSync(join(out, style), { recursive: true })
    const c = CASES[name]
    const p = await open(b, style, size, c)
    await seek(p, c.at - 8)
    await sleep(8000)
    await p.mouse.move(size[0] / 2, size[1] / 2); await p.mouse.move(size[0] / 2 + 4, size[1] / 2 + 3)
    await sleep(450)
    await p.screenshot({ path: join(out, style, `${size.join('x')}-${name}.png`) })
    if (p.errs.length) { bad++; console.log('ERRORS', style, size.join('x'), name, [...new Set(p.errs)].slice(0, 3).join(' | ')) }
    await p.context().close()
  }
  await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = jobs.shift()); ) await one(j).catch((e) => (bad++, console.log('FAILED', JSON.stringify(j), e.message.split('\n')[0]))) }))
  await b.close()
  console.log(bad ? `${bad} pages had errors` : 'no page errors')
}

if (cmd === 'perf') {
  // frames: how long a frame takes with the display's rate limit off (everything a frame costs, CPU and GPU).
  // cpu: processor time of the whole browser at the normal rate, in % of one core. Median of 3 runs each.
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1]
  const size = SIZES.length === 1 ? SIZES[0] : [1600, 900]
  const rows = []
  for (const style of STYLES) {
    const r = { style, size: size.join('x') }
    for (const free of [true, false]) {
      const got = []
      for (let i = 0; i < 3; i++) {
        const b = await chromium.launch({ args: [...gpu, ...(free ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] })
        const p = await open(b, style, size)
        await p.evaluate((s) => window.__hibiqGpu.tiers.set(s, 0), style)
        await seek(p, 22)
        await sleep(6000)
        const cdp = await b.newBrowserCDPSession()
        const cpu = async () => (await cdp.send('SystemInfo.getProcessInfo')).processInfo.reduce((a, x) => a + x.cpuTime, 0)
        const c0 = await cpu(), t0 = performance.now()
        const n = await p.evaluate(() => new Promise((res) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 8000 ? requestAnimationFrame(f) : res((performance.now() - t) / n) }; requestAnimationFrame(f) }))
        got.push(free ? n : { cpu: (100 * 1000 * ((await cpu()) - c0)) / (performance.now() - t0), n })
        r.tier = await p.evaluate(() => window.__hibiqGpu.quality.tier)
        await b.close()
      }
      if (free) r.frameMs = +med(got).toFixed(2)
      else (r.cpuPct = +med(got.map((x) => x.cpu)).toFixed(1)), (r.fps = +(1000 / med(got.map((x) => x.n))).toFixed(1))
    }
    rows.push(r)
    console.log(JSON.stringify(r))
  }
  if (arg('json')) writeFileSync(arg('json'), JSON.stringify(rows, null, 1))
}

// the opening credits play when Car edit is picked: held still at each moment, then checked to end by themselves
if (cmd === 'intro') {
  const out = join(arg('out', 'reference/3.12/styles-a/after'), 'caredit-intro')
  mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: gpu })
  let bad = 0
  const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
  const times = arg('at', '450,800,1250,1600,2800,3950').split(',').map(Number)
  const pick = (p) => p.evaluate(() => window.__hibiqSetStyle('caredit'))
  for (const reduced of [false, true]) for (const size of SIZES) {
    const p = await open(b, 'karaoke', size, { reduced })
    ok(!(await p.locator('.ci').count()), `${size.join('x')}${reduced ? ' reduced' : ''}: nothing before Car edit is picked`)
    // hold the run open: drop the timer that ends it
    await p.evaluate(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => (ms > 3900 && ms <= 4400 ? 0 : st(f, ms, ...a)) })
    await pick(p)
    await p.locator('.ci').waitFor({ state: 'attached', timeout: 30000 })
    for (const t of reduced ? [2000] : times) {
      await p.evaluate((t) => document.querySelector('.ci').getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = t }), t)
      await sleep(120)
      await p.screenshot({ path: join(out, `${size.join('x')}-${reduced ? 'reduced' : t}.png`) })
      if (t !== 2800 && !reduced) continue
      const fit = await p.evaluate(() => { const bar = document.querySelector('.transport')?.getBoundingClientRect().top ?? innerHeight; const c = document.querySelector('.ci-card').getBoundingClientRect(); const n = [...document.querySelectorAll('.ci-names span')].map((e) => e.getBoundingClientRect()); return c.top > 56 && c.bottom < bar && n.every((r) => r.left >= 0 && r.right <= innerWidth) })
      ok(fit, `${size.join('x')}${reduced ? ' reduced' : ''}: the credits clear the top bar, the player bar and the sides`)
    }
    ok(!p.errs.length, `${size.join('x')}: no page errors ${p.errs[0] ?? ''}`)
    await p.context().close()
  }
  const p = await open(b, 'karaoke', [1280, 800])
  await pick(p)
  await p.locator('.ci').waitFor({ state: 'attached', timeout: 30000 })
  const t0 = Date.now()
  await p.locator('.ci').waitFor({ state: 'detached', timeout: 9000 })
  const ran = Date.now() - t0
  ok(ran > 3600 && ran < 5200, `it ends by itself (${ran} ms after it was seen)`)
  await b.close()
  process.exit(bad ? 1 : 0)
}
