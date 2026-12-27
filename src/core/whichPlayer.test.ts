import { describe, expect, it } from 'vitest'
import { decidePlayer, tagWords, type PlayerLook } from './whichPlayer'

const spotify = { appId: 'Spotify.exe', name: 'Spotify' }
const look = (o: Partial<PlayerLook>): PlayerLook => ({ mode: 'mix', own: false, outside: null, playing: 0, castTo: null, ...o })

describe('which player', () => {
  it("HibiQ's own player paused while an outside app plays: follow the outside app", () => {
    expect(decidePlayer(look({ outside: spotify, playing: 1 }))).toEqual({ do: 'follow', say: 'Now following Spotify' })
  })

  it('both playing: the outside app wins too', () => {
    expect(decidePlayer(look({ own: true, outside: spotify, playing: 1 })).do).toBe('follow')
    expect(decidePlayer(look({ mode: 'local', own: true, outside: spotify, playing: 1 })).do).toBe('follow')
  })

  it('following outside with two or more apps playing: the next one', () => {
    expect(decidePlayer(look({ mode: 'desktop', outside: spotify, playing: 2 })).do).toBe('next')
  })

  it('following outside with one app playing: stays and says so', () => {
    expect(decidePlayer(look({ mode: 'desktop', outside: spotify, playing: 1 }))).toEqual({ do: 'stay', say: 'Only Spotify is playing' })
  })

  it("following outside, nothing there plays, HibiQ's own player still does: back to it", () => {
    expect(decidePlayer(look({ mode: 'desktop', own: true })).do).toBe('back')
  })

  it('nothing else plays: stays and says what plays', () => {
    expect(decidePlayer(look({ own: true }))).toEqual({ do: 'stay', say: 'Only YouTube is playing' })
    expect(decidePlayer(look({}))).toEqual({ do: 'stay', say: 'Nothing is playing', nothing: true })
    expect(decidePlayer(look({ mode: 'desktop' }))).toEqual({ do: 'stay', say: 'Nothing is playing', nothing: true })
  })

  it('a cast in progress is kept and named', () => {
    expect(decidePlayer(look({ own: true, outside: spotify, playing: 2, castTo: 'Kitchen speaker' }))).toEqual({ do: 'stay', say: 'Playing on Kitchen speaker' })
  })

  it('the tag gets the short form of each answer', () => {
    expect(['Now following Spotify', 'Only Spotify is playing', 'Nothing is playing', 'Playing on Kitchen', "Back to HibiQ's player"].map(tagWords)).toEqual(['Spotify', 'Spotify', 'All quiet', 'Kitchen', 'HibiQ'])
  })

  it('the demo is safe: it only gives way to a player that really plays', () => {
    expect(decidePlayer(look({ mode: 'demo', own: true }))).toEqual({ do: 'stay', say: 'Only the demo is playing' })
    expect(decidePlayer(look({ mode: 'demo', own: true, outside: spotify, playing: 1 })).do).toBe('follow')
  })
})
