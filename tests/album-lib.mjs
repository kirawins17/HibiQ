// Shared bits for tests/album-view.mjs: any cover on any player, with invented lines (no real lyrics), no real player needed.
import { chromium } from 'playwright'
export const URL = process.env.URL ?? 'http://127.0.0.1:5341'
export const SIZES = [[1920, 1080], [1280, 800], [600, 900], [1000, 560]]
export const launch = () => chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })

const svg = (w, h, s) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${s}</svg>`)}`
// a made-up sleeve: dusk hills in a w by h box
const art = (x, y, w, h) => `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#21366e"/><stop offset=".55" stop-color="#d4607a"/><stop offset="1" stop-color="#f3b06a"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><circle cx="66" cy="42" r="13" fill="#ffe9c4"/><path d="M0 70 L24 50 L46 72 L70 56 L100 78 V100 H0Z" fill="#2b2145"/><path d="M0 86 L34 72 L66 90 L100 80 V100 H0Z" fill="#160f28"/></svg>`
export const COVERS = {
  square: svg(600, 600, art(0, 0, 600, 600)),
  wide: svg(640, 360, art(0, 0, 640, 360)), // a video's 16:9 picture
  bars: svg(480, 360, `<rect width="480" height="360"/>${art(0, 45, 480, 270)}`), // the same, inside a 4:3 frame
  black: svg(300, 300, `<rect width="300" height="300"/>${art(40, 40, 220, 220)}`),
  colour: svg(300, 300, `<rect width="300" height="300" fill="#2f6df0"/>${art(45, 30, 210, 210)}`),
  // the shape of Spotify's picture in Windows' media controls: see through, the cover on top, a logo strip under it
  strip: svg(300, 300, `${art(33, 0, 234, 234)}<circle cx="100" cy="266" r="16" fill="#1ed760"/><rect x="124" y="256" width="80" height="20" fill="#1ed760"/>`),
  white: svg(600, 600, '<rect width="600" height="600" fill="#fff"/><circle cx="300" cy="300" r="90" fill="#eee"/>'),
  none: undefined,
}

const LINES = ['paper lanterns over the harbour', 'every window keeps a little of the evening and the long road home is counting all of its lamps for us tonight', 'slow silver morning', 'we were only tracing circles in the rain']
export const fakeLines = (n = 40) => Array.from({ length: n }, (_, i) => {
  const text = LINES[i % LINES.length], start = 2000 + i * 5000, dur = 4400, ws = text.split(' ')
  return { index: i, start, end: start + dur, text, kind: 'main', words: ws.map((w, k) => ({ text: w, start: start + (k * dur) / ws.length, end: start + ((k + 1) * dur) / ws.length })) }
})

export async function open(b, [width, height], { player = 'bar', settings = {}, context = {} } = {}) {
  const p = await (await b.newContext({ viewport: { width, height }, ...context })).newPage()
  p.errs = []
  p.on('pageerror', (e) => p.errs.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) p.errs.push(m.text()) })
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.route(/lrclib\.net|itunes\.apple|deezer|musicbrainz/, (r) => r.abort())
  await p.addInitScript(([player, settings]) => {
    if (parent !== window) return
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, welcomed: true, player, ...settings }, version: 6 }))
    const get = HTMLCanvasElement.prototype.getContext
    const all = (window.__gls = new Set())
    HTMLCanvasElement.prototype.getContext = function (k, ...a) { const c = get.call(this, k, ...a); if (c && /webgl/.test(k)) all.add(c); return c }
  }, [player, settings])
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await p.waitForFunction(() => window.__playback, null, { timeout: 60000 })
  await p.evaluate(async () => {
    const mod = (re, fb) => { const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => re.test(n)).pop(); return import(u ?? fb) }
    window.__k = { clock: (await mod(/\/src\/core\/clock\.ts/, '/src/core/clock.ts')).clock, pal: await mod(/\/src\/core\/palette\.ts/, '/src/core/palette.ts') }
  })
  return p
}

/** play a cover (a key of COVERS, or a url) from `sec`; lines: an array, or null for a song without lyrics */
export async function play(p, cover, { sec = 9, lines = fakeLines(), playing = true, title = 'Glasshouse Hours' } = {}) {
  await p.evaluate(async ({ id, url, sec, lines, playing, title }) => {
    const palette = url ? await window.__k.pal.extractPalette(url) : window.__playback.getState().palette
    window.__playback.getState().set({ mode: 'demo', transport: null, notice: null, palette, playing, track: { id: `test:${id}`, title, artist: 'HibiQ demo', album: 'Test Pressings', durationMs: 220000, artUrl: url }, lyrics: lines ? { status: 'ready', lyrics: { lines, timing: 'word', instrumental: false, source: 'demo' } } : { status: 'none' } })
    window.__k.clock.sync(sec * 1000, playing, performance.now(), true)
  }, { id: cover, url: cover in COVERS ? COVERS[cover] : cover, sec, lines, playing, title })
}
export const album = async (p, wait = 2600) => { if (!await p.locator('.album-view').count()) await p.keyboard.press('v'); await p.waitForTimeout(wait) }
/** frame times over `n` frames: middle, 95th percentile */
export const frames = (p, n = 240) => p.evaluate((n) => new Promise((r) => { const t = []; let l = 0; const f = (x) => { if (l) t.push(x - l); l = x; if (t.length < n) requestAnimationFrame(f); else { t.sort((a, b) => a - b); r({ p50: +t[n >> 1].toFixed(1), p95: +t[Math.floor(n * 0.95)].toFixed(1) }) } }; requestAnimationFrame(f) }), n)
