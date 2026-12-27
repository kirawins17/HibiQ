import { describe, expect, it } from 'vitest'
import { cleanChannel, isVideoSource, parseVideoTitle } from './videoTitle'

describe('YouTube titles', () => {
  it('splits Artist - Title and drops video noise', () => {
    expect(parseVideoTitle('Travis Scott - FE!N (Official Music Video) ft. Playboi Carti', 'TravisScottVEVO')).toEqual({ artist: 'Travis Scott', title: 'FE!N ft. Playboi Carti' })
    expect(parseVideoTitle('The Weeknd - Blinding Lights (Official Audio)', 'TheWeekndVEVO')).toEqual({ artist: 'The Weeknd', title: 'Blinding Lights' })
    expect(parseVideoTitle('Kendrick Lamar - Not Like Us [Lyrics]', 'Some Lyrics Channel')).toEqual({ artist: 'Kendrick Lamar', title: 'Not Like Us' })
  })
  it('handles K-pop quoted titles', () => {
    expect(parseVideoTitle("BLACKPINK - 'Shut Down' M/V", 'BLACKPINK')).toEqual({ artist: 'BLACKPINK', title: 'Shut Down' })
  })
  it('keeps plain titles with the channel as artist', () => {
    expect(parseVideoTitle('Blinding Lights', 'The Weeknd - Topic')).toEqual({ title: 'Blinding Lights', artist: 'The Weeknd' })
  })
  it('cleans channel names', () => {
    expect(cleanChannel('TravisScottVEVO')).toBe('Travis Scott')
    expect(cleanChannel('Arijit Singh - Topic')).toBe('Arijit Singh')
  })
  it('knows video sources', () => {
    expect(isVideoSource('Chrome', 'Google Chrome')).toBe(true)
    expect(isVideoSource('Spotify.exe', 'Spotify')).toBe(false)
  })
})
