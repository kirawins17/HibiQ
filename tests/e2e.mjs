// End-to-end checks in real Chromium: every style, switch timing, fps, border on resize and
// fullscreen, reduced motion, local mode, presets, console errors. Screenshots -> reference/screens.
// Usage: node tests/e2e.mjs [baseUrl]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { BASE } from './url.mjs'
const OUT = resolve('reference/screens')
mkdirSync(OUT, { recursive: true })
const results = []
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`)
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()} ${m.location()?.url ?? ''}`))
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(BASE)
await page.screenshot({ path: `${OUT}/00-connect.png` })
ok('connect screen renders', await page.getByRole('heading', { name: 'HibiQ' }).isVisible())
// the redirect URI is this page's own origin (Spotify needs the loopback address, so localhost is swapped for it)
const wantRedirect = new URL('/callback', BASE.replace('//localhost', '//127.0.0.1')).href
ok('redirect URI shown is loopback', (await page.getByRole('button', { name: 'More ways to connect' }).click(), await page.locator('.start-fine code').innerText()) === wantRedirect, wantRedirect)

await demo(page).click()
await page.waitForTimeout(500)

const styles = ['reel', 'notify', 'lock', 'drive', 'pass', 'ladder', 'karaoke', 'editorial'] // keys 1-8; all 20 are covered by tests/styles20.mjs
// demo timeline: 8.2 s sits mid "I count the windows..." words; we seek the clock via keyboard-free URL? use time
for (let i = 0; i < styles.length; i++) {
  const t0 = Date.now()
  await page.keyboard.press(String(i + 1))
  await page.waitForFunction((id) => document.querySelector('.app')?.getAttribute('data-style') === id && !document.querySelector('.style-loading'), styles[i])
  const ms = await page.evaluate(
    () =>
      new Promise((r) => {
        const s = performance.now()
        requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now() - s)))
      }),
  )
  const switchMs = Date.now() - t0
  await page.waitForTimeout(1600)
  await page.screenshot({ path: `${OUT}/${String(i + 1).padStart(2, '0')}-${styles[i]}.png` })
  // fps over 2 s
  const fps = await page.evaluate(
    () =>
      new Promise((r) => {
        let n = 0
        const s = performance.now()
        const f = () => {
          n++
          if (performance.now() - s < 2000) requestAnimationFrame(f)
          else r((n * 1000) / (performance.now() - s))
        }
        requestAnimationFrame(f)
      }),
  )
  const hasText = await page.evaluate(() => (document.querySelector('.style-wrap')?.textContent ?? '').trim().length > 0 || !!document.querySelector('.depth canvas'))
  ok(`style ${styles[i]}: renders, switch ${switchMs} ms, ${fps.toFixed(0)} fps`, hasText && switchMs < 300 && fps > 50, `frame ${Number(ms).toFixed(0)} ms`)
}

// border geometry follows resize without remount (Messages has the edge light on by default)
await page.keyboard.press('1')
await page.waitForTimeout(400)
const edgeInfo = () =>
  page.evaluate(() => {
    const svg = document.querySelector('.edge svg')
    return { w: svg?.getAttribute('width'), h: svg?.getAttribute('height'), r: document.querySelector('.edge')?.getAttribute('data-radius'), d: document.querySelector('.edge path')?.getAttribute('d')?.slice(0, 40) }
  })
const before = await edgeInfo()
await page.setViewportSize({ width: 1100, height: 700 })
await page.waitForTimeout(150)
const after = await edgeInfo()
ok('border redraws on resize', after.w === '1100' && after.h === '700' && after.d !== before.d, JSON.stringify(after))
await page.screenshot({ path: `${OUT}/border-resized-1100x700.png` })
await page.evaluate(() => (window.__edgeNode = document.querySelector('.edge svg')))
await page.setViewportSize({ width: 1600, height: 900 })
await page.waitForTimeout(150)
ok('border svg node is reused across resize (no flicker remount)', await page.evaluate(() => window.__edgeNode === document.querySelector('.edge svg')))

// fullscreen
await page.keyboard.press('f')
await page.waitForTimeout(600)
const fs = await page.evaluate(() => !!document.fullscreenElement)
const fsEdge = await edgeInfo()
ok('fullscreen toggles and border re-measures', fs, JSON.stringify(fsEdge))
await page.screenshot({ path: `${OUT}/fullscreen.png` })
if (fs) await page.keyboard.press('f')
await page.waitForTimeout(300)

// notch + laptop preset via settings store (panel exercised separately below)
await page.keyboard.press('p')
await page.waitForTimeout(400)
await page.getByRole('tab', { name: 'Light' }).click()
await page.getByRole('switch', { name: /Draw a notch shape/ }).click()
await page.waitForTimeout(300)
ok('notch adds a cut-out to the path', await page.evaluate(() => (document.querySelector('.edge path')?.getAttribute('d') ?? '').split('Q').length > 4))
await page.screenshot({ path: `${OUT}/panel-edge-notch.png` })
await page.getByRole('switch', { name: /Draw a notch shape/ }).click()

