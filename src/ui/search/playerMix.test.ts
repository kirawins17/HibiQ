import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchItem } from '@/core/ytsearch'

/** a stand-in for YouTube's player: it plays by the (fake) clock and notes what it is told */
class FakePlayer {
  static all: FakePlayer[] = []
  state = -1
  vol = 100
  muted = false
  rate = 1
  base = 0
  at = 0
  log: { t: number; what: string; v?: number }[] = []
  opts: { events: { onReady: () => void; onStateChange: (e: { data: number }) => void; onError: (e: { data: number }) => void } }
  constructor(_el: HTMLElement, opts: FakePlayer['opts'] & { videoId?: string }) {
    this.opts = opts
    FakePlayer.all.push(this)
    setTimeout(() => {
      opts.events.onReady()
      if (opts.videoId) this.playVideo()
    }, 10)
  }
  note(what: string, v?: number) { this.log.push({ t: performance.now(), what, v }) }
  go(s: number) { this.state = s; setTimeout(() => this.opts.events.onStateChange({ data: s }), 0) }
  getCurrentTime() { return this.base + (this.state === 1 ? ((performance.now() - this.at) / 1000) * this.rate : 0) }
  getDuration() { return 120 }
  getPlayerState() { return this.state }
  playVideo() { this.note('play'); if (this.state !== 1) { this.at = performance.now(); this.go(1) } }
  pauseVideo() { this.note('pause'); this.base = this.getCurrentTime(); this.go(2) }
  loadVideoById(o: { startSeconds: number }) { this.state = 3; this.base = o.startSeconds; this.playVideo() }
  seekTo(s: number) { this.note('seek', s); this.base = s; this.at = performance.now() }
  setVolume(v: number) { this.note('vol', v); this.vol = v }
  mute() { this.muted = true }
  unMute() { this.muted = false }
  setPlaybackRate(r: number) { this.rate = r }
  getIframe() { return document.createElement('iframe') }
}

vi.mock('@/core/youtube', () => ({ loadYouTubeApi: async () => {} }))
vi.mock('@/core/intro', () => ({ setIntroSource: () => {}, prepareYouTube: async () => null, genreOf: async () => 'Hip-Hop/Rap', albumLength: async () => 0 }))
vi.mock('@/core/tempo', () => ({ bpmFor: async () => 100, keyFor: async () => null, energyFor: async () => null }))
vi.mock('@/core/lyrics/lrclib', () => ({ loadLyrics: async () => ({ status: 'none' }), forgetLyrics: () => {}, lyricsFromRecord: () => null, mashupRecord: async () => null }))
vi.mock('@/core/hush', () => ({ hushOthers: () => {} }))
vi.mock('@/core/artwork', () => ({ resolveArtwork: async () => null, forgetArtwork: () => {} }))
const pick = vi.hoisted(() => ({ next: null as unknown }))
vi.mock('@/core/endless', () => ({ endlessPick: async () => pick.next }))

const song = (n: number): SearchItem => ({ videoId: `video00000${n}`, title: `Song ${n}`, artist: `Act ${n}`, rawTitle: `Song ${n}`, channel: `Act ${n}`, thumb: '', durationMs: 120_000 })

type P = typeof import('./player')
let player: P
let settings: typeof import('@/state/settings')
let layout: typeof import('@/core/djplan').layout

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  localStorage.clear()
  FakePlayer.all = []
  window.__hibiqMixEvents = []
  ;(window as unknown as { YT: unknown }).YT = { Player: FakePlayer }
  settings = await import('@/state/settings')
  settings.useSettings.setState({ djMix: true, autoTransitions: false })
  ;({ layout } = await import('@/core/djplan'))
  player = await import('./player')
})
afterEach(() => void vi.useRealTimers())

const events = (type: string) => (window.__hibiqMixEvents ?? []).filter((e) => e.type === type)
/** play song 1 with song 2 next, and run to the first moment of the transition */
async function toTransition(tech: Parameters<typeof layout>[0]) {
  window.__hibiqPlan = () => layout(tech, { outBpm: 100, inBpm: 100 })
  player.addToQueue(song(1))
  player.addToQueue(song(2))
  for (let i = 0; i < 1300 && !events('start').length; i++) await vi.advanceTimersByTimeAsync(100)
  expect(events('start').length).toBe(1)
  const inc = FakePlayer.all[1]
  return { out: FakePlayer.all[0], inc }
}

