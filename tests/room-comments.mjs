// Reel comments together: two clients in one room (real PeerJS). Each comments and likes; both see
// each other's comments with the right names, likes add up, and a rename shows on new comments.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio'] })
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
async function client(name) {
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => console.log(`[${name}] ERR`, e.message))
  await p.addInitScript((n) => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.room-name', n); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'classic-reel' }, version: 5 })) } }, name)
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForTimeout(800)
  return p
}
const panel = async (p) => {
  await p.mouse.move(600, 300)
  await p.keyboard.press('p')
  await p.getByRole('tab', { name: 'Listen' }).click()
}
const closePanel = (p) => p.keyboard.press('Escape')

const host = await client('Robin')
await panel(host)
await host.getByRole('button', { name: 'Create a room' }).click()
await host.waitForSelector('.room-code', { timeout: 20000 })
const code = (await host.locator('.room-code').textContent()).trim()
const mem = await client('Sam Lee')
await panel(mem)
await mem.getByLabel('Room code').fill(code)
await mem.getByRole('button', { name: 'Join' }).click()
await mem.waitForSelector('.room-code', { timeout: 20000 })
await closePanel(host)
await closePanel(mem)
await host.waitForTimeout(6000)

ok((await host.locator('.igc-together').textContent()).includes('1'), 'the sheet shows you are listening together')
ok(await host.locator('.igc-poster img').isVisible(), 'album poster on top of the sheet')

const say = async (p, text) => {
  await p.getByRole('textbox', { name: 'Write a comment' }).fill(text)
  await p.getByRole('button', { name: 'Post' }).click()
}
await say(host, 'host says hi')
await host.waitForTimeout(1200)
await say(mem, 'member was here')
await mem.waitForTimeout(1500)
const authors = async (p) => p.locator('.igc-comment.reply.mine, .igc-comment.reply.friend').evaluateAll((els) => els.map((e) => e.querySelector('.igc-meta b').textContent + ': ' + e.querySelector('.igc-text').textContent.trim()))
const ha = await authors(host)
const ma = await authors(mem)
console.log('  host sees:', ha)
console.log('  member sees:', ma)
ok(ha.some((x) => x.startsWith('robin:') && x.includes('host says hi')) && ha.some((x) => x.startsWith('sam.lee:') && x.includes('member was here')), 'host sees both comments with names')
ok(ma.some((x) => x.startsWith('robin:') && x.includes('host says hi')) && ma.some((x) => x.startsWith('sam.lee:') && x.includes('member was here')), 'member sees both comments with names')

// both like the same lyric comment: the count goes up by two on both screens
const first = (p) => p.locator('.igc-item[data-kind="lyric"]').last().locator('.igc-like') // the newest sung line is the one still on screen
const before = Number((await first(host).textContent()).replace(/\D/g, ''))
await host.keyboard.press('Space') // pause both so the comment being liked stays put
await mem.waitForTimeout(1200)
await first(host).click()
await first(mem).click()
await host.waitForTimeout(1200)
const hAfter = await first(host).textContent()
const mAfter = await first(mem).textContent()
console.log('  likes', before, '->', hAfter, '/', mAfter)
ok((await first(host).getAttribute('aria-pressed')) === 'true' && (await first(mem).getAttribute('aria-pressed')) === 'true', 'each sees their own like')
ok(hAfter === mAfter, 'both see the same like count')
const likers = await host.evaluate(() => Object.values(window.__room?.getState().feed.likes ?? {}).map((x) => x.length))
ok(likers.includes(2), `the host's room feed records both likes (${JSON.stringify(likers)})`)

// rename in Listen: later comments carry the new name
await panel(mem)
await mem.locator('#room-name-live').fill('Samantha')
await mem.locator('#room-name-live').press('Enter')
await closePanel(mem)
await mem.waitForTimeout(800)
await say(mem, 'new name')
await host.waitForTimeout(1500)
ok((await authors(host)).some((x) => x.startsWith('samantha:') && x.includes('new name')), 'a rename shows on new comments')
await host.screenshot({ path: 'reference/room-comments-host.png' })
await b.close()
process.exit(fails ? 1 : 0)
