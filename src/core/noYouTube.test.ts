import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const loadApi = vi.hoisted(() => vi.fn(() => new Promise<void>(() => {})))
const readList = vi.hoisted(() => vi.fn())
vi.mock('@/core/youtube', () => ({ loadYouTubeApi: loadApi }))
vi.mock('@/core/hush', () => ({ hushOthers: () => {} }))
vi.mock('@/core/ytlist', async (real) => ({ ...(await real<object>()), readList }))

const song = { videoId: 'video000001', title: 'Song', artist: 'Act', rawTitle: 'Song', channel: 'Act', thumb: '', durationMs: 120_000 }
const page = { url: 'http://localhost:4100/player/x', token: 'word' }
const on = async (platform?: string, its?: typeof page) => {
  vi.resetModules()
  if (platform) (window as { hibiq?: unknown }).hibiq = { platform, player: its }
  const [player, list, record, mixer, toast, playback, pest] = await Promise.all([import('@/ui/search/player'), import('@/ui/search/ListBox'), import('@/ui/search/playRecord'), import('./mixer'), import('@/state/toast'), import('@/state/playback'), import('./pest')])
  return { player, list, record, mixer, said: () => toast.useToast.getState().toast?.text, playback, pest }
}
beforeEach(() => { vi.useFakeTimers(); loadApi.mockClear(); readList.mockClear(); localStorage.clear() })
afterEach(() => { vi.useRealTimers(); delete (window as { hibiq?: unknown }).hibiq })

describe("HibiQ's own YouTube player", () => {
  it('without its page the Mac app says so and starts nothing, from every way in', async () => {
    const m = await on('darwin')
    const list = { id: 'PL1', title: 'Mine', items: [song] } as unknown as Parameters<typeof m.player.addList>[0]
    const ways: [string, () => unknown][] = [
      ['play', () => m.player.playNow(song)], ['queue', () => m.player.addToQueue(song)], ['next', () => m.player.playNext(song)],
      ['list', () => m.player.addList(list)], ['a list link', () => m.list.addListLink('https://www.youtube.com/playlist?list=PL1234567890')],
      ['a record', () => m.record.playRecords([{ title: 'Song', artist: 'Act', video: 'video000001', t: 0 } as Parameters<typeof m.record.playRecords>[0][0]])],
      ['Old Automix', () => m.mixer.setAutomix(true)],
    ]
    for (const [name, go] of ways) {
      await vi.advanceTimersByTimeAsync(20_000)
      expect(m.said(), name).toBeUndefined()
      await go()
      expect(m.said(), name).toBe('This feature is not available on Mac yet')
    }
    m.player.preload(song)
    const s = m.player.usePlayer.getState()
    expect([s.queue.length, s.index, s.active, s.loading, s.error]).toEqual([0, -1, false, false, null])
    expect(m.mixer.useMix.getState().on).toBe(false)
    expect(m.playback.usePlayback.getState().mode).toBe('none')
    expect([loadApi.mock.calls.length, readList.mock.calls.length]).toEqual([0, 0])
  })
  it.each([['win32'], [undefined], ['darwin', page]])('plays where it can (%s)', async (platform, its?) => {
    const m = await on(platform as string, its as typeof page)
    m.player.playNow(song)
    expect(m.player.usePlayer.getState().queue.length).toBe(1)
    expect(loadApi).toHaveBeenCalledOnce()
    expect(m.said()).toBeUndefined()
  })
  it('refused halfway, it leaves nothing behind, says so, and stays off', async () => {
    const m = await on('darwin', page)
    const no = await import('./noYouTube')
    m.player.playNow(song)
    m.player.addToQueue(song)
    expect([m.playback.usePlayback.getState().mode, m.said()]).toEqual(['mix', undefined])
    no.youTubeFailed('test')
    const s = m.player.usePlayer.getState()
    expect([s.queue.length, s.index, s.active, s.loading, s.error, m.playback.usePlayback.getState().mode]).toEqual([0, -1, false, false, null, 'none'])
    expect(m.said()).toBe('This feature is not available on Mac yet')
    m.player.playNow(song)
    expect(m.player.usePlayer.getState().queue.length).toBe(0)
  })
  it('nothing can switch it off on Windows', async () => {
    const m = await on('win32')
    ;(await import('./noYouTube')).youTubeFailed('test')
    m.player.playNow(song)
    expect(m.player.usePlayer.getState().queue.length).toBe(1)
  })
  it('the Mac app shows its own short version, Windows its own', async () => {
    expect((await on('darwin')).pest.APP_VERSION).toBe('0.2')
    expect((await on('win32')).pest.APP_VERSION).toBe('0.2.7')
  })
})
