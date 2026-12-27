// Live room sync: three tabs in one room over a simulated network (BroadcastChannel with 50 to 300 ms
// one-way latency, jitter and 3% loss as retransmit delay). Demo playback; the host is 6 s into the
// song when the room opens. Events: a mid-song join, a 4 s network blip, a reload-and-rejoin, a host
// seek. Logs the spread between listeners every 250 ms and counts sync pauses.
// PORT=5320 node tests/room-sync.mjs [minutes=4]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const MIN = Number(process.argv[2] ?? 4)
const b = await chromium.launch({ args: ['--mute-audio'] })
const ctx = await b.newContext({ viewport: { width: 900, height: 700 } })
await ctx.addInitScript(() => { window.__hibiqRoomNet = { latency: [50, 300], loss: 0.03 } })
let fail = 0
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++ }
const errs = []
async function tab(name) {
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push(`${name}: ${e.message}`))
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForTimeout(500)
  return p
}
const room = (p, js, arg) => p.evaluate(async ([js, arg]) => { const r = await import('/src/core/room.ts'); return new Function('r', 'arg', `return (${js})(r, arg)`)(r, arg) }, [js, arg])
const host = await tab('host')
await host.waitForTimeout(6000)
const code = await room(host, `async (r) => { await r.createRoom('Host', { hamster: 'hearts', backdrop: 'night' }); for (let i = 0; i < 100 && !r.useRoom.getState().code; i++) await new Promise((x) => setTimeout(x, 100)); return r.useRoom.getState().code }`)
ok(/^[A-Z0-9]{6}$/.test(code ?? ''), `room created (${code})`)
// joins: the tab loads first; the event clock starts when it asks to join
const join = async (name, what) => {
  const p = await tab(name)
  if (what) mark(what)
  await room(p, `async (r, a) => { await r.joinRoom(a.code, a.name) }`, { code, name })
  return p
}
const tabs = { host }
let t0 = Date.now()
const samples = []
let pauses = 0
const prevPlaying = {}
const events = []
const mark = (what) => { events.push({ t: Date.now() - t0, what }); console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)} s  ${what}`) }
// positions are read with the page's wall clock so pages can be compared
const read = (p) => p.evaluate(() => ({ pos: window.__hibiqProbe().position, playing: window.__hibiqProbe().playing, now: Date.now(), st: window.__room?.getState().status }))
async function sample() {
  const entries = Object.entries(tabs)
  const rs = await Promise.all(entries.map(([, p]) => read(p).catch(() => null)))
  const now = Date.now()
  const pos = {}
  entries.forEach(([k], i) => {
    const r = rs[i]
    if (!r) return
    pos[k] = r.pos + (now - r.now) // bring each reading to the same instant
    if (k !== 'host' && prevPlaying[k] && !r.playing && rs[0]?.playing) pauses++
    prevPlaying[k] = r.playing
  })
  const vals = Object.values(pos)
  samples.push({ t: now - t0, spread: Math.round(Math.max(...vals) - Math.min(...vals)), pos })
}
tabs.a = await join('A', 'join (A)')
const plan = [
  [20_000, null, async () => { tabs.c = await join('C', 'mid-song join (C)') }],
  [60_000, '4 s network blip on A', async () => { await tabs.a.evaluate(() => { window.__hibiqRoomNet.down = true; setTimeout(() => { window.__hibiqRoomNet.down = false }, 4000) }) }],
  [110_000, null, async () => { const p = tabs.c; delete tabs.c; await p.close(); tabs.c = await join('C', 'C reloads and rejoins') }],
  [160_000, 'host seeks to 0:30', async () => { await room(host, `async (r) => r.roomControl({ cmd: 'seek', ms: 30000 })`) }],
]
const end = MIN * 60_000
while (Date.now() - t0 < end) {
  const next = plan[0]
  if (next && Date.now() - t0 >= next[0]) { plan.shift(); if (next[1]) mark(next[1]); await next[2]() }
  await sample()
  await new Promise((r) => setTimeout(r, 250))
}
// steady state = everything except the 3 s after each event
const steady = samples.filter((s) => Object.keys(s.pos).length > 1 && !events.some((e) => s.t >= e.t && s.t < e.t + 3000) && s.t > 3000)
const sp = steady.map((s) => s.spread).sort((x, y) => x - y)
const q = (f) => sp[Math.min(sp.length - 1, Math.floor(f * sp.length))]
const within = (100 * sp.filter((x) => x <= 100).length) / sp.length
const recov = events.map((e) => {
  const from = e.what.startsWith('4 s') ? e.t + 4000 : e.t
  const after = samples.filter((s) => s.t >= from)
  const back = after.find((s, i) => after.slice(i, i + 4).length === 4 && after.slice(i, i + 4).every((x) => x.spread <= 100))
  return { what: e.what, ms: back ? Math.max(0, back.t - from) : null }
})
const stats = await Promise.all(Object.entries(tabs).map(async ([k, p]) => [k, await p.evaluate(() => window.__room?.sync())]))
const out = { minutes: MIN, samples: samples.length, steady: sp.length, p50: q(0.5), p95: q(0.95), max: sp[sp.length - 1], within100: Math.round(within * 10) / 10, pauses, recov, stats: Object.fromEntries(stats.map(([k, s]) => [k, { offset: Math.round(s?.offset ?? 0), rtt: Math.round(s?.rtt ?? 0), stats: s?.stats, rate: s?.rate }])) }
mkdirSync('reference/sync', { recursive: true })
writeFileSync('reference/sync/live.json', JSON.stringify({ ...out, trace: samples.map((s) => [s.t, s.spread]) }))
console.log(JSON.stringify(out, null, 1))
ok(out.p95 <= 100, `steady spread p95 ${out.p95} ms (<= 100)`)
ok(pauses === 0, `no sync pauses (${pauses})`)
ok(recov.every((r) => r.ms !== null && r.ms <= 3000), `every event recovers within 3 s ${recov.map((r) => r.ms).join(', ')}`)
ok(errs.length === 0, `no page errors ${errs.slice(0, 3).join(' | ')}`)
await b.close()
process.exit(fail ? 1 : 0)
