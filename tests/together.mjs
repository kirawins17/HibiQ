// Everything two people do together, with separate copies of HibiQ on one PC: the room, rights, a lost
// connection, the shared queue, Reel comments, Vespera, and how it all looks in three window sizes.
//
//   BASE=http://127.0.0.1:5173 OUT=pictures node tests/together.mjs [room drop full queue comments vespera layout offline valley]
//
// No part named: all of them. The people are "Test A" (host), "Test B" and "Test C".
// The two copies talk over real WebRTC. Only the introduction service (0.peerjs.com) is played by this
// file, so a run opens no rooms there; LIVE=1 uses the real one (about one room a part, "full" is skipped).
// Lyrics lookups get invented lines, and nothing is sent to the bug report service.
import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { chromium } from '@playwright/test'
import { demo } from './_demo.mjs'
import { BASE, args } from './url.mjs'

const OUT = process.env.OUT ?? 'reference/together'
const LIVE = !!process.env.LIVE
const PARTS = ['room', 'drop', 'full', 'queue', 'comments', 'vespera', 'layout', 'offline', 'valley']
const wanted = args.length ? args : PARTS
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  channel: process.env.CHANNEL ?? 'msedge',
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    ...(LIVE ? [] : ['--disable-features=WebRtcHideLocalIpsWithMdns'])], // so the packets can pass through this file
})
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
let part = ''
function ok(pass, name, detail = '') {
  results.push({ part, pass: !!pass, name, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  [${part}] ${name}${detail === '' ? '' : `  (${detail})`}`)
}
const note = (text) => console.log(`      [${part}] ${text}`)
/** true once `fn` is, or false after `ms` */
async function until(fn, ms = 8000, every = 100) {
  const end = Date.now() + ms
  for (;;) {
    if (await Promise.resolve().then(fn).catch(() => false)) return true
    if (Date.now() > end) return false
    await wait(every)
  }
}

/* ---------------- the introduction service, played here ---------------- */

const online = new Map() // peer id -> its socket

/**
 * A wire that can be cut. Every address a copy offers is swapped for one of ours, and what arrives there
 * is passed on, unless one of the two is `cut`: then packets vanish, as when the wifi is gone.
 * (The browser's own offline switch does not touch WebRTC.)
 */
const doors = new Map() // a copy's real port -> { door, address, port, ctx }
async function door(address, port, ctx) {
  if (doors.has(port)) return doors.get(port)
  const it = { address, port, ctx, door: createSocket('udp4') }
  doors.set(port, it)
  it.door.on('error', () => {})
  it.door.on('message', (packet, from) => {
    const sender = doors.get(from.port)
    if (sender && !sender.ctx.cut && !it.ctx.cut) sender.door.send(packet, it.port, it.address, () => {})
  })
  await new Promise((r) => it.door.bind(0, address, r))
  return it
}
/** the same message with our address in it, or null for an address we do not carry */
async function rewire(m, ctx) {
  const c = m.payload?.candidate
  if (m.type !== 'CANDIDATE' || !c?.candidate) return m
  const w = c.candidate.split(' ')
  if (w[2].toLowerCase() !== 'udp' || !/^\d+(\.\d+){3}$/.test(w[4]) || w[7] !== 'host') return null
  w[5] = (await door(w[4], Number(w[5]), ctx)).door.address().port
  return { ...m, payload: { ...m.payload, candidate: { ...c, candidate: w.join(' ') } } }
}
async function introductions(ctx) {
  await ctx.route(/0\.peerjs\.com\/.*\/id/, (r) => (ctx.down ? r.abort() : r.fulfill({ body: randomUUID(), headers: { 'access-control-allow-origin': '*' } })))
  await ctx.routeWebSocket(/0\.peerjs\.com/, (ws) => {
    if (ctx.down) return ws.close()
    const q = new URL(ws.url()).searchParams
    const id = q.get('id')
    const say = (m) => { try { ws.send(JSON.stringify(m)) } catch { /* it left */ } }
    if (online.has(id) && online.get(id).token !== q.get('token')) return say({ type: 'ID-TAKEN', payload: { msg: 'ID is taken' } })
    const me = { say, token: q.get('token'), close: () => ws.close() }
    online.set(id, me)
    ;(ctx.sockets ??= new Set()).add({ id, me })
    say({ type: 'OPEN' })
    ws.onMessage(async (raw) => {
      const m = await rewire(JSON.parse(raw), ctx)
      if (!m || m.type === 'HEARTBEAT') return
      const to = online.get(m.dst)
      if (to) to.say({ ...m, src: id })
      else if (m.type === 'OFFER') setTimeout(() => say({ type: 'EXPIRE', src: m.dst, dst: id }), 5000)
    })
    ws.onClose(() => online.get(id) === me && online.delete(id))
  })
}

/* ---------------- one person ---------------- */

const LINES = ['Paper boats along the kitchen floor', 'Every lamp a harbour, every door a shore', 'Count the quiet, fold it into two', 'Send the small one out to look for you', 'Tin roof rain and a kettle song', 'Nothing in the morning takes this long', 'Paper boats, paper boats', 'Tell the river that it floats']
const INVENTED = { id: 1, trackName: 'x', artistName: 'x', albumName: '', duration: 0, instrumental: false, plainLyrics: LINES.join('\n'), syncedLyrics: LINES.map((l, i) => `[00:${String(2 + i * 4).padStart(2, '0')}.00]${l}`).join('\n') }

async function person(name, { style, late = 0, size = { width: 1280, height: 800 }, start = true, gfx = 'low' } = {}) {
  const ctx = await browser.newContext({ viewport: size })
  if (!LIVE) await introductions(ctx)
  await ctx.route(/__nowplaying/, (r) => r.abort())
  await ctx.route(/supabase\.co/, (r) => r.abort())
  await ctx.route(/musicbrainz\.org|coverartarchive\.org|itunes\.apple\.com|api\.deezer\.com/, (r) => r.abort()) // they do not know invented songs
  await ctx.route(/lrclib\.net/, (r) => r.fulfill({ json: /search/.test(r.request().url()) ? [INVENTED] : INVENTED }))
  await ctx.addInitScript(({ name, style, late, gfx }) => {
    if (window.top === window && !sessionStorage.getItem('together')) {
      sessionStorage.setItem('together', '1')
      localStorage.setItem('hibiq.welcomed', '1')
      localStorage.setItem('hibiq.room-name', name)
      localStorage.setItem('vespera.gfx', gfx)
      if (style) localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style }, version: 5 }))
    }
    // the copy button must not touch the clipboard of the person at this PC
    navigator.clipboard.writeText = async (t) => { window.__copied = t }
    // a PC whose clock is wrong
    if (late) { const now = Date.now; Date.now = () => now() + late }
    // the links to the others, so a test can cut them
    const Real = window.RTCPeerConnection
    window.__links = []
    window.RTCPeerConnection = class extends Real { constructor(...a) { super(...a); window.__links.push(this) } }
    // Vespera shows its insides with ?dbg
    if (/\/vespera\//.test(location.pathname) && !/dbg/.test(location.search)) history.replaceState(null, '', `${location.search}&dbg`)
  }, { name, style, late, gfx })
  const page = await ctx.newPage()
  const who = { name, ctx, page, errors: [] }
  page.on('pageerror', (e) => who.errors.push(`page: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && who.errors.push(`console: ${m.text().slice(0, 220)} ${m.location().url?.slice(0, 90) ?? ''}`))
  await page.goto(BASE, { timeout: 90000 })
  if (start) {
    await demo(page).click()
    await until(() => page.evaluate(() => window.__hibiqProbe().playing), 10000)
  }
  return who
}

const probe = (p) => p.page.evaluate(() => ({ ...window.__hibiqProbe(), at: performance.timeOrigin + performance.now() }))
/** how far b is ahead of a, in ms, brought to the same instant */
async function apart(a, b) {
  const [x, y] = await Promise.all([probe(a), probe(b)])
  return Math.round(y.position - x.position - (x.playing ? y.at - x.at : 0))
}
const playing = async (p) => (await probe(p)).playing
const spread = (list) => { const s = list.map(Math.abs).sort((x, y) => x - y); return { p50: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], max: s.at(-1) } }

