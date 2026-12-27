// A party across systems: a Windows and a Mac page, each hosting once, and a third guest, with every computer's clock wrong by
// minutes. They join, stay in time, come back after one drops, and nothing they say names a system or is new since 3.13.
// The network is the local stand-in (delay, jitter, loss).   node tests/mixed-room.mjs http://127.0.0.1:5351 [chromium|webkit]
import { chromium, webkit } from 'playwright'
import { execSync } from 'node:child_process'
import { BASE } from './url.mjs'
import { demo } from './_demo.mjs'
import { silent } from './_silent.mjs'
const engine = process.argv.includes('webkit') ? webkit : chromium
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const old = new Set([...execSync('git show b4ad5cd:src/core/room.ts').toString().matchAll(/\| \{ t: '(\w+)'/g)].map((m) => m[1]))
const b = await engine.launch(engine === chromium ? { args: ['--mute-audio'] } : {})
async function run(hostOs, guestOs) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 700 } }), errs = []; await silent(ctx)
  const open = async (os, name, skew) => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`${name}: ${e.message}`)); await p.route(/__nowplaying/, (r) => r.abort())
    await p.addInitScript(([os, skew]) => {
      const real = Date.now.bind(Date); Date.now = () => real() + skew; window.__real = real
      window.__hibiqRoomNet = { latency: [30, 120], loss: 0.02 }; window.__said = []
      const post = BroadcastChannel.prototype.postMessage; BroadcastChannel.prototype.postMessage = function (w) { if (w?.m) window.__said.push(w.m); return post.call(this, w) }
      Object.defineProperty(navigator, 'platform', { get: () => (os === 'darwin' ? 'MacIntel' : 'Win32') })
      Document.prototype.hasFocus = () => true
      // one browser stands in for three computers: each has a room id of its own
      const mine = crypto.randomUUID(), get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'hibiq.room-id' ? mine : get.call(this, k) }
    }, [os, skew])
    await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 }); await demo(p).click(); await p.waitForTimeout(700)
    return p
  }
  const profile = (name) => ({ name, hamster: 'blank', backdrop: 'sunny' })
  const host = await open(hostOs, 'host', 7 * 60_000), guest = await open(guestOs, 'guest', -4 * 60_000), phone = await open('linux', 'phone', 90_000), t = `${hostOs} host, ${guestOs} guest`
  const mac = hostOs === 'darwin' ? host : guest; ok(await mac.evaluate(async () => (await import('/src/core/platform.ts')).COMPUTER) === 'Mac', `${t}: the Mac page knows it is one`)
  const call = (p, f, ...a) => p.evaluate(async ([f, a]) => { const r = await import('/src/core/room.ts'); await r[f](...a); return r.useRoom.getState().code }, [f, a])
  const code = await call(host, 'createRoom', 'Host', profile('Host')); await call(guest, 'joinRoom', code, 'Guest', profile('Guest')); await call(phone, 'joinRoom', code, 'Phone', profile('Phone'))
  const st = (p) => p.evaluate(async () => { const r = (await import('/src/core/room.ts')).useRoom.getState(); return { status: r.status, n: r.members.length } })
  await host.waitForTimeout(9000); const all = await Promise.all([host, guest, phone].map(st)); ok(all.every((s) => s.status === 'live' && s.n === 3), `${t}: all three are in (${JSON.stringify(all)})`)
  // where each is in the song at one and the same moment of real time
  const at = (p) => p.evaluate(() => [window.__hibiqProbe().position, window.__real()])
  const apart = async () => { const r = []; for (let i = 0; i < 12; i++) { const [h, g, f] = await Promise.all([host, guest, phone].map(at)); r.push(Math.max(...[g, f].map((x) => Math.abs(x[0] - x[1] - (h[0] - h[1]))))); await host.waitForTimeout(250) } return r.sort((x, y) => x - y)[6] }
  const d1 = await apart(); ok(d1 < 100, `${t}: in time with clocks minutes apart (${d1.toFixed(0)} ms)`)
  await guest.evaluate(() => { window.__hibiqRoomNet.down = true }); await host.evaluate(async () => { const { clock } = await import('/src/core/clock.ts'); clock.sync(clock.position() + 15000, true, performance.now(), true) }); await host.waitForTimeout(6000)
  await guest.evaluate(() => { window.__hibiqRoomNet.down = false }); await host.waitForTimeout(12000); const back = await st(guest), d2 = await apart(); ok(back.status === 'live' && d2 < 100, `${t}: back in time after a dropped line (${back.status}, ${d2.toFixed(0)} ms)`)
  const said = (await Promise.all([host, guest, phone].map((p) => p.evaluate(() => window.__said)))).flat(), kinds = [...new Set(said.map((m) => m.t))]
  ok(kinds.every((k) => old.has(k) || k === 'walk' || k === 'walkers'), `${t}: every message is one 3.13 knows (${kinds.join(', ')})`); ok(!/darwin|win32|macos|windows|MacIntel/i.test(JSON.stringify(said)), `${t}: no message names a system (${said.length} read)`)
  ok(!errs.length, `${t}: no page errors ${errs.slice(0, 2).join(' | ')}`); await ctx.close()
}
await run('win32', 'darwin'); await run('darwin', 'win32'); await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
