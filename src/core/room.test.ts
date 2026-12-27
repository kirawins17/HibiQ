// @vitest-environment node
// What a stranger with the room code can try, over the test transport (a BroadcastChannel).
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

type Wire = { k: string; from: string; to: string; ch: string; m?: Record<string, unknown> }
type Room = typeof import('./room')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let room: Room
let bc: BroadcastChannel
let host = ''
const got: Wire[] = []
const S = () => room.useRoom.getState()
const names = () => S().members.map((m) => `${m.name}:${m.role}`)
const send = (from: string, ch: string, m?: unknown, k = 'data') => bc.postMessage({ k, from, to: host, ch, m })
async function join(id: string, ch: string, token: string) {
  send(id, ch, undefined, 'open')
  await sleep(60)
  send(id, ch, { t: 'hello', profile: { name: id }, token, taste: [] })
  await sleep(60)
}

beforeEach(async () => {
  const store = new Map<string, string>()
  const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) }
  const any = (): unknown => new Proxy(function () {}, { get: (_t, p) => (p === Symbol.toPrimitive ? () => '' : any()), apply: any, set: () => true })
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('localStorage', ls)
  vi.stubGlobal('sessionStorage', ls)
  vi.stubGlobal('location', { origin: 'http://x', hash: '', pathname: '/', href: 'http://x/', search: '' })
  vi.stubGlobal('addEventListener', () => {})
  vi.stubGlobal('removeEventListener', () => {})
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }))
  vi.stubGlobal('document', { createElement: any, head: any(), body: any(), documentElement: any(), addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelector: () => null, visibilityState: 'visible', hidden: false })
  vi.stubGlobal('__hibiqRoomNet', { latency: [1, 2], loss: 0 })
  vi.resetModules()
  room = await import('./room')
  await room.createRoom('Host')
  host = S().me!
  got.length = 0
  bc = new BroadcastChannel('hibiq-room-test')
  bc.onmessage = (e: MessageEvent) => void (e.data.to !== host && got.push(e.data as Wire))
})
afterEach(() => {
  room.leaveRoom()
  bc.close()
  // the stand-ins stay: a delayed message may still look at window, and beforeEach sets them afresh
})

it('someone who was removed stays out, under the same id or the same token', async () => {
  await join('evil', 'c1', 'tok')
  expect(names()).toEqual(['Host:owner', 'evil:member'])
  room.kick('evil')
  await sleep(300)
  await join('evil', 'c2', 'other')
  await join('evil2', 'c3', 'tok')
  expect(names()).toEqual(['Host:owner'])
})

it('someone who is being removed cannot slip onto a second link', async () => {
  await join('evil', 'c1', 'tok')
  room.kick('evil')
  await join('evil', 'c2', 'tok')
  await sleep(300)
  expect(names()).toEqual(['Host:owner'])
})

it('joining twice, or leaving at once, leaves one member or none', async () => {
  const code = S().code!
  vi.resetModules()
  const guest = await import('./room')
  void guest.joinRoom(code, 'Twice')
  await guest.joinRoom(code, 'Twice')
  // the first join of a run can take longer than a fixed wait
  await vi.waitFor(() => expect(names()).toEqual(['Host:owner', 'Twice:member']), 3000)
  await sleep(150)
  expect(names()).toEqual(['Host:owner', 'Twice:member'])
  guest.leaveRoom()
  await sleep(100)
  const going = guest.joinRoom(code, 'Gone')
  guest.leaveRoom()
  await going
  await sleep(150)
  expect(names()).toEqual(['Host:owner'])
  expect(guest.useRoom.getState().status).toBe('idle')
})

it('a locked room lets people back in after a drop, and nobody new', async () => {
  await join('friend', 'c1', 'tf')
  room.setLocked(true)
  send('friend', 'c1', undefined, 'close')
  await sleep(60)
  await join('friend', 'c2', 'tf')
  await join('stranger', 'c3', 'ts')
  expect(names()).toEqual(['Host:owner', 'friend:member'])
})

it('started again with a new id: the same person once, with their role', async () => {
  await join('before', 'c1', 'tb')
  room.useRoom.setState({ feed: { comments: [], likes: { k: ['before', 'x'] } } })
  room.setRole('before', 'admin')
  await join('after', 'c2', 'tb')
  expect(names()).toEqual(['Host:owner', 'after:admin'])
  expect(S().feed.likes).toEqual({ k: ['after', 'x'] })
  await vi.waitFor(() => expect(got.some((w) => w.to === 'before' && w.m?.t === 'closed' && w.m.moved)).toBe(true))
})

it('comes back after a clean goodbye: what they wrote is still theirs', async () => {
  await join('before', 'c1', 'tb')
  for (const text of ['one', 'two', 'three']) send('before', 'c1', { t: 'comment', song: 's', thread: 0, to: '', text, line: 4 })
  await vi.waitFor(() => expect(S().feed.comments.map((c) => c.text)).toEqual(['one', 'two', 'three'])) // quick ones all count
  send('before', 'c1', undefined, 'close')
  await sleep(60)
  await join('after', 'c2', 'tb')
  expect(S().feed.comments.map((c) => [c.authorId, c.line])).toEqual([['after', 4], ['after', 4], ['after', 4]])
})

it('a full room says so', async () => {
  room.useRoom.setState({ members: Array.from({ length: 16 }, (_, i) => ({ ...S().members[0], id: `m${i}` })) })
  await join('late', 'c1', 'tl')
  await vi.waitFor(() => expect(got.some((w) => w.to === 'late' && w.m?.t === 'closed' && w.m.full)).toBe(true))
  expect(S().members).toHaveLength(16)
})

