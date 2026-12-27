import pkg from '../../package.json'
import { version as macVersion } from '../../src-tauri/tauri.macos.conf.json'
import { MAC_APP } from '@/core/platform'
import { unlock } from '@/core/achievements'

/*
 * Pest control: reports, ideas and fan art, sent from inside the app to two functions of the owner's Supabase
 * project (supabase/ in this repo). No account: an ID made once per install names it, and a key that stays on
 * this PC proves it, so an ID seen by others opens nothing. A report that got fixed unlocks the badge.
 */

/** https://<project>.supabase.co, given to the build as VITE_PEST_URL. Empty: "opens soon". No key goes with it. */
const HOME: string = import.meta.env.VITE_PEST_URL ?? ''
export const pestOpen = (home = HOME) => /^https?:\/\//.test(home)

export type Kind = 'bug' | 'look' | 'idea' | 'art'
export type Status = 'received' | 'fixing' | 'fixed'
export interface Mine { id: string; kind: Kind; title: string; status: Status; created_at: string }
export interface Draft { kind: Kind; title: string; body: string; steps: string; credit: string; may_show: boolean; with_log: boolean }
export const EMPTY: Draft = { kind: 'bug', title: '', body: '', steps: '', credit: '', may_show: false, with_log: true }

const ID_KEY = 'hibiq.pest.id', SECRET_KEY = 'hibiq.pest.key', DRAFT_KEY = 'hibiq.pest.draft', MINE_KEY = 'hibiq.pest.mine'
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const MAX_IMAGE = 5 * 1024 * 1024
export const LOG_LINES = 50

/** the Mac app counts its own versions and shows them short: 0.2 for 0.2.0 */
export const APP_VERSION: string = MAC_APP ? macVersion.replace(/\.0$/, '') : pkg.version

/** a short random ID like HQ-7K3M9P2X4B (no ambiguous letters) */
export function makeReportId(): string {
  const bytes = new Uint8Array(10)
  crypto.getRandomValues(bytes)
  return 'HQ-' + [...bytes].map((b) => ALPHABET[b % 32]).join('')
}
const makeKey = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')

/** kept under `k` once made; made again only when what is there is damaged */
function once(k: string, good: RegExp, make: () => string): string {
  try {
    const have = localStorage.getItem(k)
    if (have && good.test(have)) return have
    const v = make()
    localStorage.setItem(k, v)
    return v
  } catch {
    return make()
  }
}
/** this install's report ID: created on first ask, then always the same */
export const reportId = () => once(ID_KEY, /^HQ-[0-9A-HJKMNP-TV-Z]{10}$/, makeReportId)
const reportKey = () => once(SECRET_KEY, /^[0-9a-f]{64}$/, makeKey)

export function osName(): string {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { userAgentData?: { platform?: string } })
  const p = `${nav?.userAgentData?.platform ?? ''} ${nav?.userAgent ?? ''}`
  if (/windows/i.test(p)) return 'Windows'
  if (/mac/i.test(p)) return 'macOS'
  if (/android/i.test(p)) return 'Android'
  if (/linux|x11|cros/i.test(p)) return 'Linux'
  return 'Unknown'
}
/** with its version where the browser engine tells it (Windows 11 calls itself 13 and up there) */
export async function osVersion(): Promise<string> {
  const os = osName()
  try {
    const d = (navigator as Navigator & { userAgentData?: { getHighEntropyValues(k: string[]): Promise<{ platformVersion?: string }> } }).userAgentData
    const v = (await d?.getHighEntropyValues(['platformVersion']))?.platformVersion
    if (v) return os === 'Windows' ? `Windows ${Number(v.split('.')[0]) >= 13 ? 11 : 10}` : `${os} ${v}`
  } catch { /* the name alone will do */ }
  return os
}
/** the last lines of the app's own log, as they are sent (it holds no song titles and no user names) */
export async function logTail(): Promise<string> {
  const t = (await window.hibiq?.logTail?.(LOG_LINES).catch(() => '')) ?? ''
  return t.length > 20000 ? t.slice(-20000) : t
}

