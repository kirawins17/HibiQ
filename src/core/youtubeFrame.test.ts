import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ORIGIN = 'http://localhost:4100'
const on = async () => {
  vi.resetModules()
  ;(window as { hibiq?: unknown }).hibiq = { platform: 'darwin', player: { url: `${ORIGIN}/player/x`, token: 'word' } }
  const [{ framedYT, youTubeSteps }, no] = await Promise.all([import('./youtubeFrame'), import('./noYouTube')])
  const el = document.body.appendChild(document.createElement('div'))
  const heard: [string, number][] = []
  const note = (n: string) => (e: { data: number }) => void heard.push([n, e.data])
  const p = new framedYT.Player(el, { videoId: 'video000001', events: { onReady: note('ready'), onStateChange: note('state'), onError: note('error') } })
  const frame = p.getIframe!()
  const sent = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => {})
  const say = (m: object, from: Partial<MessageEventInit> = {}) => window.dispatchEvent(new MessageEvent('message', { data: { token: 'word', ...m }, origin: ORIGIN, source: frame.contentWindow, ...from }))
  return { p, frame, sent, say, heard, no, steps: youTubeSteps }
}
const now = (o: object) => ({ now: { at: Date.now(), time: 0, duration: 200, state: 1, rate: 1, data: { video_id: '', author: '', title: '' }, levels: [], quality: '', ...o } })
beforeEach(() => void vi.useFakeTimers())
afterEach(() => { vi.useRealTimers(); delete (window as { hibiq?: unknown }).hibiq; document.body.replaceChildren() })

describe("YouTube's player in the Mac app's frame", () => {
  it('takes the place of the element, asks for the video once its page is there, and passes calls on to that page only', async () => {
    const m = await on()
    expect([m.frame.isConnected, m.frame.src, m.sent.mock.calls.length]).toEqual([true, `${ORIGIN}/player/x`, 0])
    m.say({ event: 'onPage' })
    expect(m.sent.mock.calls[0]).toEqual([{ token: 'word', make: { videoId: 'video000001' } }, ORIGIN])
    m.p.seekTo(12, true)
    expect(m.sent.mock.calls[1]).toEqual([{ token: 'word', call: 'seekTo', args: [12, true] }, ORIGIN])
  })
  it('hears its own page and nobody else', async () => {
    const m = await on()
    m.say({ event: 'onReady', data: null }, { origin: 'http://localhost:4101' })
    m.say({ event: 'onReady', data: null }, { source: window })
    m.say({ event: 'onReady', data: null, token: 'other' })
    expect(m.heard).toEqual([])
    m.say({ event: 'onStateChange', data: 1 })
    expect(m.heard).toEqual([['state', 1]])
  })
  it('its time runs on between two readings, at its own speed, but not far without one', async () => {
    const m = await on()
    m.say(now({ time: 10, rate: 1.05 }))
    vi.advanceTimersByTime(200)
    expect(m.p.getCurrentTime()).toBeCloseTo(10.21, 5)
    vi.advanceTimersByTime(60_000)
    expect(m.p.getCurrentTime()).toBeCloseTo(10 + 1.5 * 1.05, 5)
    m.say(now({ time: 30, state: 2 }))
    vi.advanceTimersByTime(1000)
    expect([m.p.getCurrentTime(), m.p.getPlayerState(), m.p.getDuration()]).toEqual([30, 2, 200])
  })
  it('error 153 or a page that never answers switch it off; a video that may not play here does not', async () => {
    let m = await on()
    m.say({ event: 'onPage' })
    m.say({ event: 'onError', data: 150 })
    vi.advanceTimersByTime(60_000)
    expect([m.no.youTubeOff(), m.steps.error]).toEqual([false, 150])
    m.say({ event: 'onError', data: 153 })
    expect([m.no.youTubeOff(), m.heard]).toEqual([true, [['error', 150], ['error', 153]]])
    m = await on()
    vi.advanceTimersByTime(9000)
    expect(m.no.youTubeOff()).toBe(false)
    vi.advanceTimersByTime(2000)
    expect(m.no.youTubeOff()).toBe(true)
  })
  it('once destroyed it is gone, and its silence means nothing', async () => {
    const m = await on()
    m.p.destroy()
    vi.advanceTimersByTime(20_000)
    m.say({ event: 'onReady', data: null })
    expect([m.frame.isConnected, m.no.youTubeOff(), m.heard]).toEqual([false, false, []])
  })
})