describe('a planned transition on the player', () => {
  it('stutters, hands over to the next song at full volume and leaves nothing behind', async () => {
    const { out, inc } = await toTransition('stutterOut')
    await vi.advanceTimersByTimeAsync(5000)
    expect(events('gate').length).toBeGreaterThan(6)
    expect(player.usePlayer.getState()).toMatchObject({ index: 1, playing: true, blend: { phase: 'off' } })
    expect(inc.vol).toBe(80)
    expect(inc.state).toBe(1)
    expect(out.state).toBe(2)
    // the new song is heard from its start, not from however far it ran muted
    const cue = inc.log.filter((l) => l.what === 'seek').at(-1)!
    expect(cue.v).toBe(0)
  })
  it('YouTube stops the old song halfway through a blend: the next one carries on, and pause stops everything', async () => {
    await toTransition('beatBlend')
    const out = FakePlayer.all.find((p) => p.state === 1 && p.vol > 0)!
    const inc = FakePlayer.all.find((p) => p !== out)!
    await vi.advanceTimersByTimeAsync(400)
    expect(player.usePlayer.getState().index).toBe(0) // not handed over yet
    const cut = performance.now()
    out.state = -1
    out.opts.events.onError({ data: 5 })
    await vi.advanceTimersByTimeAsync(8000)
    expect(player.usePlayer.getState()).toMatchObject({ index: 1, playing: true, error: null })
    expect(inc.state).toBe(1)
    expect(inc.vol).toBe(player.usePlayer.getState().volume)
    expect(inc.log.filter((l) => l.what === 'pause' && l.t >= cut)).toEqual([]) // it never stopped
    player.toggle()
    await vi.advanceTimersByTimeAsync(100)
    expect(FakePlayer.all.some((p) => p.state === 1)).toBe(false)
  })
  it('DJ mix off halfway through a stutter: gates stop and the song plays on at full volume', async () => {
    const { out, inc } = await toTransition('stutterOut')
    await vi.advanceTimersByTimeAsync(700)
    settings.useSettings.setState({ djMix: false })
    expect(out.vol).toBe(80)
    expect(inc.state).toBe(2)
    const n = out.log.length
    const gates = events('gate').length
    await vi.advanceTimersByTimeAsync(3000)
    expect(events('gate').length).toBe(gates)
    expect(out.log.slice(n).filter((l) => l.what === 'vol')).toEqual([])
    expect(player.usePlayer.getState()).toMatchObject({ index: 0, playing: true, blend: { phase: 'off' } })
  })
  it('DJ mix off from the start: the next song simply follows, with no overlap, gate or sound', async () => {
    settings.useSettings.setState({ djMix: false })
    player.addToQueue(song(1))
    player.addToQueue(song(2))
    await vi.advanceTimersByTimeAsync(118_000)
    expect(window.__hibiqMixEvents).toEqual([])
    expect(FakePlayer.all.filter((p) => p.state === 1 && !p.muted).length).toBe(1)
  })
  it('pausing mid-stutter restores the volume, and a volume change is followed', async () => {
    const { out } = await toTransition('stutterOut')
    await vi.advanceTimersByTimeAsync(100)
    player.setVolume(40)
    await vi.advanceTimersByTimeAsync(20)
    expect(out.vol).toBe(40)
    const n = out.log.length
    player.setVolume(0)
    await vi.advanceTimersByTimeAsync(1200)
    expect(out.log.slice(n).filter((l) => l.what === 'vol' && l.v! > 0)).toEqual([])
    player.setVolume(50)
    player.pause()
    expect(out.vol).toBe(50)
    expect(out.state).toBe(2)
  })
  it('beat rolls jump back on the player without showing it as loading', async () => {
    const { out } = await toTransition('beatRoll')
    await vi.advanceTimersByTimeAsync(4500)
    expect(out.log.filter((l) => l.what === 'seek').length).toBe(3)
    expect(player.usePlayer.getState().loading).toBe(false)
  })
})

describe('when the mix finds nothing', () => {
  it('says so instead of stopping in silence', async () => {
    pick.next = null
    const { useToast } = await import('@/state/toast')
    player.addToQueue(song(1))
    await vi.advanceTimersByTimeAsync(119_000)
    FakePlayer.all[0].go(0)
    await vi.advanceTimersByTimeAsync(200)
    expect(player.usePlayer.getState()).toMatchObject({ playing: false, mixNote: player.NO_FIT })
    expect(useToast.getState().toast?.text).toBe(player.NO_FIT)
  })
  it('Next on the last song says so and lets the song play on', async () => {
    pick.next = null
    player.addToQueue(song(1))
    await vi.advanceTimersByTimeAsync(2000)
    player.next()
    await vi.advanceTimersByTimeAsync(200)
    expect(player.usePlayer.getState()).toMatchObject({ playing: true, mixNote: player.NO_FIT })
    expect(FakePlayer.all[0].state).toBe(1)
  })
  it('shuffle off keeps the order when the song on was added while shuffling', async () => {
    for (let n = 1; n < 5; n++) player.addToQueue(song(n))
    await vi.advanceTimersByTimeAsync(500)
    player.setShuffle(true)
    player.playNow(song(9))
    player.setShuffle(false)
    const { queue, index } = player.usePlayer.getState()
    expect(queue.slice(index + 1).filter((q) => !q.mix).map((q) => q.videoId)).toEqual([2, 3, 4].map((n) => song(n).videoId))
  })
})

