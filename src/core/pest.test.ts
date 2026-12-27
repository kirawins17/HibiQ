import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cachedMine, EMPTY, makeReportId, readDraft, reportId, saveDraft, sendReport, myReports, pestOpen } from './pest'

const facts = { app_version: '0.2.7', os: 'Windows 11', style: 'Neon', log: 'a line' }
const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => (typeof body === 'string' ? new Response(body, { status }) : new Response(JSON.stringify(body), { status }))))
const sent = () => { const f = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body as FormData; return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(f.get('data'))), (c) => c.charCodeAt(0)))) }

describe('pest control', () => {
  beforeEach(() => { localStorage.clear(); vi.unstubAllGlobals() })
  it('makes a well-formed ID once and keeps it, and replaces a damaged one', () => {
    const a = reportId()
    expect(a).toMatch(/^HQ-[0-9A-HJKMNP-TV-Z]{10}$/)
    expect(reportId()).toBe(a)
    expect(makeReportId()).not.toBe(makeReportId())
    localStorage.setItem('hibiq.pest.id', 'junk')
    expect(reportId()).toMatch(/^HQ-/)
  })
  it('is closed without an address', () => {
    expect(pestOpen('')).toBe(false)
    expect(pestOpen('https://x.supabase.co')).toBe(true)
  })
  it('sends what the page shows, letters of every kind, and drops the draft', async () => {
    answer(201, { id: 'r', image: null })
    saveDraft({ ...EMPTY, title: 'x' })
    await sendReport({ ...EMPTY, title: ' Größe 歌 ', body: 'b', steps: 's' }, facts, null)
    expect(sent()).toMatchObject({ kind: 'bug', title: 'Größe 歌', steps: 's', style: 'Neon', log: 'a line', report_id: reportId() })
    expect(readDraft().title).toBe('')
  })
  it('leaves out the log when it is off, and steps, credit and permission where they do not belong', async () => {
    answer(201, { id: 'r', image: null })
    await sendReport({ ...EMPTY, kind: 'idea', title: 'abc', body: 'b', steps: 's', credit: 'me', may_show: true, with_log: false }, facts, null)
    expect(sent()).toMatchObject({ log: '', steps: '', credit: '', may_show: false })
  })
  it('keeps the draft and says why when it does not get through', async () => {
    saveDraft({ ...EMPTY, title: 'keep me' })
    const go = () => sendReport({ ...EMPTY, title: 'keep me', body: 'b' }, facts, null)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    await expect(go()).rejects.toThrow('No connection')
    answer(429, { error: 'That is a lot of reports.' })
    await expect(go()).rejects.toThrow('a lot of reports')
    answer(403, '<!DOCTYPE html>')
    await expect(go()).rejects.toThrow('blocked because it holds code')
    expect(readDraft().title).toBe('keep me')
  })
  it('remembers the list and gives the badge once one is fixed', async () => {
    answer(200, { reports: [{ id: '1', kind: 'bug', title: 't', status: 'fixed', created_at: '2026-12-23' }] })
    await myReports()
    expect(cachedMine().list).toHaveLength(1)
    expect(JSON.stringify(Object.values(localStorage))).toContain('pest-control')
  })
})