async function openListen(p) {
  if (await p.page.locator('#hibiq-menu.open').count()) return
  await p.page.evaluate(() => document.activeElement?.blur?.())
  await p.page.mouse.move(600, 300) // the buttons at the top come back when the mouse moves
  await p.page.getByRole('button', { name: /^Listen/ }).first().click()
  await p.page.locator('#hibiq-menu.open .room').waitFor()
}
async function closeMenu(p) {
  if (!(await p.page.locator('#hibiq-menu.open').count())) return
  await p.page.evaluate(() => document.activeElement?.blur?.())
  await p.page.keyboard.press('p')
  await until(async () => !(await p.page.locator('#hibiq-menu.open').count()), 3000)
}
async function makeRoom(host) {
  await openListen(host)
  await host.page.getByRole('button', { name: 'Create a room' }).click()
  await host.page.locator('.room-code').waitFor({ timeout: 25000 })
  return (await host.page.locator('.room-code').textContent()).trim()
}
async function join(p, code) {
  await openListen(p)
  await p.page.getByLabel('Room code').fill(code)
  await p.page.getByRole('button', { name: 'Join', exact: true }).click()
  await p.page.locator('.room-code').waitFor({ timeout: 25000 })
}
const members = (p) => p.page.locator('.room-member .room-name').allTextContents().then((l) => l.map((t) => t.trim()))
const error = (p) => p.page.locator('.room-error').textContent({ timeout: 200 }).catch(() => '')
const shot = (p, name) => p.page.screenshot({ path: `${OUT}/${name}.png` })
/** a key for the app itself, not for a button that has the focus */
async function key(p, k) {
  await closeMenu(p)
  await p.page.evaluate(() => document.activeElement?.blur?.())
  await p.page.keyboard.press(k)
}
const leave = async (p) => { await openListen(p); await p.page.getByRole('button', { name: /^(Leave|Close) the room/ }).click() }
async function done(...people) {
  for (const p of people) {
    const real = [...new Set(p.errors)].filter((e) => !/net::ERR_FAILED|__nowplaying|supabase|ERR_BLOCKED|youtube|doubleclick|googleads|postMessage/i.test(e))
    ok(!real.length, `${p.name}: no errors in the console`, real.slice(0, 4).join(' | '))
    await p.ctx.close()
  }
}

/* ---------------- parts ---------------- */

const run = {}

