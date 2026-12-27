import { describe, expect, it } from 'vitest'
import { nowToShare } from './miniLink'
import { DEFAULT_PALETTE } from './palette'

const track = { id: 'yt:x', title: 'Song', artist: 'Band' } as never
const base = { track, playing: true, palette: DEFAULT_PALETTE }

describe('what the main window shows the mini player', () => {
  it('shares the app\'s own songs', () => {
    expect(nowToShare({ ...base, mode: 'mix' })?.track).toBe(track)
    expect(nowToShare({ ...base, mode: 'demo' })?.playing).toBe(true)
  })
  it('leaves the followed PC player to the mini itself', () => {
    expect(nowToShare({ ...base, mode: 'desktop' })).toBeNull()
  })
  it('shares nothing when nothing plays', () => {
    expect(nowToShare({ ...base, mode: 'none' })).toBeNull()
    expect(nowToShare({ ...base, mode: 'mix', track: null })).toBeNull()
  })
})
