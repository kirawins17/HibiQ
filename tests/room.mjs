// Listen together, end to end: two separate clients (admin + member) in one room over the real
// PeerJS service. Checks drift, pause, seek, permissions, promotion and rejoin.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { BASE } from './url.mjs'
const b = await chromium.launch()
const results = []
const ok = (name, pass, detail = '') => {
  results.push(pass)
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`)
}
async function client(name) {
  const ctx = await b.newContext({ viewport: { width: 1400, height: 860 } })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => console.log(`[${name}] ERR`, e.message))
  await p.addInitScript((n) => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.room-name', n) } }, name)
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForTimeout(800)
  return { ctx, p }
}
const pos = (p) => p.evaluate(() => window.__hibiqProbe().position)
const playing = (p) => p.evaluate(() => window.__hibiqProbe().playing)
async function openTogether(p) {
  await p.mouse.move(600, 300)
  await p.keyboard.press('p')
  await p.getByRole('tab', { name: 'Listen' }).click()
}

const host = await client('Robin')
await host.p.waitForTimeout(4000) // the host is a few seconds into the song; the member starts at 0
await openTogether(host.p)
await host.p.getByRole('button', { name: 'Create a room' }).click()
await host.p.waitForSelector('.room-code', { timeout: 20000 })
const code = (await host.p.locator('.room-code').textContent()).trim()
ok('room created with a 6-character code', /^[A-HJ-NP-Z2-9]{6}$/.test(code), code)

const mem = await client('Sam')
await openTogether(mem.p)
await mem.p.getByLabel('Room code').fill(code)
await mem.p.getByRole('button', { name: 'Join' }).click()
await mem.p.waitForSelector('.room-code', { timeout: 20000 })
await host.p.waitForFunction(() => document.querySelectorAll('.room-member').length === 2, null, { timeout: 10000 })
ok('host sees the member', true)

async function drift() {
  const [a, c] = await Promise.all([pos(host.p), pos(mem.p)])
  return Math.round(c - a)
}
await mem.p.waitForTimeout(3500)
let d = await drift()
ok('member snapped to the host (<= 300 ms)', Math.abs(d) <= 300, `drift ${d} ms`)

// host pauses: the member pauses
await host.p.keyboard.press('Escape')
await host.p.mouse.click(700, 200)
await host.p.keyboard.press(' ')
await mem.p.waitForTimeout(1500)
ok('host pause reaches the member', (await playing(host.p)) === false && (await playing(mem.p)) === false)
await host.p.keyboard.press(' ')
await mem.p.waitForTimeout(1500)
ok('host play reaches the member', (await playing(mem.p)) === true)

// host jumps back to the start: the member follows
await host.p.keyboard.press('Shift+ArrowLeft')
await mem.p.waitForTimeout(2500)
d = await drift()
ok('host seek reaches the member', Math.abs(d) <= 300 && (await pos(mem.p)) < 4000, `drift ${d} ms, member at ${Math.round(await pos(mem.p))} ms`)

// a plain member cannot pause the room
await mem.p.keyboard.press('Escape')
await mem.p.mouse.click(700, 200)
await mem.p.keyboard.press(' ')
await host.p.waitForTimeout(1200)
ok('member without rights cannot pause', (await playing(host.p)) === true)

// promote, then the member can
await host.p.keyboard.press('p')
await host.p.getByRole('tab', { name: 'Listen' }).click()
await host.p.getByRole('button', { name: 'Make admin' }).click()
await mem.p.waitForTimeout(800)
await host.p.screenshot({ path: 'reference/room-host.png' })
await mem.p.screenshot({ path: 'reference/room-member.png' })
await mem.p.keyboard.press(' ')
await host.p.waitForTimeout(1500)
ok('promoted admin can pause the room', (await playing(host.p)) === false)
await mem.p.keyboard.press(' ')
await host.p.waitForTimeout(1500)

// rejoin after a disconnect snaps back to the live position
await mem.p.reload()
await demo(mem.p).click()
await mem.p.waitForTimeout(500)
await openTogether(mem.p)
await mem.p.getByLabel('Room code').fill(code)
await mem.p.getByRole('button', { name: 'Join' }).click()
await mem.p.waitForSelector('.room-code', { timeout: 20000 })
await mem.p.waitForTimeout(3500)
d = await drift()
ok('rejoin snaps to the live position', Math.abs(d) <= 300, `drift ${d} ms`)

const pass = results.filter(Boolean).length
console.log(`${pass}/${results.length} passed`)
await b.close()
process.exit(pass === results.length ? 0 : 1)