run.room = async () => {
  const a = await person('Test A')
  await wait(3000)
  const code = await makeRoom(a)
  ok(/^[A-HJ-NP-Z2-9]{6}$/.test(code), 'a room opens with a code of 6 characters', code)
  await a.page.getByRole('button', { name: 'Copy the room code' }).click()
  ok((await a.page.evaluate(() => window.__copied)) === code, 'Copy copies the code')

  // ways to put the code in, typed as a paste would arrive
  const b = await person('Test B', { late: 90_000 })
  await openListen(b)
  const field = b.page.getByLabel('Room code')
  const paste = async (text) => {
    await field.fill('')
    await field.focus()
    await b.page.keyboard.insertText(text)
    return field.inputValue()
  }
  for (const [what, text] of [['lower case', code.toLowerCase()], ['with a space in front', ` ${code}`], ['with a space in the middle', `${code.slice(0, 3)} ${code.slice(3)}`], ['with a dash in the middle', `${code.slice(0, 3)}-${code.slice(3)}`], ['in a link', `https://hibiq.app/room/${code}`]]) {
    const got = await paste(text)
    ok(got === code, `a code pasted ${what} is understood`, `"${text}" gives "${got}"`)
  }
  await field.fill('ABC')
  ok(await b.page.getByRole('button', { name: 'Join', exact: true }).isDisabled(), 'a short code cannot be sent')
  await field.fill('ZZZZZ2')
  await b.page.getByRole('button', { name: 'Join', exact: true }).click()
  const t0 = Date.now()
  await until(() => error(b), 15000)
  ok(/No room with that code/.test(await error(b)), 'a wrong code says so', `${await error(b)} after ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  ok(await b.page.getByRole('button', { name: 'Join', exact: true }).isEnabled(), 'and you can try again')

  await join(b, code)
  ok(await until(async () => (await members(a)).length === 2 && (await members(b)).length === 2), 'both see two people')
  ok((await members(a)).some((n) => n.startsWith('Test B')) && (await members(b)).some((n) => n.startsWith('Test A')), 'with the right names', (await members(b)).join(', '))
  ok((await probe(a)).title === (await probe(b)).title, 'both hear the same song', (await probe(b)).title)
  const caught = Date.now()
  ok(await until(async () => Math.abs(await apart(a, b)) < 100, 8000), 'the new one lands in the song within 100 ms, with a clock that is 90 s wrong', `${Date.now() - caught} ms, now ${await apart(a, b)} ms apart`)
  await wait(2000)
  const far = []
  for (let i = 0; i < 120; i++) { far.push(await apart(a, b)); await wait(500) }
  const s = spread(far)
  ok(s.p95 <= 100, 'they stay together for a minute', `half within ${s.p50} ms, 95% within ${s.p95} ms, most ${s.max} ms`)
  await shot(a, 'room-host')
  await shot(b, 'room-member')

  // the host drives
  await key(a, ' ')
  let t = Date.now()
  ok(await until(async () => !(await playing(a)) && !(await playing(b)), 3000), 'pause reaches both', `${Date.now() - t} ms`)
  await wait(400)
  ok(Math.abs(await apart(a, b)) < 150, 'paused at the same place', `${await apart(a, b)} ms apart`)
  await key(a, ' ')
  t = Date.now()
  ok(await until(async () => (await playing(a)) && (await playing(b)), 3000), 'play reaches both', `${Date.now() - t} ms`)
  await key(a, 'Shift+ArrowLeft')
  await wait(2500)
  ok((await probe(b)).position < 6000 && Math.abs(await apart(a, b)) < 150, 'back to the start reaches both', `Test B at ${Math.round((await probe(b)).position)} ms, ${await apart(a, b)} ms apart`)

  // rights
  await key(b, ' ')
  await wait(1200)
  ok((await playing(a)) && (await playing(b)), 'a member cannot pause the room')
  await openListen(a)
  await a.page.getByRole('button', { name: 'Make admin' }).click()
  await openListen(b)
  ok(await until(async () => (await b.page.locator('.room-role.admin').count()) === 1), 'an admin is shown as one on the other side')
  await key(b, ' ')
  ok(await until(async () => !(await playing(a)), 3000), 'an admin can pause the room')
  await key(b, ' ')
  ok(await until(async () => (await playing(a)) && (await playing(b)), 3000), 'and start it again')
  // two people press pause in the same second: both want silence
  await wait(1500)
  await closeMenu(a)
  await closeMenu(b)
  await Promise.all([key(a, ' '), key(b, ' ')])
  await wait(2500)
  ok(!(await playing(a)) && !(await playing(b)), 'both press pause at the same moment: it is paused', `Test A ${await playing(a) ? 'plays' : 'paused'}, Test B ${await playing(b) ? 'plays' : 'paused'}`)
  if (!(await playing(a))) await key(a, ' ')
  await wait(1500)
  await openListen(a)
  await a.page.getByRole('button', { name: 'Make member' }).click()
  await wait(600)
  await key(b, ' ')
  await wait(1200)
  ok(await playing(a), 'made a member again: no more pausing')
  await openListen(a)
  await a.page.getByRole('switch', { name: /Members can control/ }).click()
  await wait(600)
  await key(b, ' ')
  ok(await until(async () => !(await playing(a)), 3000), '"Members can control playback" lets a member pause')
  await key(b, ' ')
  await openListen(a)
  await a.page.getByRole('switch', { name: /Members can control/ }).click()

  // reactions and names
  await closeMenu(a)
  await closeMenu(b)
  await b.page.getByRole('button', { name: 'React 🔥' }).click()
  ok(await until(() => a.page.evaluate(() => [...document.querySelectorAll('*')].some((e) => !e.children.length && e.textContent === '🔥' && !e.closest('.room-reacts'))), 2500), 'a reaction shows on the other side')
  await openListen(b)
  await b.page.locator('#room-name-live').fill('Test B2')
  await b.page.locator('#room-name-live').press('Enter')
  await openListen(a)
  ok(await until(async () => (await members(a)).some((n) => n.startsWith('Test B2'))), 'a new name shows on the other side')

  // a song request the host accepts
  await b.page.getByRole('button', { name: /Request the song/ }).click()
  ok(await until(() => a.page.getByRole('button', { name: 'Play this for the room' }).count()), 'a request reaches the host')
  await a.page.getByRole('button', { name: 'Decline' }).click()
  ok(await until(async () => !(await b.page.locator('.room-req').count())), 'declined: it goes away on both sides')

  // reload and come back
  await b.page.reload()
  await demo(b.page).click()
  await join(b, code)
  await wait(1500)
  const list = await members(a)
  ok(list.length === 2, 'reload and join again: you are in the list once', list.join(', '))
  if (list.length !== 2) {
    await shot(a, 'bug-twice-in-the-list')
    const from = Date.now()
    const gone = await until(async () => (await members(a)).length === 2, 60000, 500)
    note(`the old entry ${gone ? `went away after ${((Date.now() - from) / 1000).toFixed(1)} s more` : 'was still there after a minute'}`)
  }
  ok(await until(async () => Math.abs(await apart(a, b)) < 150, 6000), 'and in the right place in the song', `${await apart(a, b)} ms`)

  // lock, remove
  const c = await person('Test C')
  await a.page.getByRole('switch', { name: /Lock the room/ }).click()
  await openListen(c)
  await c.page.getByLabel('Room code').fill(code)
  await c.page.getByRole('button', { name: 'Join', exact: true }).click()
  await until(() => error(c), 15000)
  ok(/locked/.test(await error(c)), 'a locked room says it is locked', await error(c))
  await a.page.getByRole('switch', { name: /Lock the room/ }).click()
  await join(c, code)
  ok(await until(async () => Math.abs(await apart(a, c)) < 150, 6000), 'a third one who comes late lands at the right second', `${await apart(a, c)} ms`)
  await leave(b)
  ok(await until(async () => !(await members(a)).some((n) => n.startsWith('Test B'))), 'someone who leaves is gone from the list')
  ok(await playing(b), 'and their own music goes on')
  await a.page.getByRole('button', { name: 'Remove Test C' }).click()
  ok(await until(async () => /removed/.test(await error(c)), 5000), 'someone who is removed is told', await error(c))
  await c.page.getByLabel('Room code').fill(code)
  await c.page.getByRole('button', { name: 'Join', exact: true }).click()
  await wait(3000)
  ok(!(await c.page.locator('.room-code').count()), 'and cannot come back')

  // the host closes the room
  await join(b, code)
  await wait(800)
  await leave(a)
  t = Date.now()
  const told = await until(async () => /closed the room/.test(await error(b)), 5000)
  ok(told, 'the host closes the room: the others are told', told ? `${Date.now() - t} ms` : `${await b.page.locator('.room-status').first().textContent({ timeout: 300 }).catch(() => '')}`)
  if (!told) {
    await shot(b, 'bug-host-closed')
    await until(() => error(b), 45000, 500)
    note(`Test B saw "${await error(b)}" after ${((Date.now() - t) / 1000).toFixed(1)} s`)
  }
  await done(a, b, c)
}

run.drop = async () => {
  const a = await person('Test A')
  const b = await person('Test B')
  const code = await makeRoom(a)
  await join(b, code)
  await until(async () => Math.abs(await apart(a, b)) < 100)
  await wait(1500)
  const status = () => b.page.locator('.room-status').first().textContent({ timeout: 300 }).catch(() => '(not in a room)')

  const lost = (off) => { // no packets, no introductions
    b.ctx.cut = b.ctx.down = off
    if (off) for (const x of b.ctx.sockets ?? []) x.me.close()
  }
  const twice = async () => { await openListen(a); return members(a) }
  if (LIVE) note('a silent line needs this file in between: skipped on the live service')
  else {
    // 1. nothing comes through for a while, then it is back. After about 20 s the browser gives the link up
    for (const [seconds, k] of [[15, 'Shift+ArrowLeft'], [25, ' ']]) {
      await closeMenu(a)
      await openListen(b)
      lost(true)
      await wait(1000)
      await key(a, k) // the host goes back to the start, or pauses, meanwhile
      await wait(3000)
      const d = await apart(a, b)
      ok(Math.abs(d) > 500 && (await playing(b)), 'the line is really cut, and the music plays on', `Test B is ${d} ms apart`)
      await wait((seconds - 4) * 1000)
      note(`${seconds} s in, Test B reads: ${await status()}`)
      lost(false)
      const back = Date.now()
      ok(await until(async () => (await playing(a)) === (await playing(b)) && Math.abs(await apart(a, b)) < 150, 40000), `the line is gone for ${seconds} s: back at the right place by itself`, `${((Date.now() - back) / 1000).toFixed(1)} s after it returned; Test B reads: ${await status()} ${await error(b)}`)
      ok((await twice()).length === 2, 'in the list once', (await members(a)).join(', '))
      if (Math.abs(await apart(a, b)) > 500 || !(await b.page.locator('.room-code').count())) { await shot(b, `bug-after-${seconds}-s`); await b.page.reload(); await demo(b.page).click(); await join(b, code) }
    }
    await key(a, ' ')
    let t

    // 2. the link breaks for good while the introduction service is out of reach
    await wait(2000)
    lost(true)
    for (const p of [a, b]) await p.page.evaluate(() => { for (const l of window.__links) l.close(); window.__links = [] })
    ok(await until(async () => /Reconnecting/.test(await status()), 12000), 'the link breaks: Test B reads that it is reconnecting', await status())
    ok(await playing(b), 'and the music plays on meanwhile')
    await shot(b, 'reconnecting')
    await wait(14000)
    lost(false)
    t = Date.now()
    const back = await until(async () => /In sync/.test(await status()), 40000, 250)
    ok(back, 'the service is back after 15 s: Test B returns by itself', back ? `${((Date.now() - t) / 1000).toFixed(1)} s` : `40 s later it reads: "${await status()}" ${await error(b)}`)
    if (!back) {
      await shot(b, 'bug-stuck-reconnecting')
      note(`errors: ${[...new Set(b.errors)].filter((e) => /^page/.test(e)).join(' | ')}`)
      await b.page.reload()
      await demo(b.page).click()
      await join(b, code)
    }
    ok(await until(async () => Math.abs(await apart(a, b)) < 150, 5000), 'at the right place', `${await apart(a, b)} ms`)

    // 3. HibiQ is killed without a goodbye, started again, and joins with the same code
    await wait(1500)
    b.ctx.cut = true
    await b.page.reload()
    await wait(500)
    b.ctx.cut = false
    await demo(b.page).click()
    await join(b, code)
    await wait(1000)
    const list = await twice()
    ok(list.length === 2, 'killed and started again: in the list once', list.join(', '))
    if (list.length !== 2) {
      await shot(a, 'bug-twice-in-the-list')
      t = Date.now()
      const gone = await until(async () => (await members(a)).length === 2, 60000, 500)
      note(`the old entry ${gone ? `went away after ${((Date.now() - t) / 1000).toFixed(1)} s more` : 'was still there a minute later'}`)
    }
  }
  b.errors.length = 0 // a lost line writes its own errors
  await leave(a)
  await done(a, b)
}

run.full = async () => {
  if (LIVE) return note('skipped on the live service: it needs 16 people')
  const a = await person('Test A')
  const code = await makeRoom(a)
  // 15 bare guests, slower than the 8 in 10 s the host accepts
  const crowd = await browser.newContext()
  await introductions(crowd)
  const page = await crowd.newPage()
  await page.goto(BASE)
  const peerjs = await page.evaluate(async () => {
    const at = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /peerjs/.test(n))
    for (const u of [at, '/node_modules/.vite/deps/peerjs.js', '/.vite-cache/deps/peerjs.js'].filter(Boolean)) if (await import(u).then((m) => (window.__Peer = m.Peer ?? m.default?.Peer), () => null)) return u
  })
  if (!peerjs) note('PeerJS could not be loaded for the crowd (a build hides it): skipped')
  else {
    for (let i = 1; i <= 15; i++) {
      await page.evaluate(([code, i]) => new Promise((res) => {
        const p = new window.__Peer()
        p.on('open', () => {
          const c = p.connect(`glow-lyrics-room-${code}`, { reliable: true })
          c.on('open', () => { c.send({ t: 'hello', profile: { name: `Guest ${i}`, hamster: 'blank', backdrop: 'sunny' }, token: `crowd-${i}`, taste: [] }); res() })
        })
        setTimeout(res, 6000)
      }), [code, i])
      await wait(1400)
    }
    const n = (await members(a)).length
    ok(n === 16, '16 people fit in a room', `${n} in the list`)
    await shot(a, 'room-full')
    const b = await person('Test B')
    await openListen(b)
    await b.page.getByLabel('Room code').fill(code)
    await b.page.getByRole('button', { name: 'Join', exact: true }).click()
    const t = Date.now()
    await until(() => error(b), 40000)
    ok(/full/i.test(await error(b)), 'number 17 is told that the room is full', `"${await error(b)}" after ${((Date.now() - t) / 1000).toFixed(1)} s`)
    if (!/full/i.test(await error(b))) await shot(b, 'bug-room-full')
    await done(b)
  }
  await crowd.close()
  await leave(a)
  await done(a)
}

const SONGS = [['aqz-KE-bpKQ', 'Paper Boats', 635], ['eRsGyueVLvQ', 'Tin Roof', 888], ['R6MlUcmOul8', 'Small Harbour', 734], ['M7lc1UVf-VE', 'Kettle Song', 1344]]
  .map(([videoId, title, s]) => ({ videoId, title, artist: 'Test Band', rawTitle: title, channel: 'Test Band', thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs: s * 1000 }))

run.queue = async () => {
  const a = await person('Test A', { start: false })
  const b = await person('Test B', { start: false })
  const q = (p, f, arg) => p.page.evaluate(([f, arg]) => window.__hibiqSearch[f](arg), [f, arg])
  const title = async (p) => (await probe(p)).title
  await q(a, 'playNow', SONGS[0])
  await q(b, 'playNow', SONGS[3])
  if (!(await until(async () => (await playing(a)) && (await playing(b)), 25000))) {
    note(`YouTube's player did not start here (${JSON.stringify(await a.page.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return { loading: s.loading, playing: s.playing, error: s.error } }))}): the shared queue is not tested`)
    await shot(a, 'youtube-did-not-start')
    return done(a, b)
  }
  await q(a, 'addToQueue', SONGS[1])
  await q(a, 'addToQueue', SONGS[2])
  const code = await makeRoom(a)
  await join(b, code)
  ok(await until(async () => (await title(b)) === SONGS[0].title, 10000), "the guest's player goes to the room's song", await title(b))
  const t = Date.now()
  ok(await until(async () => (await playing(b)) && Math.abs(await apart(a, b)) < 300, 25000), 'and to the right second', `${((Date.now() - t) / 1000).toFixed(1)} s, ${await apart(a, b)} ms`)
  // a late start is made up for at 5% more speed, not with a jump. YouTube stops these videos after about 45 s
  // in a browser that is not signed in, and HibiQ then skips them: the queue has to be done by then
  await wait(8000)
  const far = []
  for (let i = 0; i < 30; i++) { far.push(await apart(a, b)); await wait(500) }
  const s = spread(far)
  ok(s.p95 <= 250, 'on YouTube they stay together for 15 s', `half within ${s.p50} ms, 95% within ${s.p95} ms, most ${s.max} ms`)
  if (s.p95 > 250) note(`every half second: ${far.join(' ')}`)

  const queueOf = async (p) => {
    await closeMenu(p)
    if (!(await p.page.locator('.sp-qrow, .sp-qempty').count())) await key(p, 'q')
    await p.page.locator('.sp-qrow, .sp-qempty').first().waitFor({ timeout: 5000 })
    return p.page.locator('.q-plain .sp-meta b').allTextContents()
  }
  ok(await until(async () => (await queueOf(b)).join() === 'Tin Roof,Small Harbour', 5000), "the guest sees the host's queue", (await queueOf(b)).join(', '))
  await q(a, 'addToQueue', { ...SONGS[3], title: 'Added Later' })
  ok(await until(async () => (await queueOf(b)).includes('Added Later'), 5000), 'a song added by the host shows for the guest')
  // the host drags the second row over the first
  await queueOf(a)
  const row = (n) => a.page.locator('.q-next .sp-qrow').filter({ hasText: n }).first()
  const from = await row('Small Harbour').boundingBox()
  const to = await row('Tin Roof').boundingBox()
  await wait(1200)
  await shot(a, 'queue-host')
  await shot(b, 'queue-member')
  const grip = await row('Small Harbour').locator('[class*="grip"], [aria-label*="Drag"], [aria-label*="Move"]').first().boundingBox().catch(() => null)
  const at = grip ? { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 } : { x: from.x + 60, y: from.y + from.height / 2 }
  await a.page.mouse.move(at.x, at.y)
  await a.page.mouse.down()
  await a.page.mouse.move(at.x, to.y - 4, { steps: 14 })
  await wait(200)
  await a.page.mouse.up()
  ok(await until(async () => (await queueOf(b)).slice(0, 2).join() === 'Small Harbour,Tin Roof', 5000), 'a new order shows for the guest', (await queueOf(b)).join(', '))
  await key(a, 'q').catch(() => {})

  const next = (await queueOf(b))[0]
  await a.page.keyboard.press('Escape')
  await key(a, 'Shift+ArrowRight')
  const t1 = Date.now()
  ok(await until(async () => (await title(a)) === next && (await title(b)) === next, 10000), 'next: both go to the next song', `${await title(a)} / ${await title(b)}`)
  ok(await until(async () => (await playing(a)) && (await playing(b)) && Math.abs(await apart(a, b)) < 300, 20000), 'and start it together', `${((Date.now() - t1) / 1000).toFixed(1)} s, ${await apart(a, b)} ms`)
  await wait(6000)
  await key(a, 'Shift+ArrowLeft') // more than 3 s in: the start of the same song
  await wait(4000)
  const [pa, pb] = [await probe(a), await probe(b)]
  ok(pa.title === next && pa.position < 6500 && Math.abs(await apart(a, b)) < 400, 'previous goes back to the start for both', `Test A at ${Math.round(pa.position)} ms, Test B at ${Math.round(pb.position)} ms of "${pb.title}"`)
  // a vote of the guest: two of two are needed
  const vote = (p) => p.page.locator('.room .room-wide[aria-pressed]')
  await openListen(b)
  await vote(b).click()
  await openListen(a)
  ok(await until(async () => /\(1\/2\)/.test(await vote(a).textContent()), 3000), "the host sees the guest's vote")
  const was = await title(a)
  await vote(a).click()
  ok(await until(async () => (await title(a)) !== was && (await title(b)) === (await title(a)), 12000), 'two votes skip the song for both', `${await title(a)} / ${await title(b)}`)
  // the host's request button
  await b.page.getByRole('button', { name: /Request the song/ }).click()
  await until(() => a.page.getByRole('button', { name: 'Play this for the room' }).count())
  const asked = await title(b)
  await a.page.getByRole('button', { name: 'Play this for the room' }).click()
  await wait(3000)
  ok(await playing(a), 'accepting a request plays the asked song for the room', `asked "${asked}", Test A ${await playing(a) ? 'plays' : 'is paused at'} "${await title(a)}"`)
  if (!(await playing(a))) await shot(a, 'bug-request-accepted')
  await leave(a)
  await done(a, b)
}

