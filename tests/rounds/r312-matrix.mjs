// 3.12 rounds: every style with one player, at three sizes, with English, Hindi, Korean and Japanese lines
// (the last three with English underneath). A silent file with its own .lrc is opened the way a listener
// opens one, so the same run works in the exe and in a browser. Translations are always answered here.
//   node tests/rounds/r312-matrix.mjs --player circle --out DIR [--exe path | --url http://127.0.0.1:5391] [--cases demo,hindi] [--styles a,b] [--sizes 1280x800]
// Checks: no lyric or caption text on the player, the top bar or the window buttons; no text cut by the
// window's sides; the caption clear of the lyric; no page errors. One contact sheet per size and case.
import { demo } from '../_demo.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from '../tauri-win32.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const STYLES = arg('styles', [...readFileSync('src/styles/index.ts', 'utf8').matchAll(/\{ id: '([a-z-]+)', group:/g)].map((m) => m[1]).join()).split(',')
const SIZES = arg('sizes', '1280x800,900x600,600x900').split(',').map((s) => s.split('x').map(Number))
const player = arg('player', 'bar'), url = arg('url'), OUT = arg('out', 'reference/3.12/rounds/matrix')
const rep = (a) => Array.from({ length: 40 }, (_, i) => `[${String((i * 6 / 60) | 0).padStart(2, '0')}:${String((i * 6) % 60).padStart(2, '0')}.00]${a[i % a.length]}`).join('\n')
const EN = {
  'तेरी गलियों में रात ठहर जाती है और दिल की बात होंठों तक आकर रुक जाती है': 'In your streets the night stands still, and what the heart wants to say stops at the lips', 'चाँद भी धीरे से मुस्कुराता है': 'Even the moon smiles softly', 'दिल की बात होंठों तक आती है': 'What the heart says reaches the lips',
  '밤하늘 아래 우리 둘이 걸어가': 'We walk together under the night sky', '네온 불빛이 물 위에 번져': 'Neon light spreads over the water', '멈추지 말아 줘 이 순간을': 'Please do not stop this moment',
  '夜の街に光が揺れている': 'Lights sway in the night city', 'あなたのこえがきこえた': 'I heard your voice', '朝が来るまでここにいて': 'Stay here until morning comes',
}
const K = Object.keys(EN)
const LRC = {
  demo: rep(['I keep the engine running underneath a thousand windows tonight', 'Streetlights hum a little out of tune', 'And every single one remembers all the promises we made before']),
  hindi: rep(K.slice(0, 3)), korean: rep(K.slice(3, 6)), japanese: rep(K.slice(6, 9)),
}
const cases = arg('cases', 'demo,hindi,korean,japanese').split(',')
// four minutes of silence
const wav = (() => { const rate = 8000, n = rate * 240, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b })()

let app = null, b = null, p
if (url) {
  b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
  p = await (await b.newContext()).newPage()
  await p.route(/__nowplaying/, (r) => r.abort()) // never reach the real bridge: it can pause other players
} else {
  app = await launch(arg('exe', 'src-tauri/target/release/hibiq.exe'), { env: { HIBIQ_TEST_HOOKS: '1' } })
  p = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
  await p.waitForLoadState('load')
}
const errs = []
p.on('pageerror', (e) => errs.push(e.message)); p.on('crash', () => errs.push('PAGE CRASHED'))
let asked = 0
await p.route(/mymemory\.translated\.net/, (r) => { asked++; const q = new URL(r.request().url()).searchParams.get('q'); return r.fulfill({ status: 200, json: { responseData: { translatedText: EN[q] ?? 'x' }, quotaFinished: false, responseStatus: 200, matches: [] }, headers: { 'access-control-allow-origin': '*' } }) })
const size = async (w, h) => {
  if (url) return p.setViewportSize({ width: w, height: h })
  const dpr = await p.evaluate(() => devicePixelRatio)
  let i = winSetRect(app.child.pid, 'HibiQ', 0, 0, w * dpr, h * dpr)
  for (let k = 0; k < 4; k++) { await sleep(500); const g = await p.evaluate(() => [innerWidth, innerHeight]); if (g[0] === w && g[1] === h) return; i = winSetRect(app.child.pid, 'HibiQ', 0, 0, i.w + (w - g[0]) * dpr, i.h + (h - g[1]) * dpr) }
  throw new Error('window size')
}
const look = () => p.evaluate(() => {
  const R = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom })
  const hit = (a, z, m = 2) => a.l < z.r - m && a.r > z.l + m && a.t < z.b - m && a.b > z.t + m
  const el = (s) => [...document.querySelectorAll(s)].map((e) => [s, R(e.getBoundingClientRect())]).filter(([, r]) => r.r - r.l > 4)
  const chrome = [...el('.transport'), ...el('.retro-deck'), ...el('.cp-buttons'), ...el('.cp-now'), ...el('.cp-disc'), ...el('.cp-weather'), ...el('.dock-nav'), ...el('#hibiq-caption'), ...el('.qtab-btn'), ...el('.code-cam')]
  const cap = document.querySelector('.cap'), capR = cap && R(cap.getBoundingClientRect())
  const out = { on: {}, cut: new Set(), cap: new Set(), caption: cap?.innerText ?? '', text: 0, player: chrome.filter(([s]) => /transport|deck|cp-/.test(s)).length }
  const tw = document.createTreeWalker(document.querySelector('.stage'), NodeFilter.SHOW_TEXT)
  for (let n; (n = tw.nextNode());) {
    const e = n.parentElement, t = n.textContent.trim()
    if (!t || e.closest('.sr-only, style, script, title, [aria-hidden="true"].punch-echo, .punch-echo')) continue
    let o = 1; const clip = { l: -1e9, t: -1e9, r: 1e9, b: 1e9 }; let clipped = false
    for (let x = e; x && x !== document.body; x = x.parentElement) {
      const s = getComputedStyle(x); if (s.visibility === 'hidden' || s.display === 'none') o = 0
      o *= +s.opacity; const q = x.getBoundingClientRect()
      if (s.maskImage !== 'none') { const bs = parseFloat(s.getPropertyValue('--bar-safe')) || 132, ts = parseFloat(s.getPropertyValue('--top-safe')) || 104; clip.t = Math.max(clip.t, ts - 12); clip.b = Math.min(clip.b, innerHeight - bs + (x.matches('.karaoke') ? -8 : 12)) }
      if (x !== e && s.overflow !== 'visible' && !x.matches('.app, .stage, #root')) { clipped = true; clip.l = Math.max(clip.l, q.left); clip.r = Math.min(clip.r, q.right); clip.t = Math.max(clip.t, q.top); clip.b = Math.min(clip.b, q.bottom) }
    }
    if (o < 0.15) continue
    const g = document.createRange(); g.selectNodeContents(n)
    for (const q of g.getClientRects()) {
      const r = { l: Math.max(q.left, clip.l), t: Math.max(q.top, clip.t), r: Math.min(q.right, clip.r), b: Math.min(q.bottom, clip.b) }
      if (r.r - r.l < 3 || r.b - r.t < 3 || r.r < 0 || r.l > innerWidth || r.b < 0 || r.t > innerHeight) continue
      const inCap = !!e.closest('.romanised')
      if (!inCap) out.text++
      for (const [s, c] of chrome) if (hit(r, c) && !e.closest(s)) (out.on[s] ??= []).push(`${t.slice(0, 20)} ${o.toFixed(2)} [${[r.l, r.t, r.r, r.b].map(Math.round)}]`)
      if (!clipped && (r.l < -2 || r.r > innerWidth + 2)) out.cut.add(`${t.slice(0, 20)} ${Math.round(r.l)}..${Math.round(r.r)}`)
      if (capR && !inCap && hit(r, capR)) out.cap.add(t.slice(0, 20))
    }
  }
  for (const k in out.on) out.on[k] = [...new Set(out.on[k])].slice(0, 3)
  return { ...out, cut: [...out.cut].slice(0, 3), cap: [...out.cap].slice(0, 3) }
})
const rows = []
for (const c of cases) {
  await p.evaluate(([player, c]) => { const k = 'hibiq.settings', s = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":5}'); s.state = { ...s.state, player, startupIntro: false, lyricLang: c === 'demo' ? 'original' : 'both', style: 'karaoke' }; localStorage.setItem(k, JSON.stringify(s)) }, [player, c]).catch(() => {})
  if (url) { await p.addInitScript(([player, l]) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player, startupIntro: false, lyricLang: l, style: 'karaoke' }, version: 5 })), [player, c === 'demo' ? 'original' : 'both']); await p.goto(url, { timeout: 120000, waitUntil: 'domcontentloaded' }) } else await p.reload()
  await demo(p).waitFor({ timeout: 60000 })
  await p.locator('input[type=file][accept*=".lrc"]').first().setInputFiles([{ name: `Round test - ${c}.wav`, mimeType: 'audio/wav', buffer: wav }, { name: `Round test - ${c}.lrc`, mimeType: 'text/plain', buffer: Buffer.from(LRC[c]) }])
  await p.waitForFunction(() => window.__hibiqProbe?.().mode === 'local', null, { timeout: 20000 })
  await sleep(4500)
  for (const [w, h] of SIZES) {
    await size(w, h)
    const shots = []
    for (const id of STYLES) {
      await p.evaluate((id) => window.__hibiqSetStyle(id), id)
      await sleep(id === 'caredit' ? 5200 : 1900)
      await p.mouse.move(w / 2, h / 2); await p.mouse.move(w / 2 + 6, h / 2 + 5); await sleep(350)
      // --full: wait until most of the line is sung, so every word of it is on screen (lines are 6 s long)
      if (process.argv.includes('--full')) await p.waitForFunction(() => { const w = [...document.querySelectorAll('.pw, .ew')]; return w.length > 1 && w.every((e) => +getComputedStyle(e).opacity > 0.9) }, null, { timeout: 9000, polling: 60 }).catch(() => console.log('NOTE never saw a full line', id))
      let r = await look()
      // a line on its way in or out can pass anywhere for a moment: only what is still there a moment later counts
      const bad = (r) => Object.keys(r.on).length || r.cut.length || r.cap.length
      if (bad(r)) { await sleep(700); r = await look() }
      const row = { player, case: c, size: `${w}x${h}`, style: id, ...r, bad: !!bad(r) || !r.player, caption: r.caption }
      rows.push(row)
      if (row.bad) console.log('FAIL', player, c, row.size, id, JSON.stringify({ on: r.on, cut: r.cut, cap: r.cap, player: r.player }))
      const buf = await p.screenshot({ type: 'jpeg', quality: 82 })
      if (row.bad) { mkdirSync(join(OUT, 'fail'), { recursive: true }); writeFileSync(join(OUT, 'fail', `${player}-${c}-${row.size}-${id}.jpg`), buf) }
      shots.push(buf)
    }
    const cols = w > h ? 5 : 7, tw = w > h ? 400 : 280, th = Math.round(tw * h / w)
    const tiles = await Promise.all(shots.map(async (s, i) => ({ input: await sharp(s).resize(tw, th).composite([{ input: Buffer.from(`<svg width="${tw}" height="16"><rect width="90" height="14" fill="#000a"/><text x="3" y="11" font-size="11" fill="#fff" font-family="Arial">${STYLES[i]}</text></svg>`), top: 0, left: 0 }]).toBuffer(), left: (i % cols) * (tw + 4), top: ((i / cols) | 0) * (th + 4) })))
    mkdirSync(OUT, { recursive: true })
    await sharp({ create: { width: cols * (tw + 4), height: Math.ceil(shots.length / cols) * (th + 4), channels: 3, background: '#444' } }).composite(tiles).jpeg({ quality: 80 }).toFile(join(OUT, `${player}-${c}-${w}x${h}.jpg`))
  }
}
const want = rows.filter((r) => r.case !== 'demo' && !['caredit', 'karaoke', 'editorial'].includes(r.style) && !r.caption)
if (want.length) console.log('NO ENGLISH CAPTION', want.map((r) => `${r.case} ${r.size} ${r.style}`).join(', '))
writeFileSync(join(OUT, `${player}.json`), JSON.stringify({ rows, errs, asked }, null, 1))
console.log(`${player}: ${rows.length} screens, ${rows.filter((r) => r.bad).length} flagged, ${want.length} without a caption, translations asked ${asked} (all mocked), page errors ${errs.length} ${[...new Set(errs)].slice(0, 3).join(' | ')}`)
if (app) await app.close(); else await b.close()
process.exit(rows.some((r) => r.bad) || errs.length || want.length ? 1 : 0)
