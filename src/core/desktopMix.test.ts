import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sent: { cmd: string; value?: number; ms?: number }[] = []
vi.mock('./bridge', () => ({ inShell: () => false, connectBridge: () => () => {}, sendCommand: async (c: { cmd: string }) => (sent.push(c), true) }))
vi.mock('./tempo', () => ({ bpmFor: async () => 0, keyFor: async () => null, energyFor: async () => null }))

let pb: typeof import('@/state/playback').usePlayback
let st: typeof import('@/state/settings').useSettings
let clock: typeof import('./clock').clock
const play = (id: string, positionMs: number, more: { playing?: boolean; volume?: number; appName?: string } = {}) => {
  clock.sync(positionMs, more.playing ?? true, performance.now(), true)
  pb.getState().set({
    mode: 'desktop', ad: false, playing: more.playing ?? true, lyrics: { status: 'none' } as never,
    track: { id, title: id, artist: 'x', album: '', durationMs: 200_000 },
    media: { ok: true, app: true, appName: 'Spotify', title: id, playing: true, positionMs, durationMs: 200_000, updatedAt: Date.now(), volume: 0.8, muted: false, repeat: 'none', controls: { next: true, seek: true }, ...more } as never,
  })
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  localStorage.clear()
  sent.length = 0
  ;({ usePlayback: pb } = await import('@/state/playback'))
  ;({ useSettings: st } = await import('@/state/settings'))
  ;({ clock } = await import('./clock'))
  await import('./desktopMix')
})
afterEach(() => void vi.useRealTimers())
const volumes = () => sent.filter((c) => c.cmd === 'volume').map((c) => c.value!)

describe('timing the change in the Spotify app', () => {
  it('does nothing until it is switched on', async () => {
    play('a', 193_000)
    await vi.advanceTimersByTimeAsync(9000)
    expect(sent).toEqual([])
  })
  it('turns it down, presses next once, and gives back the volume it found', async () => {
    st.getState().setGlobal({ djDesktop: true })
    play('a', 193_000)
    await vi.advanceTimersByTimeAsync(5800)
    expect(sent.filter((c) => c.cmd === 'next').length).toBe(1)
    expect(Math.min(...volumes())).toBeLessThan(0.01)
    play('b', 0)
    await vi.advanceTimersByTimeAsync(6000)
    expect(volumes().at(-1)).toBe(0.8)
    expect(sent.filter((c) => c.cmd === 'next').length).toBe(1)
    expect(localStorage.getItem('hibiq.desktop-volume')).toBeNull()
  })
  it('a pause halfway gives the volume back and does not skip', async () => {
    st.getState().setGlobal({ djDesktop: true })
    play('a', 193_000)
    await vi.advanceTimersByTimeAsync(3500)
    expect(volumes().length).toBeGreaterThan(1)
    play('a', 196_500, { playing: false })
    await vi.advanceTimersByTimeAsync(1000)
    expect(volumes().at(-1)).toBe(0.8)
    expect(sent.some((c) => c.cmd === 'next')).toBe(false)
  })
  it('puts the volume back after HibiQ was closed halfway, and leaves other apps alone', async () => {
    localStorage.setItem('hibiq.desktop-volume', `0.7@${Date.now()}`)
    play('a', 10_000, { volume: 0.1 })
    await vi.advanceTimersByTimeAsync(600)
    expect(sent).toEqual([{ cmd: 'volume', value: 0.7 }])
    sent.length = 0
    st.getState().setGlobal({ djDesktop: true })
    play('a', 194_000, { appName: 'Chrome' })
    await vi.advanceTimersByTimeAsync(5000)
    expect(sent).toEqual([])
  })

  it('leaves the volume alone when the cut-off change was long ago', async () => {
    const { keptVolume } = await import('./desktopMix')
    expect(keptVolume('0.7@1000', 2000)).toBe(0.7)
    expect(keptVolume('0.7@1000', 1000 + 11 * 60_000)).toBeNull()
    for (const x of [null, '', '0.7', 'x@y', '3@1000']) expect(keptVolume(x, 2000)).toBeNull()
  })
})
