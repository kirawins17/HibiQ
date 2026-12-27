// Retro deck player: switch to it in the menu, then play/pause, seek, volume, next (through a stubbed
// desktop bridge), locked room, idle hide and no console errors. Ends with an fps comparison against
// the bar at 1366x768, normal and with a 4x CPU throttle.
// Usage: node tests/retro-deck.mjs [baseUrl]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'

import { BASE } from './url.mjs'
let fails = 0
const ok = (pass, name, detail = '') => {
  if (!pass) fails++
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`)
}
// the app's own module instance (HMR can leave a second, timestamped copy around)
const store = (p, path, fn, arg) => p.evaluate(async ({ path, fn, arg }) => {
  const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes(path))
  const m = await import(url)
  return new Function('m', 'arg', fn)(m, arg)
}, { path, fn, arg })
const secs = (s) => { const [m, x] = s.replace('-', '').split(':').map(Number); return m * 60 + x }

const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
await p.route(/__nowplaying/, (r) => r.abort()) // it sets the desktop source below: never reach the real bridge
const errors = []
p.on('pageerror', (e) => errors.push(String(e)))
p.on('console', (m) => m.type() === 'error' && !/ERR_FAILED/.test(m.text()) && errors.push(m.text()))
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear() } })
await p.goto(BASE)
await demo(p).click()
await p.waitForTimeout(1500)
ok(await p.locator('.transport').count() === 1, 'the bar is the default player')

// switch in the menu: App > Player > Retro
await p.locator('#menu-btn').click()
await p.waitForTimeout(900)
await p.locator('.menu-row', { hasText: 'App' }).first().click()
await p.waitForTimeout(500)
await p.getByRole('radio', { name: 'Retro' }).click()
await p.waitForTimeout(300)
await p.keyboard.press('Escape')
await p.keyboard.press('Escape')
await p.waitForTimeout(700)
const deck = p.locator('.retro-deck')
ok(await deck.count() === 1 && (await p.locator('.transport').count()) === 0, 'Retro replaces the bar')
ok((await p.evaluate(() => JSON.parse(localStorage.getItem('hibiq.settings')).state.player)) === 'retro', 'the choice is saved')
const box = await deck.boundingBox()
ok(box.height <= 86 && box.y + box.height <= 900 - 18, `sits at the bottom no taller than the bar (${Math.round(box.height)}px)`)

// play / pause
await p.mouse.move(800, 400)
await p.getByRole('button', { name: 'Pause (Space)' }).click()
await p.waitForTimeout(300)
ok(await p.getByRole('button', { name: 'Play (Space)' }).count() === 1, 'pause key pauses (label flips to Play)')
const t0 = await p.locator('.rd-time').first().textContent()
await p.waitForTimeout(1300)
ok((await p.locator('.rd-time').first().textContent()) === t0, `time holds while paused (${t0})`)
ok(!(await p.locator('.rd-key.play').getAttribute('data-latched')), 'play key pops up when paused')
await p.getByRole('button', { name: 'Play (Space)' }).click()
await p.waitForTimeout(1400)
ok(secs(await p.locator('.rd-time').first().textContent()) > secs(t0), 'play key resumes')
ok((await p.locator('.rd-key.play').getAttribute('data-latched')) !== null, 'play key latches down while playing')

// seek: click 70% along the fluorescent bar
const before = secs(await p.locator('.rd-time').first().textContent())
const sk = await p.locator('.rd-seek').boundingBox()
await p.mouse.click(sk.x + sk.width * 0.7, sk.y + sk.height / 2)
await p.waitForTimeout(700)
const after = secs(await p.locator('.rd-time').first().textContent())
ok(after > before + 20, `seek jumps forward (${before}s to ${after}s)`)

// prev: back to the start in local/demo mode
await p.getByRole('button', { name: /Previous track/ }).click()
await p.waitForTimeout(700)
ok(secs(await p.locator('.rd-time').first().textContent()) <= 1, 'previous key restarts the song')

// volume knob: keys, wheel, drag
const knob = p.getByRole('slider', { name: 'Volume' })
const v0 = Number(await knob.getAttribute('aria-valuenow'))
await knob.focus()
await p.keyboard.press('ArrowDown')
await p.keyboard.press('ArrowDown')
await p.waitForTimeout(150)
const v1 = Number(await knob.getAttribute('aria-valuenow'))
const audioVol = await p.evaluate(() => document.querySelector('audio')?.volume)
ok(v1 < v0 && Math.abs(audioVol * 100 - v1) < 1.5, `arrow keys turn the volume down (${v0} to ${v1}, element ${audioVol?.toFixed(2)})`)
const kb = await knob.boundingBox()
await p.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2)
await p.mouse.wheel(0, 300)
await p.waitForTimeout(150)
const v2 = Number(await knob.getAttribute('aria-valuenow'))
ok(v2 < v1, `wheel turns it down (${v2})`)
await p.mouse.down()
await p.mouse.move(kb.x + kb.width / 2, kb.y - 60, { steps: 5 })
await p.mouse.up()
ok(Number(await knob.getAttribute('aria-valuenow')) > v2, 'dragging up turns it up')
await p.getByRole('button', { name: 'Mute (M)' }).click()
ok(await p.evaluate(() => document.querySelector('audio')?.muted) === true, 'mute key mutes')
await p.getByRole('button', { name: 'Unmute (M)' }).click()

// album view key
await p.getByRole('button', { name: 'Show the album (V)' }).click()
await p.waitForTimeout(600)
ok(await p.getByRole('button', { name: 'Back to lyrics (V)' }).count() === 1, 'art button opens the album view')
await p.getByRole('button', { name: 'Back to lyrics (V)' }).click()

// next: a followed desktop player, with the bridge stubbed to record commands
await p.evaluate(() => { window.__sent = []; window.hibiq = { command: async (c) => (window.__sent.push(c), true) } })
await store(p, '/src/state/playback.ts', `
  const s = m.usePlayback.getState()
  m.usePlayback.setState({ mode: 'desktop', media: { ...(s.media ?? {}), durationMs: 200000, volume: 0.5, muted: false, controls: { play: true, pause: true, seek: true, next: true, prev: true } } })`)
await p.waitForTimeout(300)
await p.getByRole('button', { name: /Next track/ }).click()
await p.getByRole('button', { name: /Previous track/ }).click()
await knob.focus()
await p.keyboard.press('ArrowUp')
await p.waitForTimeout(200)
const sent = await p.evaluate(() => window.__sent.map((c) => c.cmd))
ok(sent.includes('next') && sent.includes('prev') && sent.includes('volume'), `desktop: next, prev and volume reach the player (${sent.join(', ')})`)

// locked room: transport keys and seek lock, volume stays yours
await store(p, '/src/core/room.ts', `m.useRoom.setState({ status: 'live', role: 'member', open: false })`)
await p.waitForTimeout(300)
ok(await p.getByRole('button', { name: /Next track/ }).isDisabled() && await p.getByRole('button', { name: /Pause|Play/ }).first().isDisabled(), 'locked room disables the keys')
ok(await deck.evaluate((el) => el.classList.contains('locked')) && !(await knob.getAttribute('aria-disabled')), 'locked: volume still works')
await store(p, '/src/core/room.ts', `m.useRoom.setState({ status: 'idle', role: null, open: false })`)
await p.evaluate(() => { delete window.hibiq })

// idle hide (a pointer resting on the deck keeps it awake, so move it off first)
await p.mouse.move(640, 120); await p.mouse.move(650, 130)
await p.waitForTimeout(4200)
const idle = await p.evaluate(() => ({ idle: document.querySelector('.app').classList.contains('idle'), op: getComputedStyle(document.querySelector('.retro-deck')).opacity, pe: getComputedStyle(document.querySelector('.retro-deck')).pointerEvents }))
ok(idle.idle && Number(idle.op) < 0.05 && idle.pe === 'none', `hides when idle (opacity ${idle.op})`)
await p.mouse.move(700, 500)
await p.waitForTimeout(800)
ok(Number(await deck.evaluate((el) => getComputedStyle(el).opacity)) > 0.95, 'comes back on activity')

ok(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '))
await p.close()

// fps: bar vs retro at 1366x768, karaoke, normal and 4x CPU throttle
const g = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
async function fps(player, rate) {
  const q = await g.newPage({ viewport: { width: 1366, height: 768 } })
  await q.addInitScript((pl) => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: pl, autoHide: false }, version: 5 })) }, player)
  await q.goto(BASE)
  await demo(q).click()
  await q.waitForTimeout(2500)
  const cdp = await q.context().newCDPSession(q)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  await q.waitForTimeout(1000)
  const n = await q.evaluate(() => new Promise((res) => { let c = 0; const t0 = performance.now(); const f = () => { c++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(c / 3) }; requestAnimationFrame(f) }))
  await q.close()
  return Math.round(n * 10) / 10
}
const r = {}
// interleaved and best of two, so another test running on the machine skews both alike
for (const rate of [1, 4]) for (let i = 0; i < 2; i++) for (const pl of ['bar', 'retro']) r[`${pl}@${rate}x`] = Math.max(r[`${pl}@${rate}x`] ?? 0, await fps(pl, rate))
await g.close()
console.log('fps', JSON.stringify(r))
ok(r['retro@1x'] >= r['bar@1x'] - 3 && r['retro@4x'] >= r['bar@4x'] - 3, 'retro fps matches the bar (within 3 fps)')

await b.close()
console.log(fails ? `${fails} failed` : 'all passed')
process.exit(fails ? 1 : 0)