describe('mashups are offered, never played by themselves', () => {
  const mash = { ...song(8), title: 'Song 1 x Song 9 (Mashup)' }
  const finder = (ms: number) => {
    const find = vi.fn(async () => (await new Promise((r) => setTimeout(r, ms)), { mashup: mash, partner: song(9) }))
    window.__hibiqTransitions = { findMashup: find }
    return find
  }
  beforeEach(() => settings.useSettings.setState({ autoTransitions: true }))
  afterEach(() => void delete window.__hibiqTransitions)
  const ids = () => player.usePlayer.getState().queue.map((q) => q.videoId)

  it('asks as the song starts; yes plays the mashup at once and the queue carries on after it', async () => {
    finder(1500)
    player.addToQueue(song(1))
    player.addToQueue(song(2))
    await vi.advanceTimersByTimeAsync(3000)
    expect(player.usePlayer.getState().mashAsk?.mashup.videoId).toBe(mash.videoId)
    player.answerMashup(true)
    expect(player.current()).toMatchObject({ videoId: mash.videoId, transition: true })
    expect(ids()).toEqual([song(1).videoId, mash.videoId, song(2).videoId])
    await vi.advanceTimersByTimeAsync(5000)
    expect(player.usePlayer.getState().mashAsk).toBeNull() // not after another mashup
  })
  it('stays quiet when it was found too late, for that whole play', async () => {
    const find = finder(11_000)
    player.addToQueue(song(1))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(find).toHaveBeenCalledTimes(1)
    expect(player.usePlayer.getState().mashAsk).toBeNull()
  })
  it('no answer means no: the next song is the queue’s own', async () => {
    finder(10)
    pick.next = song(3)
    player.addToQueue(song(1))
    await vi.advanceTimersByTimeAsync(100_000)
    expect(player.usePlayer.getState().mashAsk).toBeNull()
    expect(ids()).toEqual([song(1).videoId, song(3).videoId])
  })
  it('does not ask in the middle of a song when mashups are switched on there', async () => {
    const find = finder(10)
    settings.useSettings.setState({ autoTransitions: false })
    player.addToQueue(song(1))
    await vi.advanceTimersByTimeAsync(30_000)
    settings.useSettings.setState({ autoTransitions: true })
    await vi.advanceTimersByTimeAsync(5000)
    expect(find).not.toHaveBeenCalled()
  })
})

describe('a list of your own', () => {
  const list = (n: number) => ({ id: 'PLx', title: 'Mine', items: Array.from({ length: n }, (_, i) => ({ ...song(i % 10), videoId: `list0000${String(i).padStart(3, '0')}`, title: `T${i}` })) })
  const titles = () => player.usePlayer.getState().queue.map((q) => q.title)
  it('starts at the song the link names, and shuffle comes back to its own order', async () => {
    player.addList({ ...list(8), from: 'list0000002' })
    await vi.advanceTimersByTimeAsync(200)
    expect(player.current()?.title).toBe('T2')
    player.setShuffle(true)
    expect([...titles()].sort()).toEqual(['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'])
    expect(titles().slice(0, 3)).toEqual(['T0', 'T1', 'T2'])
    player.playFromList(player.usePlayer.getState().queue.findIndex((q) => q.title === 'T5'))
    expect(player.current()?.title).toBe('T5')
    expect(titles().length).toBe(8) // nothing was skipped over
    player.setShuffle(false)
    expect(titles().slice(titles().indexOf('T5'))).toEqual(['T5', 'T6', 'T7', 'T3', 'T4'])
  })
  it('joins behind the songs lined up, before the mix, and leaves without them', async () => {
    player.addToQueue(song(1))
    player.usePlayer.setState((s) => ({ queue: [...s.queue, { ...song(9), qid: 'mix', mix: true }] }))
    await vi.advanceTimersByTimeAsync(200)
    player.addList(list(3))
    expect(titles()).toEqual(['Song 1', 'T0', 'T1', 'T2', 'Song 9'])
    player.setShuffle(true)
    expect(titles().at(-1)).toBe('Song 9')
    player.removeList()
    expect(titles()).toEqual(['Song 1', 'Song 9'])
    expect(player.listOf(player.usePlayer.getState())).toBeNull()
  })
})