const read = <T,>(k: string, or: T): T => {
  try { return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? or } catch { return or }
}
const write = (k: string, v: unknown) => {
  try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch { /* full: it lives as long as the page */ }
}
/** the words of an unsent report stay until it is through, also over a restart */
export const readDraft = (): Draft => ({ ...EMPTY, ...read<Partial<Draft>>(DRAFT_KEY, {}) })
export const saveDraft = (d: Draft | null) => write(DRAFT_KEY, d)

/** a picture drawn anew: what a camera hides in the file (the place, the date) does not come along */
export async function cleanImage(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('That file is not a picture HibiQ can read.') })
  for (const [most, type, q] of [[2560, 'image/png', 1], [2560, 'image/jpeg', 0.9], [1600, 'image/jpeg', 0.82]] as const) {
    const k = Math.min(1, most / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(bmp.width * k))
    c.height = Math.max(1, Math.round(bmp.height * k))
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, type, q))
    if (out && out.size <= MAX_IMAGE) return out
  }
  throw new Error('The picture is larger than 5 MB.')
}

const OFFLINE = 'No connection. Your report is kept here, send it again later.'
async function ask(path: string, body: BodyInit, headers?: HeadersInit) {
  let r: Response
  try {
    r = await fetch(`${HOME}/functions/v1/${path}`, { method: 'POST', body, headers, signal: AbortSignal.timeout(45_000) })
  } catch {
    throw new Error(OFFLINE)
  }
  const j = (await r.json().catch(() => null)) as Record<string, unknown> | null
  if (r.ok && j) return j
  // a page instead of an answer: the firewall in front took quoted code for an attack
  if (r.status === 403 && !j) throw new Error('The report was blocked because it holds code. Turn off the log or leave the code out, then send it again.')
  throw new Error(typeof j?.error === 'string' ? j.error : 'The report could not be saved. Try again later.')
}

export interface Facts { app_version: string; os: string; style: string; log: string }
/** resolves to what was kept; `image` false means the words are in and the picture is not */
export async function sendReport(d: Draft, facts: Facts, image: Blob | null): Promise<{ id: string; image: boolean | null }> {
  const bytes = new TextEncoder().encode(JSON.stringify({
    report_id: reportId(), key: reportKey(), kind: d.kind, title: d.title.trim(), body: d.body.trim(), steps: d.kind === 'bug' ? d.steps.trim() : '',
    credit: d.kind === 'art' ? d.credit.trim() : '', may_show: d.kind === 'art' && d.may_show, ...facts, log: d.with_log ? facts.log : '',
  }))
  const f = new FormData()
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  f.set('data', btoa(s))
  if (image) f.set('image', image, 'picture')
  const j = await ask('pest-report', f)
  saveDraft(null)
  return { id: String(j.id), image: j.image as boolean | null }
}

const listed = (x: unknown) => (Array.isArray(x) ? (x as Mine[]) : [])
const keep = (list: Mine[]) => {
  write(MINE_KEY, { at: Date.now(), list })
  if (list.some((r) => r.status === 'fixed')) unlock('pest-control')
  return list
}
/** the last list seen, for at once and offline */
export const cachedMine = () => {
  const r = read<{ at?: number; list?: unknown }>(MINE_KEY, {})
  return { at: r.at ?? 0, list: listed(r.list) }
}
export async function myReports(): Promise<Mine[]> {
  const j = await ask('pest-mine', JSON.stringify({ report_id: reportId(), key: reportKey() }), { 'content-type': 'application/json' })
  return keep(listed(j.reports))
}
/** when the app starts, and only for someone with a report still open: is it fixed? */
export async function checkGranted() {
  const c = cachedMine()
  if (pestOpen() && c.list.some((r) => r.status !== 'fixed') && Date.now() - c.at > 10 * 60_000) await myReports().catch(() => {})
}
