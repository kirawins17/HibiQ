// What both Pest Control functions do, without Supabase in it, so it can be tested anywhere (pest.test.ts).
export const KINDS = ['bug', 'look', 'idea', 'art'] as const
export const MAX_IMAGE = 5 * 1024 * 1024
const MAX_BODY = MAX_IMAGE + 64 * 1024

export interface Db {
  submit(id: string, keyHash: string, net: string, report: Record<string, unknown>): Promise<string>
  /** true once the picture is stored and written down with its report */
  image(report: string, bytes: Uint8Array, type: string, ext: string): Promise<boolean>
  mine(id: string, keyHash: string): Promise<unknown[]>
}

export const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'apikey, authorization, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS' }
const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } })
class Refused extends Error {}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))

/** who is asking, as a hash that means nothing tomorrow; the address itself is never stored */
export async function netHash(req: Request, secret: string, day = new Date().toISOString().slice(0, 10)) {
  const from = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  // one home on IPv6 has a whole /64 of addresses
  const net = from.includes(':') ? from.split(':').slice(0, 4).join(':') : from
  return 'net:' + (await sha256(`${secret}|${day}|${net}`))
}

/** the type by the file's own first bytes; what the sender calls it does not count */
export function imageType(b: Uint8Array): { type: string; ext: string } | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x)
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { type: 'image/png', ext: 'png' }
  if (at(0, 0xff, 0xd8, 0xff)) return { type: 'image/jpeg', ext: 'jpg' }
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { type: 'image/webp', ext: 'webp' }
  return null
}

/** the words come together, as base64 of JSON. (Supabase's firewall still looks inside and stops real attack code with a 403 page.) */
function words(data: unknown): { get(k: string): unknown } {
  try {
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(data)), (c) => c.charCodeAt(0)))) as Record<string, unknown>
    if (o && typeof o === 'object') return { get: (k) => (Object.hasOwn(o, k) ? o[k] : null) }
  } catch { /* said below */ }
  throw new Refused('The report could not be read.')
}

async function who(f: { get(k: string): unknown }) {
  const id = String(f.get('report_id') ?? ''), key = String(f.get('key') ?? '')
  if (!/^HQ-[0-9A-HJKMNP-TV-Z]{10}$/.test(id) || !/^[0-9a-f]{64}$/.test(key)) throw new Refused('That report ID is not valid.')
  return { id, keyHash: await sha256(key) }
}
const problem = (e: unknown) => {
  const m = String((e as Error)?.message ?? e)
  if (e instanceof Refused) return say(400, { error: m })
  if (/pest_too_many/.test(m)) return say(429, { error: 'That is a lot of reports. Try again in an hour.' })
  if (/pest_wrong_key/.test(m)) return say(403, { error: 'This report ID belongs to another install.' })
  console.error('pest', m)
  return say(500, { error: 'The report could not be saved. Try again later.' })
}

export async function report(req: Request, db: Db, secret: string): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return say(405, { error: 'POST only' })
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) {
    await req.body?.cancel().catch(() => {}) // or the sender would go on sending
    return say(413, { error: 'The picture is larger than 5 MB.' })
  }
  try {
    const form = await req.formData().catch(() => { throw new Refused('The report could not be read.') })
    const f = words(form.get('data'))
    const { id, keyHash } = await who(f)
    const text = (k: string, max: number, min = 0) => {
      const v = f.get(k)
      // eslint-disable-next-line no-control-regex
      const s = (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()
      if (s.length < min) throw new Refused(k === 'title' ? 'Give it a short title.' : k === 'body' ? 'Say what happened.' : `${k} is missing.`)
      if (s.length > max) throw new Refused(`${k} is too long.`)
      return s || null
    }
    const kind = String(f.get('kind'))
    if (!(KINDS as readonly string[]).includes(kind)) throw new Refused('Pick what it is about.')
    const row = {
      kind, title: text('title', 100, 3), body: text('body', 4000, 1), steps: kind === 'bug' ? text('steps', 2000) : null,
      app_version: text('app_version', 20, 1), os: text('os', 60, 1), style: text('style', 40), log: text('log', 20000),
      credit: text('credit', 60), may_show: kind === 'art' && f.get('may_show') === true,
    }
    const file = form.get('image')
    let picture: { bytes: Uint8Array; type: string; ext: string } | null = null
    if (file && typeof file !== 'string' && file.size) {
      if (file.size > MAX_IMAGE) return say(413, { error: 'The picture is larger than 5 MB.' })
      const bytes = new Uint8Array(await file.arrayBuffer()), t = imageType(bytes)
      if (!t) throw new Refused('The picture must be a PNG, JPEG or WebP.')
      picture = { bytes, ...t }
    }
    const saved = await db.submit(id, keyHash, await netHash(req, secret), row)
    // the words are safe by now: a picture that fails is said, not a reason to lose the report
    const image = picture ? await db.image(saved, picture.bytes, picture.type, picture.ext).catch(() => false) : null
    return say(201, { id: saved, image })
  } catch (e) {
    return problem(e)
  }
}

export async function mine(req: Request, db: Db): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return say(405, { error: 'POST only' })
  try {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
    const { id, keyHash } = await who({ get: (k) => b?.[k] })
    return say(200, { reports: await db.mine(id, keyHash) })
  } catch (e) {
    return problem(e)
  }
}