it('two people pressing pause at once: it stays paused, and a later press plays', async () => {
  await join('guest', 'c1', 'tb')
  room.setRole('guest', 'admin')
  room.roomControl({ cmd: 'play' })
  expect(S().state?.playing).toBe(true)
  const playing = () => S().state?.playing
  send('guest', 'c1', { t: 'control', ctl: { cmd: 'pause' } })
  await vi.waitFor(() => expect(playing()).toBe(false))
  room.roomControl({ cmd: 'toggle' }) // the host pressed too, still hearing the music
  await sleep(60)
  expect(playing()).toBe(false)
  await sleep(420)
  room.roomControl({ cmd: 'toggle' })
  await vi.waitFor(() => expect(playing()).toBe(true))
})

it('finds the code in what was pasted', () => {
  expect(['abcdef', ' ABC-DEF ', 'abc def', 'https://x.test/#room=ABCDEF', 'Join my room: ABCDEF', 'ABCDEFGH'].map(room.codeFrom)).toEqual(Array(6).fill('ABCDEF'))
})

it('knows one song under the names different services give it', () => {
  const same = (a: string, b: string) => room.sameSong({ title: a, artist: 'One' }, { title: b, artist: 'One' })
  expect([same('Señorita', 'Senorita'), same('Lamps - Remastered 2009', 'Lamps'), same('Lamps - 2011 Remaster', 'Lamps'), same('Lamps ft. Two', 'Lamps'), same('Lamps (feat. Two)', 'Lamps')]).toEqual([true, true, true, true, true])
  expect([same('Lamps', 'Lights'), same('Six ft Under', 'Six'), same('Lamps - Night Mix', 'Lamps')]).toEqual([false, false, false])
})

it('an admin keeps the role after a drop, and loses it when demoted', async () => {
  await join('boss', 'c1', 'tb')
  room.setRole('boss', 'admin')
  send('boss', 'c1', undefined, 'close')
  await sleep(60)
  await join('boss', 'c2', 'tb')
  expect(names()[1]).toBe('boss:admin')
  room.setRole('boss', 'member')
  send('boss', 'c2', undefined, 'close')
  await sleep(60)
  await join('boss', 'c3', 'tb')
  expect(names()[1]).toBe('boss:member')
})

it('rights belong to the link that said hello, and a bad seek is dropped', async () => {
  await join('boss', 'c1', 'tb')
  room.setRole('boss', 'admin')
  send('boss', 'c9', undefined, 'open')
  await sleep(40)
  send('boss', 'c9', { t: 'control', ctl: { cmd: 'seek', ms: 77_777 } })
  send('boss', 'c1', { t: 'control', ctl: { cmd: 'seek', ms: 'abc' } })
  await sleep(100)
  expect(S().state?.pos ?? 0).toBeLessThan(5000)
  send('boss', 'c1', { t: 'control', ctl: { cmd: 'seek', ms: 60_000 } })
  await sleep(100)
  expect(S().state?.pos).toBeGreaterThanOrEqual(60_000)
})

it('someone back before their old link was seen to drop moves to the new one', async () => {
  await join('friend', 'c1', 'tf')
  await join('friend', 'c2', 'tf')
  await sleep(60)
  expect(names()).toEqual(['Host:owner', 'friend:member'])
  expect(got.filter((x) => x.m?.t === 'welcome').map((x) => x.ch)).toEqual(['c1', 'c2'])
  await join('friend', 'c3', 'not theirs')
  expect(got.filter((x) => x.m?.t === 'welcome').length).toBe(2)
})

it('a held key drops the extra messages and keeps the person', async () => {
  await join('boss', 'c1', 'tb')
  room.setRole('boss', 'admin')
  for (let i = 0; i < 60; i++) send('boss', 'c1', { t: 'control', ctl: { cmd: 'seek', ms: 1000 * i } })
  await sleep(150)
  expect(names()).toEqual(['Host:owner', 'boss:admin'])
})

it('a flood closes the link instead of reaching everyone', async () => {
  await join('evil', 'c1', 'tok')
  for (let i = 0; i < 500; i++) send('evil', 'c1', { t: 'like', key: `k${i}`, on: true })
  await sleep(700)
  expect(Object.keys(S().feed.likes).length).toBeLessThanOrEqual(20)
  expect(got.filter((x) => x.m?.t === 'feed').length).toBeLessThanOrEqual(2)
  expect(names()).toEqual(['Host:owner'])
})

it('what a member repeats counts once, and is confirmed every time', async () => {
  await join('amy', 'c1', 'tok')
  const say = { t: 'comment', song: 'x|y', thread: 0, to: '', text: 'hello', id: 'comment-one' }
  send('amy', 'c1', say)
  send('amy', 'c1', say)
  await sleep(120)
  expect(S().feed.comments.map((c) => c.text)).toEqual(['hello'])
  expect(got.filter((w) => w.m?.t === 'got')).toHaveLength(2)
  expect(got.find((w) => w.m?.t === 'welcome')?.m?.confirms).toBe(true)
})

it('only an admin can decline a request', async () => {
  await join('amy', 'c1', 'tok')
  send('amy', 'c1', { t: 'request', title: 'Lamp', artist: 'Nobody' })
  await sleep(60)
  const id = S().requests[0].id
  send('amy', 'c1', { t: 'decline', id })
  await sleep(60)
  expect(S().requests).toHaveLength(1)
  room.setRole('amy', 'admin')
  send('amy', 'c1', { t: 'decline', id })
  await sleep(60)
  expect(S().requests).toHaveLength(0)
})
