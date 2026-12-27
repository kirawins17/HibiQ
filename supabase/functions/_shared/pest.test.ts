// @vitest-environment node
import { expect, test } from 'vitest'
import { imageType, mine, netHash, report, sha256, type Db } from './pest'

const ID = 'HQ-7K3M9P2X4B', KEY = 'ab'.repeat(32), PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])
const fake = (o: Partial<Db> = {}) => { const got: unknown[][] = []; const db: Db = { submit: async (...a) => { got.push(a); return 'r1' }, image: async (...a) => { got.push(a); return true }, mine: async (...a) => { got.push(a); return [{ id: 'r1' }] }, ...o }; return { db, got } }
const send = (over: Record<string, unknown> = {}, headers: Record<string, string> = {}) => { const f = new FormData(), { image, ...rest } = over; f.set('data', Buffer.from(JSON.stringify({ report_id: ID, key: KEY, kind: 'bug', title: 'It breaks', body: 'Here', app_version: '0.2.7', os: 'Windows', ...rest })).toString('base64')); if (image) f.set('image', image as Blob); return new Request('http://x', { method: 'POST', body: f, headers }) }

test('a good report goes in, with the key hashed and never passed on', async () => {
  const { db, got } = fake(), r = await report(send({ steps: '1, 2', image: new Blob([PNG]) }), db, 's')
  expect(r.status).toBe(201)
  expect(await r.json()).toEqual({ id: 'r1', image: true })
  expect(got[0][1]).toBe(await sha256(KEY))
  expect(JSON.stringify(got[0])).not.toContain(KEY)
  expect(got[1][2]).toBe('image/png')
})
test('bad reports are refused before the database', async () => {
  for (const o of [{ report_id: 'HQ-1' }, { report_id: "HQ-7K3M9P2X4B' or 1" }, { key: 'x' }, { kind: 'spam' }, { title: 'a' }, { title: 'a'.repeat(101) }, { body: '  ' }, { log: 'x'.repeat(20001) }, { image: new Blob(['<svg onload=1>'], { type: 'image/png' }) }]) {
    const { db, got } = fake()
    expect((await report(send(o), db, 's')).status, JSON.stringify(o).slice(0, 60)).toBe(400)
    expect(got.length).toBe(0)
  }
})
test('a picture over 5 MB is refused', async () => {
  const { db, got } = fake(), big = new Uint8Array(5 * 1024 * 1024 + 1)
  big.set(PNG)
  expect((await report(send({ image: new Blob([big]) }), db, 's')).status).toBe(413)
  expect(got.length).toBe(0)
})
test('steps are for bugs and "may show" is for fan art only', async () => {
  const { db, got } = fake()
  await report(send({ kind: 'idea', steps: 'x', may_show: true }), db, 's')
  await report(send({ kind: 'art', may_show: true }), db, 's')
  expect(got[0][3]).toMatchObject({ steps: null, may_show: false })
  expect(got[1][3]).toMatchObject({ may_show: true })
})
test('limits and foreign IDs answer plainly, other faults say nothing of the inside', async () => {
  const fail = (m: string) => fake({ submit: async () => { throw new Error(m) } }).db
  expect((await report(send(), fail('pest_too_many'), 's')).status).toBe(429)
  expect((await report(send(), fail('pest_wrong_key'), 's')).status).toBe(403)
  const r = await report(send(), fail('relation secret_table'), 's')
  expect(r.status).toBe(500)
  expect(await r.text()).not.toContain('secret_table')
})
test('a picture that fails does not lose the report', async () => {
  const r = await report(send({ image: new Blob([PNG]) }), fake({ image: async () => { throw new Error('x') } }).db, 's')
  expect(r.status).toBe(201)
  expect((await r.json()).image).toBe(false)
})
test('the connection is hashed, changes daily, and one IPv6 home counts once', async () => {
  const q = (ip: string) => new Request('http://x', { headers: { 'x-forwarded-for': ip } })
  const a = await netHash(q('1.2.3.4'), 's', 'd1')
  expect(a).not.toContain('1.2.3.4')
  expect(a).not.toBe(await netHash(q('1.2.3.4'), 's', 'd2'))
  expect(await netHash(q('2001:db8:1:2:3::1'), 's', 'd')).toBe(await netHash(q('2001:db8:1:2:9::7'), 's', 'd'))
})
test('my reports need the ID and the key', async () => {
  const { db, got } = fake(), ask = (b: unknown) => mine(new Request('http://x', { method: 'POST', body: JSON.stringify(b) }), db)
  expect((await ask({ report_id: ID })).status).toBe(400)
  expect(got.length).toBe(0)
  expect(await (await ask({ report_id: ID, key: KEY })).json()).toEqual({ reports: [{ id: 'r1' }] })
})
test('types are read from the bytes', () => {
  expect(imageType(new Uint8Array([0xff, 0xd8, 0xff, 0]))?.ext).toBe('jpg')
  expect(imageType(new TextEncoder().encode('GIF89a......'))).toBeNull()
})
test('words that are not ours to read are refused, and code in a report is fine', async () => {
  const f = new FormData()
  f.set('data', 'not base64!')
  expect((await report(new Request('http://x', { method: 'POST', body: f }), fake().db, 's')).status).toBe(400)
  const { db, got } = fake()
  await report(send({ body: '<script>x</script> \u00e9\u2728' }), db, 's')
  expect(got[0][3]).toMatchObject({ body: '<script>x</script> \u00e9\u2728' })
})
