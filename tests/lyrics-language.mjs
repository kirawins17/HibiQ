// 3.12 stage 6: songs in another language, in every style. Checks that the caption never touches the
// player or the lyric, that each choice shows what it says, and that a stop is said out loud.
// MyMemory is always answered here by the test, so no lyric leaves this PC and no daily quota is used.
//   BASE=http://127.0.0.1:5491 node tests/lyrics-language.mjs [--styles a,b] [--out folder] [--quick]
import { demo } from './_demo.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const ALL = 'reel notify lock drive pass ladder scrawl karaoke editorial kinetic neon aurora constellation branches typegarden code ascii paint particles depth vinyl koi caredit punch ipod classic-reel classic-kinetic classic-depth'
const STYLES = arg('styles', ALL.replaceAll(' ', ',')).split(',')
const OUT = arg('out', 'reference/3.12/styles-b/language')
const quick = process.argv.includes('--quick')
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const rep = (a) => Array.from({ length: 14 }, (_, i) => `[00:${String(2 + i * 4).padStart(2, '0')}.00]${a[i % a.length]}`).join('\n')
const HINDI = rep(['तेरी गलियों में रात ठहर जाती है और दिल की बात होंठों तक आकर रुक जाती है', 'चाँद भी धीरे से मुस्कुराता है', 'दिल की बात होंठों तक आती है'])
const KOREAN = rep(['밤하늘 아래 우리 둘이 걸어가', '네온 불빛이 물 위에 번져', '멈추지 말아 줘 이 순간을'])
const JAPANESE = rep(['夜の街に光が揺れている', 'あなたのこえがきこえた', '朝が来るまでここにいて'])
const EN = {
  'तेरी गलियों में रात ठहर जाती है और दिल की बात होंठों तक आकर रुक जाती है': 'In your streets the night stands still, and what the heart wants to say stops at the lips', 'चाँद भी धीरे से मुस्कुराता है': 'Even the moon smiles softly', 'दिल की बात होंठों तक आती है': 'What the heart says reaches the lips',
  '밤하늘 아래 우리 둘이 걸어가': 'We walk together under the night sky', '네온 불빛이 물 위에 번져': 'Neon light spreads over the water', '멈추지 말아 줘 이 순간을': 'Please do not stop this moment',
  '夜の街に光が揺れている': 'Lights sway in the night city', 'あなたのこえがきこえた': 'I heard your voice', '朝が来るまでここにいて': 'Stay here until morning comes',
}
const good = (t) => ({ status: 200, json: { responseData: { translatedText: t }, quotaFinished: false, responseStatus: 200, matches: [] } })
const LIMIT = { status: 429, json: { responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.' }, quotaFinished: true, responseStatus: 429, matches: [] } }

const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
async function open({ style, size = [1280, 800], lrc = HINDI, state = {}, answer = (q) => good(EN[q] ?? 'x') }) {
  const ctx = await b.newContext({ viewport: { width: size[0], height: size[1] } })
  const p = await ctx.newPage()
  p.errs = []; p.asked = []
  p.on('pageerror', (e) => p.errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.route(/mymemory\.translated\.net/, async (r) => {
    const q = new URL(r.request().url()).searchParams
    p.asked.push(Object.fromEntries(q))
    const a = await answer(q.get('q'), p.asked.length)
    return a ? r.fulfill({ ...a, headers: { 'access-control-allow-origin': '*' } }) : r.abort()
  })
  await p.addInitScript((st) => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: st, version: 5 })) }, { style, startupIntro: false, ...state })
  await p.goto(BASE, { timeout: 120000, waitUntil: 'domcontentloaded' })
  await demo(p).click({ timeout: 90000 })
  await p.waitForFunction(() => window.__playback?.getState().lyrics.status === 'ready')
  await p.evaluate(async (lrc) => {
    const { usePlayback } = await import('/src/state/playback.ts')
    const { lyricsFromLrc } = await import('/src/core/lyrics/lrc.ts')
    usePlayback.setState({ lyrics: { status: 'ready', lyrics: lyricsFromLrc(lrc, 'local', 90000) }, track: { ...usePlayback.getState().track, id: 'test:' + lrc.length } })
  }, lrc)
  return p
}
const seek = (p, s) => p.evaluate(async (ms) => { const { clock } = await import('/src/core/clock.ts'); clock.sync(ms, true, performance.now(), true) }, s * 1000)
const state = (p) => p.evaluate(async () => { const { useEnglish } = await import('/src/state/english.ts'); const { status, have, total, via } = useEnglish.getState(); return { status, have, total, via } })
const settle = async (p) => { for (let i = 0; i < 100; i++) { if (!['off', 'loading'].includes((await state(p)).status)) return; await sleep(200) } throw new Error('English never settled') }

let bad = 0
const check = (ok, what) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what) }

