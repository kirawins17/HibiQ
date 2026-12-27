import { describe, expect, it } from 'vitest'
import { desktopTrackId, isAd, isIdle } from './media'

describe('media session', () => {
  it('knows when nothing is playing', () => {
    expect(isIdle({})).toBe(true)
    expect(isIdle({ app: true, title: '' })).toBe(true)
    expect(isIdle({ app: true, title: 'Song' })).toBe(false)
  })
  it('gives a song one id across apps, and different songs different ids', () => {
    const a = { title: 'One', artist: 'A', album: 'X' }
    expect(desktopTrackId(a)).toBe(desktopTrackId({ ...a }))
    expect(desktopTrackId(a)).not.toBe(desktopTrackId({ ...a, title: 'Two' }))
    expect(desktopTrackId({ title: '夜', artist: '', album: '' })).toMatch(/^desktop:-?[0-9a-z]+$/)
  })
})
describe('ad detection', () => {
  const S = 'Spotify.exe'
  it.each([
    [{ title: 'Advertisement', appId: S }, true],
    [{ title: ' spotify ', appId: S }, true],
    [{ title: 'Try Premium free', appId: S, album: '', controls: { next: false } }, true],
    [{ title: 'Real Song', appId: S, album: 'Album', controls: { next: false } }, false],
    [{ title: 'Single', appId: S, album: '', controls: { next: true } }, false],
    [{ title: 'Podcast', appId: S, album: '' }, false],
    [{ title: 'Video', appId: 'chrome.exe', album: '', controls: { next: false } }, false],
    [{ title: 'Advertisement Space', appId: S, album: 'Blonde' }, false],
  ])('%o is an ad: %s', (m, want) => expect(isAd(m)).toBe(want))
})
