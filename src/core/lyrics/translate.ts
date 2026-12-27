import { delMany, entries, getMany, set as idbSet } from 'idb-keyval'

/**
 * Where a missing English line comes from, in order: this PC's saved answers, the browser's on-device
 * translator when it has the language, then MyMemory.
 *
 * MyMemory (https://mymemory.translated.net, by Translated) documents a public GET endpoint that needs
 * no key: 5000 characters a day per address, 500 bytes a call, one sentence at a time, no bulk reuse.
 * Only the lyric line and the language pair are sent. Its optional `de` (email) and `ip` fields are
 * never used, since both are about the person.
 */
const URL_ = 'https://api.mymemory.translated.net/get'
const MAX_BYTES = 500
const KEEP = 8000

export type Via = 'saved' | 'device' | 'mymemory'
export type Stop = 'limit' | 'offline' | 'failed'
export class TranslateError extends Error {
  readonly why: Stop
  constructor(why: Stop) { super(why); this.why = why }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (s: string) => s.replace(/&(#\d+|#x[\da-f]+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m
})

interface Answer {
  responseData?: { translatedText?: string | null } | null
  responseStatus?: number | string
  quotaFinished?: boolean | null
  matches?: { translation?: string; 'created-by'?: string }[] | null
}

/** A MyMemory answer as a line of English, or null when it has none. Throws when the day's limit is used up. */
export function readAnswer(a: Answer, asked: string): string | null {
  const said = a.responseData?.translatedText ?? ''
  if (a.quotaFinished || Number(a.responseStatus) === 429 || /^MYMEMORY WARNING|USED ALL AVAILABLE FREE TRANSLATIONS/i.test(said)) throw new TranslateError('limit')
  if (Number(a.responseStatus) !== 200) return null
  // its memory can hold a near match from an unrelated text; the machine translation is of this very line
  const machine = a.matches?.find((m) => m['created-by'] === 'MT!')?.translation
  const text = decode(machine || said).replace(/\s+/g, ' ').trim()
  if (!text || text === asked.trim() || /^[?\s.]+$/.test(text)) return null
  return text
}

async function myMemory(text: string, lang: string, signal: AbortSignal): Promise<string | null> {
  if (new TextEncoder().encode(text).length > MAX_BYTES) return null
  let r: Response
  try {
    r = await fetch(`${URL_}?${new URLSearchParams({ q: text, langpair: `${lang}|en` })}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
  } catch (e) {
    if (signal.aborted) throw e
    throw new TranslateError('offline')
  }
  if (r.status === 429) throw new TranslateError('limit')
  const body = (await r.json().catch(() => null)) as Answer | null
  if (body) return readAnswer(body, text)
  throw new TranslateError('failed')
}

/** The browser's own translator (runs on this PC), when it is there and already has the language. */
interface Device { translate: (t: string, o?: { signal?: AbortSignal }) => Promise<string>; destroy?: () => void }
interface DeviceApi { availability: (o: object) => Promise<string>; create: (o: object) => Promise<Device> }
/** some Chromium builds have the API but never answer it; waiting for them would stop everything */
const within = <T>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))])
async function onDevice(lang: string): Promise<Device | null> {
  const api = (globalThis as { Translator?: DeviceApi }).Translator
  if (!api) return null
  const pair = { sourceLanguage: lang, targetLanguage: 'en' }
  try {
    return (await within(api.availability(pair), 1500)) === 'available' ? await within(api.create(pair), 10_000) : null
  } catch {
    return null
  }
}

/** saved answers, by language and the line's own text, so a line is never asked for twice in any song */
const key = (lang: string, text: string) => `english:v1:${lang}:${text}`
interface Saved { v: string; at: number }

export async function savedEnglish(lang: string, texts: string[]): Promise<Map<string, string>> {
  const got = await getMany<Saved | undefined>(texts.map((t) => key(lang, t))).catch(() => [])
  return new Map(texts.flatMap((t, i) => (got[i]?.v ? [[t, got[i]!.v] as const] : [])))
}

/** drop the oldest answers past a generous limit; called once a song is done */
async function prune() {
  const all = (await entries<string, Saved>()).filter(([k]) => typeof k === 'string' && k.startsWith('english:'))
  if (all.length <= KEEP) return
  all.sort((a, b) => a[1].at - b[1].at)
  await delMany(all.slice(0, all.length - KEEP).map(([k]) => k))
}

/**
 * Translate lines one at a time, in the order given, telling `onLine` as each arrives. Repeated lines
 * are asked for once. Returns the lines nobody could translate; throws TranslateError when it must stop.
 */
export async function translateLines(o: {
  lang: string
  texts: string[]
  signal: AbortSignal
  onLine: (text: string, english: string, via: Via) => void
}): Promise<string[]> {
  const todo = [...new Set(o.texts)]
  const missing: string[] = []
  const device = todo.length ? await onDevice(o.lang) : null
  try {
    for (const text of todo) {
      if (o.signal.aborted) return missing
      const local = await device?.translate(text, { signal: o.signal }).catch(() => null)
      const english = local?.trim() || (await myMemory(text, o.lang, o.signal))
      if (o.signal.aborted) return missing
      if (!english) { missing.push(text); continue }
      void idbSet(key(o.lang, text), { v: english, at: Date.now() } satisfies Saved).catch(() => {})
      o.onLine(text, english, local ? 'device' : 'mymemory')
    }
  } finally {
    device?.destroy?.()
  }
  void prune().catch(() => {})
  return missing
}