run.comments = async () => {
  const a = await person('Test A', { style: 'classic-reel' })
  const b = await person('Test B', { style: 'classic-reel' })
  const box = (p) => p.page.getByRole('textbox', { name: 'Write a comment' })
  const say = async (p, text) => { await box(p).fill(text); await p.page.getByRole('button', { name: 'Post' }).click() }
  const posts = (p) => p.page.locator('.igc-comment.mine, .igc-comment.friend').evaluateAll((l) => l.map((e) => ({ who: e.querySelector('.igc-meta b').textContent, text: e.querySelector('.igc-text').textContent.replace(/^@\S+\s*/, '').trim(), mine: e.classList.contains('mine'), to: e.querySelector('.igc-at')?.textContent ?? '' })))
  const has = async (p, text) => (await posts(p)).filter((x) => x.text === text)
  await box(a).waitFor({ timeout: 20000 })

  // on your own
  await say(b, 'on my own')
  ok((await has(b, 'on my own')).length === 1, 'without a room a comment shows for yourself')
  await box(b).fill('   ')
  ok(await b.page.getByRole('button', { name: 'Post' }).isDisabled(), 'an empty comment cannot be sent')
  await box(b).fill('')

  const code = await makeRoom(a)
  await join(b, code)
  await closeMenu(a)
  await closeMenu(b)
  await until(async () => Math.abs(await apart(a, b)) < 100)
  ok(!(await has(a, 'on my own')).length, 'what you wrote before the room stays yours')
  await wait(1000)

  await say(a, 'hello from A')
  let t = Date.now()
  ok(await until(async () => (await has(b, 'hello from A')).length, 4000), 'a comment reaches the other', `${Date.now() - t} ms`)
  const [mine, theirs] = [(await has(a, 'hello from A'))[0], (await has(b, 'hello from A'))[0]]
  ok(mine?.who === 'test.a' && theirs?.who === 'test.a' && mine.mine && !theirs?.mine, 'under the right name on both sides', `${mine?.who} / ${theirs?.who}`)
  ok(mine?.to === theirs?.to, 'under the same line of the song', `${mine?.to} / ${theirs?.to}`)
  // the same line stands just above it on both screens
  const above = (p, text) => p.page.locator('.igc-item').evaluateAll((l, text) => { const i = l.findIndex((e) => e.textContent.includes(text)); for (let k = i - 1; k >= 0; k--) if (l[k].dataset.kind === 'lyric') return l[k].dataset.idx; return null }, text)
  ok((await above(a, 'hello from A')) === (await above(b, 'hello from A')), 'at the same place in the song', `after line ${await above(a, 'hello from A')} / ${await above(b, 'hello from A')}`)

  // pause, so the newest comments stay on screen
  await key(a, ' ')
  await wait(1200)
  const TEXTS = {
    'HTML stays text': '<img src=x onerror="window.__hit=1"><b>bold</b>',
    emoji: '👩‍👩‍👧‍👦🏳️‍🌈🇮🇳❤️‍🔥 ok',
    'right to left': 'مرحبا، هذه أغنية جميلة',
    Hindi: 'यह गाना बहुत सुंदर है, क्षितिज',
    '200 letters': 'long '.repeat(39) + 'last!',
    'one long word': 'W'.repeat(200),
  }
  for (const [what, text] of Object.entries(TEXTS)) {
    await say(b, text)
    ok(await until(async () => (await has(a, text)).length === 1 && (await has(b, text)).length === 1, 4000), `${what}: arrives whole, once`, (await posts(a)).at(-1)?.text.slice(0, 40))
    await wait(1100)
  }
  ok(!(await a.page.evaluate(() => window.__hit)) && !(await b.page.evaluate(() => window.__hit)) && !(await a.page.locator('.igc-text img').count()), 'the HTML did nothing')
  ok(await a.page.locator('.igc-comment').evaluateAll((l) => l.every((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= document.querySelector('.igc-sheet').getBoundingClientRect().right + 1)), 'nothing sticks out of the sheet')
  await shot(a, 'comments-host')
  await shot(b, 'comments-member')

  // three quick ones
  for (const n of [1, 2, 3]) { await say(b, `quick ${n}`); await wait(250) }
  await wait(2500)
  const quick = (await posts(a)).filter((x) => x.text.startsWith('quick')).map((x) => x.text)
  ok(quick.length === 3, 'three quick comments all arrive', `${quick.join(', ')} of 3; the box is ${JSON.stringify(await box(b).inputValue())}`)
  if (quick.length !== 3) await shot(b, 'bug-quick-comments')
  await wait(1000)
  // both in the same instant
  await box(a).fill('same time A')
  await box(b).fill('same time B')
  await Promise.all([a, b].map((p) => p.page.getByRole('button', { name: 'Post' }).click()))
  ok(await until(async () => (await Promise.all([a, b].flatMap((p) => ['A', 'B'].map((x) => has(p, `same time ${x}`))))).every((l) => l.length === 1), 4000), 'two comments in the same instant: both see both')
  const order = async (p) => (await posts(p)).filter((x) => x.text.startsWith('same time')).map((x) => x.text.at(-1)).join('')
  ok((await order(a)) === (await order(b)), 'in the same order', `${await order(a)} / ${await order(b)}`)

  // likes
  const heart = (p) => p.page.locator('.igc-item').filter({ hasText: 'same time A' }).locator('.igc-like')
  await heart(b).click()
  ok(await until(async () => (await heart(a).textContent()).trim() === '1', 3000), 'a like is counted on the other side')

  // a name in Hindi keeps its vowel signs
  await openListen(b)
  await b.page.locator('#room-name-live').fill('टेस्ट बी')
  await b.page.locator('#room-name-live').press('Enter')
  await closeMenu(b)
  await wait(1100)
  await say(b, 'new name')
  await until(async () => (await has(a, 'new name')).length)
  const hindi = (await has(a, 'new name'))[0]?.who
  ok(hindi === 'टेस्ट.बी', 'a name in Hindi is shown right', hindi)
  if (hindi !== 'टेस्ट.बी') await shot(a, 'bug-hindi-name')

  // reload and rejoin: your own comments are still yours
  await b.page.reload()
  await demo(b.page).click()
  await join(b, code)
  await closeMenu(b)
  ok(await until(async () => (await has(b, 'new name')).length, 5000), 'after a reload the comments are still there')
  await wait(1500)
  ok((await above(b, 'new name')) === (await above(a, 'new name')), 'at the place in the song where they were written', `after line ${await above(a, 'new name')} for Test A, ${await above(b, 'new name') ?? 'before the first line'} for Test B`)
  const again = (await has(b, 'new name'))[0]
  ok(again?.mine, 'and yours are still marked as yours', again?.mine ? '' : 'they read "In your room", as if someone else wrote them')
  if (!again?.mine) await shot(b, 'bug-own-comment-after-reload')
  await leave(a)
  await until(async () => !(await b.page.locator('.igc-together').count()), 40000)
  await closeMenu(b)
  await say(b, 'room is gone')
  ok((await has(b, 'room is gone')).length === 1, 'after the room you can still write for yourself')
  await done(a, b)
}

run.vespera = async () => {
  const opts = { style: 'ipod', size: { width: 1280, height: 800 }, gfx: process.env.GFX ?? 'low' }
  const a = await person('Test A', opts)
  const b = await person('Test B', opts)
  await join(b, await makeRoom(a))
  await closeMenu(a)
  await closeMenu(b)
  await until(async () => Math.abs(await apart(a, b)) < 100)
  const enter = async (p) => {
    await p.page.locator('.ipod-menu').click()
    await p.page.waitForFunction(() => document.querySelector('.world iframe')?.contentWindow.vespera?.on, null, { timeout: 60000 })
    p.game = p.page.frames().find((f) => /\/vespera\//.test(f.url()))
    await p.game.waitForFunction(() => document.querySelector('#start').classList.contains('off'), null, { timeout: 90000 })
    await wait(1500)
  }
  const look = (p) => p.game.evaluate(() => window.vespera.look())
  const sees = async (p) => (await look(p)).people
  await enter(a)
  ok((await sees(a)).length === 0, 'alone in the valley: nobody else is there')
  await enter(b)
  note(`drawn by ${await a.game.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const x = g?.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown' })}`)
  ok(await until(async () => (await sees(a))[0]?.name === 'Test B' && (await sees(b))[0]?.name === 'Test A', 6000), 'both see each other, by name', JSON.stringify([(await sees(a)).map((x) => x.name), (await sees(b)).map((x) => x.name)]))

  // face to face in the open, then Test B walks
  await a.game.evaluate(() => window.__go(-6, 14, 0))
  await b.game.evaluate(() => window.__go(-6, 9, Math.PI))
  const near = async () => { const [s, me] = [(await sees(a))[0], await look(b)]; return s ? Math.hypot(s.x - me.x, s.z - me.z) : 99 }
  ok(await until(async () => (await near()) < 0.4, 5000), 'they stand where they stand', `${(await near()).toFixed(2)} m off`)
  await shot(a, 'vespera-host')
  await shot(b, 'vespera-member')
  const from = await look(b)
  await b.page.keyboard.down('w')
  const trail = []
  for (let i = 0; i < 20; i++) { await wait(100); const s = (await sees(a))[0]; if (s) trail.push([s.x, s.z]) }
  await b.page.keyboard.up('w')
  const to = await look(b)
  const walked = Math.hypot(to.x - from.x, to.z - from.z)
  ok(walked > 2, 'W walks', `${walked.toFixed(1)} m in 2 s`)
  const steps = trail.slice(1).map((q, i) => Math.hypot(q[0] - trail[i][0], q[1] - trail[i][1]))
  ok(Math.max(...steps) < 1.6, 'the other one walks without jumps', `longest step ${Math.max(...steps).toFixed(2)} m in about 0.1 s`)
  ok(await until(async () => (await near()) < 0.4, 3000), 'and ends at the same place', `${(await near()).toFixed(2)} m off`)

  // turned round four times (the game counts on and on), then sitting on the ground: still there for the other
  const facing = () => b.game.evaluate(() => window.vespera.me()[4])
  await b.game.evaluate(() => window.__go(-6, 9, Math.PI + 8 * Math.PI))
  await wait(1200)
  const turned = (await sees(a)).length
  ok(turned === 1, 'someone who turned round and round is still there', `facing ${await facing()} rad, seen: ${turned}`)
  if (!turned) await shot(a, 'bug-vespera-turned')
  await b.game.evaluate(() => window.__go(-6, 9, Math.PI))
  await until(async () => (await sees(a)).length === 1, 3000)
  const seat = (floor) => b.game.evaluate((floor) => { const i = window.__seats.findIndex((s) => ((s.y ?? -99) + 0.45 - window.__ground(s.x, s.z) < 0.3) === floor && s.y != null); if (i >= 0) window.__sitAt(i); return i }, floor)
  for (const [floor, what] of [[false, 'on a seat'], [true, 'on the ground']]) {
    const i = await seat(floor)
    if (i < 0) { note(`no place to sit ${what}`); continue }
    await wait(1500)
    const n = (await sees(a)).length
    ok(n === 1, `someone who sits ${what} is still there`, `state ${await b.game.evaluate(() => window.vespera.me()[5])}, seen: ${n}`)
    if (!n) await shot(a, 'bug-vespera-sits')
  }
  await b.game.evaluate(() => window.__go(-6, 9, Math.PI))
  await wait(800)

  // the music
  ok((await playing(a)) && (await playing(b)) && Math.abs(await apart(a, b)) < 150, 'the music goes on in the valley, together', `${await apart(a, b)} ms`)
  ok((await look(a)).title === (await look(b)).title, 'the player in the hand shows the same song', (await look(a)).title)
  await b.game.evaluate(() => window.vespera.on('toggle'))
  await wait(1200)
  ok(await playing(a), 'a member cannot pause the room from the valley')
  await a.game.evaluate(() => window.vespera.on('toggle'))
  ok(await until(async () => !(await look(b)).playing, 3000), 'the host can, and the valley of the other knows')
  await a.game.evaluate(() => window.vespera.on('toggle'))
  const fps = (p) => p.game.evaluate(() => new Promise((res) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 4000 ? requestAnimationFrame(f) : res(Math.round(n / 4)) }; requestAnimationFrame(f) }))
  const both = await Promise.all([fps(a), fps(b)])
  ok(Math.min(...both) >= 25, 'both run smoothly side by side', `${both.join(' and ')} frames a second`)

  // leaving and coming back
  const exit = async (p) => { await p.page.keyboard.press('Escape'); await wait(400); await p.page.keyboard.press('Escape'); return until(async () => !(await p.page.locator('.world').count()), 8000) }
  await b.page.locator('.world iframe').evaluate((f) => f.contentWindow.focus())
  ok(await exit(b), 'Esc twice goes back to HibiQ')
  ok(await until(async () => !(await sees(a)).length, 7000), 'who left the valley is gone for the other')
  ok(await playing(b), 'and the music plays on')
  ok(await b.page.locator('.ipod-menu').isVisible(), 'the player is back on screen')
  await enter(b)
  ok(await until(async () => (await sees(a)).length === 1 && (await sees(b)).length === 1, 6000), 'back in the valley: both see each other again')
  await a.page.locator('.world iframe').evaluate((f) => f.contentWindow.focus())
  await exit(a)
  await leave(a)
  ok(await until(async () => !(await sees(b)).length, 40000), 'the room closes: Test B walks alone')
  ok(await b.game.evaluate(() => !!window.vespera), 'and the valley stays open')
  await done(a, b)
}

