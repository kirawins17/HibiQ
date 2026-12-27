import { describe, expect, it } from 'vitest'
import { createLoyal, LOYAL_MS, spotifyOn } from './loyal'

function rig() {
  let now = 0
  const q: { at: number; f: () => void; id: number }[] = []
  let n = 0
  const warns: number[] = []
  const l = createLoyal(() => warns.push(now), {
    set: (f, ms) => (q.push({ at: now + ms, f, id: ++n }), n),
    clear: (h) => void q.splice(0, q.length, ...q.filter((x) => x.id !== h)),
  })
  const advance = (ms: number) => {
    const end = now + ms
    for (;;) {
      q.sort((a, b) => a.at - b.at)
      const next = q[0]
      if (!next || next.at > end) break
      q.shift()
      now = next.at
      next.f()
    }
    now = end
  }
  return { l, advance, warns }
}

describe('who counts as the other player', () => {
  it('only Spotify, and only while it plays', () => {
    expect(spotifyOn({ ok: true, playing: true, appId: 'Spotify.exe', appName: 'Spotify' })).toBe(true)
    expect(spotifyOn({ ok: true, playing: true, appId: 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify' })).toBe(true)
    expect(spotifyOn({ ok: true, playing: false, appId: 'Spotify.exe' })).toBe(false)
    expect(spotifyOn({ ok: true, playing: true, appId: 'Chrome', appName: 'Chrome' })).toBe(false) // YouTube in a browser, or a cast page
    expect(spotifyOn({ ok: true, playing: true, appId: 'MSEdge', appName: 'Edge' })).toBe(false)
    expect(spotifyOn({ ok: true, playing: true })).toBe(false)
  })
})

describe('loyal warning', () => {
  it('fires once after 3 s of both playing', () => {
    const { l, advance, warns } = rig()
    l.update({ bridge: true, app: true })
    advance(LOYAL_MS - 1)
    expect(warns).toEqual([])
    advance(1)
    advance(20000)
    expect(warns).toEqual([LOYAL_MS])
  })
  it('does not fire for a short overlap, and can fire again on the next one', () => {
    const { l, advance, warns } = rig()
    l.update({ bridge: true, app: true })
    advance(2000)
    l.update({ bridge: false })
    advance(5000)
    expect(warns).toEqual([])
    l.update({ bridge: true })
    advance(3000)
    expect(warns.length).toBe(1)
    l.update({ app: false })
    l.update({ app: true })
    advance(3000)
    expect(warns.length).toBe(2)
  })
  it('never fires while casting', () => {
    const { l, advance, warns } = rig()
    l.update({ casting: true, bridge: true, app: true })
    advance(10000)
    expect(warns).toEqual([])
    l.update({ casting: false })
    advance(3000)
    expect(warns.length).toBe(1)
  })
  it('stays quiet with only one player', () => {
    const { l, advance, warns } = rig()
    l.update({ bridge: true })
    advance(10000)
    l.update({ bridge: false, app: true })
    advance(10000)
    expect(warns).toEqual([])
  })
})