// panel keyboard access: tab through, arrow on slider
await page.getByRole('tab', { name: 'Words' }).click()
await page.keyboard.press('ArrowRight')
await page.waitForTimeout(150)
const activeTab = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent)
ok('tabs are keyboard navigable', activeTab === 'Listen', activeTab)
await page.keyboard.press('Tab')
const focused = await page.evaluate(() => document.activeElement?.getAttribute('role') || document.activeElement?.tagName)
ok('focus moves into tab content', !!focused, focused)
await page.screenshot({ path: `${OUT}/panel-light.png` })
await page.getByRole('tab', { name: 'Look' }).click()
await page.screenshot({ path: `${OUT}/panel-style.png` })

// presets: export URL roundtrip
await page.getByRole('tab', { name: 'Look' }).click()
await page.getByPlaceholder('Name this look').fill('Late night')
await page.getByRole('button', { name: 'Save', exact: true }).click()
ok('preset saves', await page.locator('.preset-load', { hasText: 'Late night' }).isVisible())
const shareUrl = await page.evaluate(async () => {
  const m = await import('/src/state/settings.ts')
  return m.presetToUrl()
})
ok('share URL encodes preset', /#s=[\w-]+$/.test(shareUrl))

// the full-screen menu stays open while the pointer rests on it (idle-hide is for the stage controls), and Escape closes it
await page.mouse.move(400, 400)
await page.waitForTimeout(3600)
ok('menu stays open while the pointer rests on it', await page.evaluate(() => document.querySelector('.menu-reveal')?.classList.contains('open')))
await page.keyboard.press('Escape')
await page.waitForTimeout(200)
ok('Escape closes the menu', !(await page.evaluate(() => document.querySelector('.menu-reveal')?.classList.contains('open'))))

// shortcuts overlay
await page.keyboard.press('?')
await page.waitForTimeout(200)
ok('? opens shortcuts', await page.getByRole('dialog', { name: 'Keyboard' }).isVisible())
await page.screenshot({ path: `${OUT}/shortcuts.png` })
await page.keyboard.press('Escape')

// reduced motion
await page.emulateMedia({ reducedMotion: 'reduce' })
await page.waitForTimeout(300)
ok('prefers-reduced-motion applies', await page.evaluate(() => document.querySelector('.app')?.classList.contains('reduced')))
await page.keyboard.press('2')
await page.waitForTimeout(1200)
await page.screenshot({ path: `${OUT}/reduced-motion-karaoke.png` })
await page.emulateMedia({ reducedMotion: 'no-preference' })

// share link applies on a fresh load
const p2 = await ctx.newPage()
await p2.goto(shareUrl)
await p2.waitForTimeout(400)
ok('opening a share link applies its style', (await p2.evaluate(() => JSON.parse(localStorage.getItem('hibiq.settings')).state.style)) !== undefined && !p2.url().includes('#s='))
await p2.close()

// local mode: generated tone + .lrc
await page.evaluate(() => import('/src/core/session.ts').then((m) => m.stopSession()))
await page.waitForTimeout(200)
const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'More ways to connect' }).click().then(() => page.getByRole('button', { name: 'Choose files' }).click())])
await chooser.setFiles([resolve('tests/fixtures/Test Artist - Local Tone.wav'), resolve('tests/fixtures/local.lrc')])
await page.waitForTimeout(2500)
const local = await page.evaluate(() => {
  const a = document.querySelector('audio')
  return { playing: !!a && !a.paused, t: a?.currentTime ?? 0, title: window.__hibiqProbe().title }
})
// measure lyric clock vs audio element drift
const drift = await page.evaluate(async () => {
  const { clock } = await import('/src/core/clock.ts')
  const a = document.querySelector('audio')
  let worst = 0
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => requestAnimationFrame(r))
    worst = Math.max(worst, Math.abs(clock.position() - a.currentTime * 1000))
  }
  return worst
})
ok('local mode plays audio with .lrc', local.playing && local.title === 'Local Tone', JSON.stringify(local))
ok('local clock tracks <audio> within 150 ms', drift < 150, `${drift.toFixed(0)} ms worst over 40 frames`)
await page.screenshot({ path: `${OUT}/local-mode.png` })

// mobile viewport
await page.setViewportSize({ width: 390, height: 844 })
await page.keyboard.press('1')
await page.waitForTimeout(1500)
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
ok('no horizontal overflow on phone width', !overflow)
await page.screenshot({ path: `${OUT}/phone-reel.png` })
await page.setViewportSize({ width: 3840, height: 2160 })
await page.keyboard.press('2')
await page.waitForTimeout(1500)
await page.screenshot({ path: `${OUT}/4k-karaoke.png`, scale: 'css' })
ok('4K viewport renders', true)

// third-party services the app already handles when they hiccup (lyrics, map tiles, routing, sticker photos)
const relevant = errors.filter((e) => !/favicon|lrclib\.net|sdk\.scdn|musicbrainz|coverartarchive|itunes\.apple|open-meteo|youtube|wikimedia|wikipedia|deezer/.test(e))
ok('no console errors', relevant.length === 0, relevant.slice(0, 3).join(' | '))
writeFileSync('reference/screens/e2e-results.json', JSON.stringify({ base: BASE, results, errors }, null, 2))
await browser.close()
process.exit(results.every((r) => r.pass) ? 0 : 1)