// What people do while the line is down must not get lost, and nobody is thrown out for a minute without internet.
run.offline = async () => {
  if (LIVE) return note('a silent line needs this file in between: skipped on the live service')
  const a = await person('Test A', { style: 'classic-reel' })
  const b = await person('Test B', { style: 'classic-reel' })
  const c = await person('Test C', { style: 'classic-reel' })
  const code = await makeRoom(a)
  await join(b, code)
  await join(c, code)
  await until(async () => (await members(a)).length === 3)
  const lost = (p, off) => { p.ctx.cut = p.ctx.down = off; if (off) for (const x of p.ctx.sockets ?? []) x.me.close() }
  const box = (p) => p.page.getByRole('textbox', { name: 'Write a comment' })
  const count = (p, text) => p.page.locator('.igc-item').filter({ hasText: text }).count()
  const say = async (p, text) => { await box(p).fill(text); await p.page.getByRole('button', { name: 'Post' }).click() }

  // an admin says no to a request
  await a.page.getByRole('button', { name: /admin/i }).first().click()
  ok(await until(async () => (await b.page.locator('.room-req').count()) === 0 && (await b.page.locator('.room-role.admin').count()) === 1, 4000), 'Test B is an admin')
  await openListen(c)
  await c.page.getByRole('button', { name: /^(Ask|Request|Suggest)/ }).first().click()
  ok(await until(async () => (await b.page.locator('.room-req').count()) === 1, 4000), 'a request reaches the admin')
  await b.page.getByRole('button', { name: 'Decline' }).click()
  ok(await until(async () => !(await a.page.locator('.room-req').count()) && !(await c.page.locator('.room-req').count()), 4000), 'the admin declines it: it is gone for everyone', `host still shows ${await a.page.locator('.room-req').count()}`)

  // the line is cut, and Test B writes, before HibiQ itself notices
  for (const p of [a, b, c]) await closeMenu(p)
  await wait(500)
  lost(b, true)
  await wait(700)
  await say(b, 'written without a line')
  ok(await until(() => count(b, 'written without a line'), 2000), 'a comment written without internet shows for yourself at once')
  ok(!(await count(a, 'written without a line')), 'and has not got out')
  await wait(26000) // the link is given up by now
  await say(b, 'written while reconnecting')
  await key(a, 'Shift+ArrowLeft')
  await wait(33000)
  ok(await b.page.locator('.room-chip').count(), 'a minute without internet: still in the room')
  await shot(b, 'a-minute-offline')
  lost(b, false)
  const t = Date.now()
  ok(await until(async () => (await count(a, 'written without a line')) === 1 && (await count(a, 'written while reconnecting')) === 1 && (await count(c, 'written while reconnecting')) === 1, 40000), 'back online: both comments reach the others', `${((Date.now() - t) / 1000).toFixed(1)} s`)
  await wait(4000)
  ok((await count(a, 'written')) === 2 && (await count(b, 'written')) === 2 && (await count(c, 'written')) === 2, 'each of them once, for all three', `${await count(a, 'written')} / ${await count(b, 'written')} / ${await count(c, 'written')}`)
  ok(await until(async () => Math.abs(await apart(a, b)) < 150, 8000), 'at the right place in the song', `${await apart(a, b)} ms`)
  await openListen(b)
  ok((await b.page.locator('.room-role.admin').count()) === 1, 'and still an admin')
  await openListen(a)
  ok((await members(a)).length === 3, 'everyone in the list once', (await members(a)).join(', '))

  // six comments as fast as you can type them: the limit slows them down, it does not eat them
  await closeMenu(c)
  for (let i = 0; i < 7; i++) await say(c, `quick ${i}`)
  await closeMenu(a)
  ok(await until(async () => (await count(a, 'quick ')) === 7, 15000), 'seven comments in a row all arrive', `${await count(a, 'quick ')} of 7`)

  // the host is the one without internet
  lost(a, true)
  await wait(40000)
  lost(a, false)
  ok(await until(async () => Math.abs(await apart(a, b)) < 150 && Math.abs(await apart(a, c)) < 150 && (await b.page.locator('.room-chip').count()) && (await c.page.locator('.room-chip').count()), 45000), 'the host is gone for 40 s: the others find back by themselves', `${await apart(a, b)} and ${await apart(a, c)} ms`)
  await openListen(a)
  ok(await until(async () => (await members(a)).length === 3, 20000), 'and all three are in the list', (await members(a)).join(', '))
  for (const p of [a, b, c]) p.errors.length = 0
  await leave(a)
  await done(a, b, c)
}

