// Reel comments feed: every new item (your comments, reactions, sung lines) lands at the bottom in
// time order, the newest is fully visible, and older rows scroll off the top and leave the DOM.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { BASE } from './url.mjs'
const CLIPS = 'reference/clips/s13-reels'
const b = await chromium.launch({ args: ['--mute-audio'] })
const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: { dir: CLIPS, size: { width: 1600, height: 900 } } })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.room-name', 'Robin'); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'classic-reel' }, version: 5 })) } })
await p.goto(BASE)
await demo(p).click()
await p.waitForTimeout(6000)
let failed = 0
const ok = (c, m) => { if (!c) failed++; console.log(c ? 'PASS' : 'FAIL', m) }

// the newest item sits fully inside the visible list, at its bottom
const newestVisible = () => p.evaluate(() => {
  const list = document.querySelector('.igc-list').getBoundingClientRect()
  const last = document.querySelector('.igc-list > .igc-item:last-child')?.getBoundingClientRect()
  return { ok: !!last && last.top >= list.top - 1 && last.bottom <= list.bottom + 1 && list.bottom - last.bottom < 40, gap: last ? Math.round(list.bottom - last.bottom) : null, h: last ? Math.round(last.height) : 0 }
})
const LONG = 'so the whole chorus keeps looping in my head, every line lands different at 3am and I keep replaying the bridge until the streetlights blur into one long gold line across the window glass tonight'
const mineSent = []
const post = async (text) => {
  await p.getByRole('textbox', { name: 'Write a comment' }).fill(text)
  await p.getByRole('button', { name: 'Post' }).click()
  mineSent.push(text.slice(0, 200))
  await p.waitForTimeout(1400)
  return newestVisible()
}

const plan = ['own one', 'own two', '🔥', 'own three', LONG, 'own four']
for (const text of plan) {
  if (isEmojiOnly(text)) {
    await p.getByRole('button', { name: `React ${text}` }).click()
    mineSent.push(text)
    await p.waitForTimeout(1400)
    const v = await newestVisible()
    ok(v.ok, `reaction ${text} is the newest and fully visible (gap ${v.gap}px)`)
  } else {
    const v = await post(text)
    ok(v.ok, `own comment "${text.slice(0, 14)}..." (${v.h}px tall) is the newest and fully visible (gap ${v.gap}px)`)
  }
}
function isEmojiOnly(t) { return /^\p{Extended_Pictographic}+$/u.test(t) }

// the long comment wraps over several lines and still sits fully visible
const longH = await p.evaluate((t) => [...document.querySelectorAll('.igc-item .igc-comment.mine .igc-text')].find((e) => e.textContent.includes(t.slice(0, 30)))?.getBoundingClientRect().height ?? 0, LONG)
ok(longH > 60, `long comment wraps across lines (${Math.round(longH)}px text)`)

// order: your comments are in the order you posted them, and sung lines never go backwards
const order = await p.evaluate(() => {
  const items = [...document.querySelectorAll('.igc-list > .igc-item')]
  const mine = items.map((e) => e.querySelector('.igc-comment.mine .igc-text')?.textContent ?? '').filter(Boolean)
  const idx = items.map((e) => Number(e.dataset.idx)).filter((n) => !Number.isNaN(n))
  const kinds = items.map((e) => e.dataset.kind)
  return { mine, idx, kinds }
})
const mineText = order.mine.map((t) => t.replace(/\s+/g, ' '))
const expect = plan.filter((t) => !isEmojiOnly(t)).map((t) => t.slice(0, 200))
ok(expect.every((t, i) => mineText.some((m) => m.includes(t.slice(0, 40))) && (i === 0 || mineText.findIndex((m) => m.includes(t.slice(0, 40))) > mineText.findIndex((m) => m.includes(expect[i - 1].slice(0, 40))))), 'your comments are in posting order')
ok(order.idx.every((n, i) => i === 0 || n >= order.idx[i - 1]), `sung lines are chronological (${order.idx.join(',')})`)
const firstOwn = order.kinds.indexOf('post')
const lastOwn = order.kinds.lastIndexOf('post')
ok(order.kinds.slice(firstOwn, lastOwn).includes('lyric') || order.idx.length < 2, 'sung lines are interleaved between your comments')

// a burst past the cap: the oldest rows leave the DOM, the count is capped, the newest stays visible
for (let i = 0; i < 44; i++) {
  await p.getByRole('textbox', { name: 'Write a comment' }).fill(`bulk ${i}`)
  await p.getByRole('button', { name: 'Post' }).click()
}
await p.waitForTimeout(1500)
const cap = await p.evaluate(() => ({ n: document.querySelectorAll('.igc-list > .igc-item').length, first: document.querySelector('.igc-list > .igc-item .igc-text')?.textContent ?? '' }))
ok(cap.n <= 40, `DOM capped at ${cap.n} rows`)
const oldGone = (await p.locator('.igc-comment.mine .igc-text', { hasText: 'own one' }).count()) === 0
ok(oldGone, 'the oldest comment has left the DOM')
const v = await newestVisible()
ok(v.ok, `newest bulk comment is fully visible at the bottom (gap ${v.gap}px)`)
const newestText = await p.evaluate(() => [...document.querySelectorAll('.igc-list .igc-comment.mine .igc-text')].at(-1)?.textContent ?? '')
ok(newestText.includes('bulk 43'), `newest is the last one posted (${newestText.trim().slice(0, 20)})`)

await p.screenshot({ path: 'reference/reel-scroll.png' })
await p.waitForTimeout(800)
ok(errs.length === 0, errs.length ? 'errors: ' + errs.join(' | ') : 'no page errors')
await ctx.close()
await b.close()
console.log(failed ? `${failed} FAILED` : 'all passed')
process.exit(failed ? 1 : 0)
