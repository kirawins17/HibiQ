// 3.12 stage 8: the retro deck's clock, state and level bars. The bars rest without sound and follow real sound.
//   PORT=5380 node tests/retro-312.mjs [out dir]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const OUT = process.argv[2] ?? 'reference/3.12/stage-8/retro'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const hash = (p) => p.evaluate(() => document.querySelector('.rd-levels canvas')?.toDataURL())
for (const [w, h] of [[1280, 800], [900, 600], [600, 900], [1920, 1080]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'retro', style: 'karaoke', autoHide: false }, version: 5 })))
  await p.goto(BASE); await demo(p).click(); await p.waitForSelector('.retro-deck'); await p.waitForTimeout(1500)
  const fit = await p.evaluate(() => {
    const d = document.querySelector('.retro-deck'), D = d.getBoundingClientRect(), r = [...d.children].map((e) => e.getBoundingClientRect())
    return { spill: r.some((x) => x.right > D.right + 1 || x.left < D.left - 1 || x.top < D.top - 1 || x.bottom > D.bottom + 1), cross: r.some((x, i) => i && x.left < r[i - 1].right - 1), in: D.left >= 0 && D.right <= innerWidth }
  })
  ok(!fit.spill && !fit.cross && fit.in, `${w}x${h}: every part fits the deck ${JSON.stringify(fit)}`)
  if (w > 600) {
    const a = await hash(p); await p.waitForTimeout(700)
    ok(a === await hash(p), `${w}x${h}: no sound, so the bars rest`)
    await p.screenshot({ path: `${OUT}/${w}x${h}-rest.png` })
    // a generated chord with a beat, through the app's own analyser
    await p.evaluate(async () => {
      const sr = 22050, n = sr * 12, v = new DataView(new ArrayBuffer(44 + n * 2)), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
      s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true)
      for (let i = 0; i < n; i++) { const t = i / sr, k = Math.exp(-((t * 2) % 1) * 5); let x = 0.5 * k * Math.sin(2 * Math.PI * 70 * t); for (const [f, g] of [[220, .12], [440, .1], [660, .07], [1320, .05], [2640, .03]]) x += g * Math.sin(2 * Math.PI * f * t); x += 0.05 * k * (Math.random() * 2 - 1); v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32000, true) }
      const el = new Audio(URL.createObjectURL(new Blob([v], { type: 'audio/wav' }))); window.__tone = el
      await window.__hibiqAudio.startAudio('local', el); await el.play()
    })
    await p.waitForTimeout(1200)
    const c = await hash(p); await p.waitForTimeout(250)
    ok(c !== a && c !== await hash(p), `${w}x${h}: with sound they move`)
    await p.screenshot({ path: `${OUT}/${w}x${h}-sound.png` })
    if (w === 1280) {
      const k = await p.locator('.rd-key').last().boundingBox(), d = await p.locator('.rd-key.play').boundingBox()
      await p.mouse.move(d.x + 20, d.y + 20); await p.mouse.down(); await p.waitForTimeout(400)
      const down = await p.locator('.rd-key.play').boundingBox()
      ok(down.y - d.y >= 2 && down.y - k.y >= 5, `the play key goes down ${(down.y - k.y).toFixed(1)} px from its top position (${d.y} to ${down.y}, ${await p.evaluate(() => getComputedStyle(document.querySelector('.rd-key.play')).translate)})`)
      await p.locator('.retro-deck').screenshot({ path: `${OUT}/pressed.png` })
      await p.mouse.up()
    }
    await p.evaluate(() => { window.__tone.pause(); window.__hibiqAudio.stopAudio() }); await p.waitForTimeout(2500)
    const z = await hash(p); await p.waitForTimeout(500)
    ok(z === a && z === await hash(p), `${w}x${h}: and when it stops they settle and rest again`)
  } else await p.screenshot({ path: `${OUT}/${w}x${h}.png` })
  ok(!errs.length, `${w}x${h}: no page errors ${errs.slice(0, 2)}`)
  await p.close()
}
await b.close()
process.exit(bad ? 1 : 0)