// Three people in Vespera, and one of them loses the internet there.
run.valley = async () => {
  const opts = { style: 'ipod', size: { width: 960, height: 600 }, gfx: 'low' }
  const all = [await person('Test A', opts), await person('Test B', opts), await person('Test C', opts)]
  const [a, b, c] = all
  const code = await makeRoom(a)
  await join(b, code)
  await join(c, code)
  for (const p of all) {
    await closeMenu(p)
    await p.page.locator('.ipod-menu').click()
    await p.page.waitForFunction(() => document.querySelector('.world iframe')?.contentWindow.vespera?.on, null, { timeout: 60000 })
    p.game = p.page.frames().find((f) => /\/vespera\//.test(f.url()))
    await p.game.waitForFunction(() => document.querySelector('#start').classList.contains('off'), null, { timeout: 90000 })
  }
  const sees = async (p) => (await p.game.evaluate(() => window.vespera.look())).people.map((x) => x.name).sort().join()
  const everyone = async () => (await sees(a)) === 'Test B,Test C' && (await sees(b)) === 'Test A,Test C' && (await sees(c)) === 'Test A,Test B'
  ok(await until(everyone, 10000), 'all three see the other two', (await Promise.all(all.map(sees))).join(' | '))
  await Promise.all(all.map((p, i) => p.game.evaluate((i) => window.__go(-6 + i * 1.5, 12, 0), i)))
  const off = async (seer, name, p) => { const [s, me] = await Promise.all([seer.game.evaluate((n) => window.vespera.look().people.find((x) => x.name === n), name), p.game.evaluate(() => window.vespera.look())]); return s ? Math.hypot(s.x - me.x, s.z - me.z) : 99 }
  ok(await until(async () => (await off(b, 'Test C', c)) < 0.5 && (await off(c, 'Test B', b)) < 0.5, 6000), 'two guests see each other in the right place', `${(await off(b, 'Test C', c)).toFixed(2)} m`)
  if (!LIVE) {
    b.ctx.cut = b.ctx.down = true
    for (const x of b.ctx.sockets ?? []) x.me.close()
    await wait(35000)
    ok((await sees(a)) === 'Test C' && (await sees(c)) === 'Test A', 'Test B lost the internet: no frozen figure stays behind', `${await sees(a)} | ${await sees(c)}`)
    ok((await sees(b)) === '', 'and Test B sees no frozen friends', await sees(b))
    b.ctx.cut = b.ctx.down = false
    const t = Date.now()
    ok(await until(everyone, 45000), 'back online: all three see each other again, without leaving the valley', `${((Date.now() - t) / 1000).toFixed(1)} s; ${(await Promise.all(all.map(sees))).join(' | ')}`)
  }
  // one is closed for good
  await c.ctx.close()
  ok(await until(async () => (await sees(a)) === 'Test B' && (await sees(b)) === 'Test A', 15000), 'Test C closes HibiQ: gone from the valley for both', `${await sees(a)} | ${await sees(b)}`)
  a.errors.length = b.errors.length = 0
  await a.ctx.close()
  await b.ctx.close()
}

run.layout = async () => {
  for (const [width, height] of [[1280, 800], [1920, 1080], [900, 700]]) {
    const size = `${width}x${height}`
    const a = await person('Test A', { style: 'classic-reel', size: { width, height } })
    const b = await person('Test B with a very long na', { style: 'classic-reel', size: { width, height } })
    await join(b, await makeRoom(a))
    await until(async () => (await members(a)).length === 2)
    await wait(1200)
    // buttons, fields and names of the room must be inside the window, and whole
    const cutOff = (p) => p.page.evaluate(() => [...document.querySelectorAll('.room button, .room input, .room-name, .room-code, .room-chip, .room-chip button, .igc-bar, .igc-sheet, .igc-together')].filter((e) => e.checkVisibility()).filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== 'ellipsis' && e.tagName !== 'INPUT') }).map((e) => `${e.className || e.tagName}: ${e.textContent.slice(0, 24)}`))
    for (const p of [a, b]) {
      const bad = await cutOff(p)
      ok(!bad.length, `${size}, ${p === a ? 'host' : 'member'}: the Listen page fits`, bad.slice(0, 4).join(' | '))
    }
    await shot(a, `listen-host-${size}`)
    await a.page.getByRole('button', { name: /^Close the room/ }).scrollIntoViewIfNeeded()
    await wait(300)
    await shot(a, `listen-host-end-${size}`)
    await shot(b, `listen-member-${size}`)
    await closeMenu(a)
    await closeMenu(b)
    await b.page.getByRole('textbox', { name: 'Write a comment' }).fill('hello there')
    await b.page.getByRole('button', { name: 'Post' }).click()
    await wait(1800)
    await a.page.mouse.move(width / 2, height / 2)
    await wait(600)
    const bad = await cutOff(a)
    ok(!bad.length, `${size}: the comments and the room's bar fit`, bad.slice(0, 4).join(' | '))
    // the room's bar must not lie over the sheet's own controls
    const over = await a.page.evaluate(() => { const c = document.querySelector('.room-chip')?.getBoundingClientRect(); const s = document.querySelector('.igc-sheet')?.getBoundingClientRect(); return c && s ? Math.max(0, Math.min(c.right, s.right) - Math.max(c.left, s.left)) * Math.max(0, Math.min(c.bottom, s.bottom) - Math.max(c.top, s.top)) : -1 })
    ok(over <= 0, `${size}: the room's bar does not cover the comments`, `${Math.round(over)} px²`)
    // every reaction can be pressed: nothing lies over it
    const hidden = await a.page.evaluate(() => [...document.querySelectorAll('.room-react')].filter((e) => { const r = e.getBoundingClientRect(); return !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }).map((e) => e.textContent))
    ok(!hidden.length, `${size}: every reaction in the room's bar can be pressed`, hidden.length ? `covered: ${hidden.join(' ')}` : '')
    await shot(a, `comments-${size}`)
    await leave(a)
    await done(a, b)
  }
}

for (const name of wanted) {
  part = name
  if (!run[name]) { console.log(`no such part: ${name}`); process.exitCode = 1; continue }
  const before = browser.contexts()
  try {
    await run[name]()
  } catch (e) {
    ok(false, 'the part ran to its end', String(e.message).split('\n').slice(0, 3).join(' '))
    let i = 0
    for (const c of browser.contexts()) if (!before.includes(c)) for (const p of c.pages()) await p.screenshot({ path: `${OUT}/stopped-${name}-${i++}.png` }).catch(() => {})
  }
  for (const c of browser.contexts()) if (!before.includes(c)) await c.close()
}
await browser.close()
for (const d of doors.values()) d.door.close()
const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length} of ${results.length} passed${LIVE ? ' (live service)' : ''}`)
for (const f of failed) console.log(`FAIL  [${f.part}] ${f.name}${f.detail === '' ? '' : `  (${f.detail})`}`)
process.exit(failed.length || process.exitCode ? 1 : 0)