// ---------- the caption against the player and the lyric ----------
const layout = (p) => p.evaluate(() => {
  const cap = document.querySelector('.cap'); if (!cap) return null
  const c = cap.getBoundingClientRect()
  const bar = document.querySelector('.transport, .retro-deck, .circle-player').getBoundingClientRect()
  const hit = (r) => c.left < r.right - 1 && c.right > r.left + 1 && c.top < r.bottom - 1 && c.bottom > r.top + 1
  // a list that fades out above the bar (Karaoke) has rows under the caption that are not painted there; Punch's echo is a faint outline behind everything
  const masked = (e) => !!e.closest('.karaoke-line:not(.active), .punch-echo')
  const w = document.createTreeWalker(document.querySelector('.stage'), NodeFilter.SHOW_TEXT); const over = new Set()
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement
    if (!n.textContent.trim() || e.closest('.romanised, .sr-only, style, script, .ide-status')) continue
    let vis = 1; for (let x = e; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); if (s.visibility === 'hidden' || s.display === 'none') vis = 0; vis *= +s.opacity }
    if (vis < 0.25 || masked(e)) continue
    const g = document.createRange(); g.selectNodeContents(n)
    for (const r of g.getClientRects()) if (r.width > 2 && hit(r)) over.add(n.textContent.trim().slice(0, 24))
  }
  return { rows: cap.innerText.split('\n'), box: [c.left, c.top, c.right, c.bottom].map(Math.round), gap: Math.round(bar.top - c.bottom), bar: hit(bar), inside: c.left >= 0 && c.right <= innerWidth && c.top >= 0, over: [...over] }
})
for (const style of STYLES) for (const size of quick ? [[1280, 800]] : [[1280, 800], [900, 600], [600, 900]]) {
  const p = await open({ style, size, state: { lyricLang: 'both' } })
  await seek(p, 10); await settle(p).catch(() => {}); await seek(p, 14.2); await sleep(1900)
  await p.mouse.move(size[0] / 2, size[1] / 2); await p.mouse.move(size[0] / 2 + 5, size[1] / 2 + 5); await sleep(450)
  const r = await layout(p)
  await p.screenshot({ path: join(OUT, `${style}-${size.join('x')}.png`) })
  const label = `${style} ${size.join('x')}`
  if (r) check(!r.bar && r.inside && !r.over.length, `${label} caption ${r.box} rows ${r.rows.length}${r.bar ? ' ON THE PLAYER' : ''}${r.over.length ? ' over: ' + r.over.join(' | ') : ''}`)
  else {
    const own = await p.evaluate(() => /moon|lips/i.test(document.querySelector('.stage').innerText))
    check(own, `${label} sets the English itself`)
  }
  if (p.errs.length) check(false, `${label} page error ${p.errs[0]}`)
  await p.context().close()
}

// ---------- the player changes size and shape under it ----------
if (!process.argv.includes('--layout-only')) {
  const p = await open({ style: 'kinetic', state: { lyricLang: 'both' } })
  await seek(p, 10); await settle(p)
  for (const player of ['bar', 'retro', 'circle']) for (const size of [[1280, 800], [600, 900], [900, 600], [1920, 1080]]) {
    await p.evaluate(async (player) => { const { useSettings } = await import('/src/state/settings.ts'); useSettings.getState().setGlobal({ player }) }, player)
    await p.setViewportSize({ width: size[0], height: size[1] })
    await seek(p, 14.2); await sleep(900)
    const r = await layout(p)
    check(r && !r.bar && r.inside, `${player} player at ${size.join('x')}: caption ${r?.box}`)
  }
  await p.context().close()

  // ---------- each choice shows what it says ----------
  const line = (p) => p.evaluate(() => ({ live: document.querySelector('.sr-only[aria-live]')?.textContent, cap: document.querySelector('.cap')?.innerText ?? '' }))
  for (const [name, lrc, orig, eng] of [['Hindi', HINDI, 'चाँद', 'Even the moon'], ['Korean', KOREAN, '네온', 'Neon light'], ['Japanese', JAPANESE, 'こえ', 'I heard']]) {
    for (const lyricLang of ['original', 'both', 'english']) {
      const p = await open({ style: 'kinetic', lrc, state: { lyricLang } })
      await seek(p, 10); if (lyricLang !== 'original') await settle(p); else await sleep(2500)
      await seek(p, 18.5 - 12); await sleep(700)
      const r = await line(p)
      const want = lyricLang === 'original' ? r.live.includes(orig) && !r.cap.includes(eng) && !p.asked.length : lyricLang === 'both' ? r.live.includes(orig) && r.cap.includes(eng) : r.live.includes(eng) && !r.cap
      check(want, `${name}, ${lyricLang}: line "${r.live}" caption "${r.cap.replace('\n', ' / ')}" asked ${p.asked.length}`)
      if (p.asked.length) check(p.asked.length === 3 && p.asked.every((a) => Object.keys(a).join() === 'q,langpair'), `${name}, ${lyricLang}: 3 different lines asked once each, only q and langpair sent`)
      await p.context().close()
    }
  }

  // ---------- saved answers, stops and the way back ----------
  const c = await open({ style: 'kinetic', state: { lyricLang: 'english' } })
  await seek(c, 2); await settle(c); const asked = c.asked.length
  await c.evaluate(async () => { const { useSettings } = await import('/src/state/settings.ts'); useSettings.getState().setGlobal({ lyricLang: 'original' }) }); await sleep(300)
  await c.evaluate(async () => { const { useSettings } = await import('/src/state/settings.ts'); useSettings.getState().setGlobal({ lyricLang: 'english' }) }); await sleep(2500)
  check(c.asked.length === asked && (await state(c)).status === 'done', `a second time uses saved answers (${c.asked.length} requests in all)`)
  await c.context().close()

  for (const [name, answer, status] of [['daily limit after one line', (q, n) => (n === 1 ? good(EN[q]) : LIMIT), 'limit'], ['offline', () => null, 'offline']]) {
    const p = await open({ style: 'kinetic', state: { lyricLang: 'english' }, answer })
    await seek(p, 2); await settle(p); await sleep(300)
    const s = await state(p), toast = await p.evaluate(() => document.querySelector('.toast')?.innerText ?? '')
    check(s.status === status && /original/i.test(toast), `${name}: ${JSON.stringify(s)} said "${toast}"`)
    await seek(p, 10.5); await sleep(500)
    const live = (await line(p)).live
    check(!!live, `${name}: the stage still has a line "${live}"`)
    await p.context().close()
  }
}
await b.close()
console.log(bad ? `${bad} FAILED` : 'all passed')
process.exit(bad ? 1 : 0)
