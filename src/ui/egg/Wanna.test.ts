import { describe, expect, it } from 'vitest'
import { matchEgg } from '@/core/eggs'
import { sceneFor } from './Wanna'

describe('Do I Wanna Know? takeover', () => {
  it('matches the song by title and artist only', () => {
    expect(matchEgg('Do I Wanna Know?', 'Arctic Monkeys')).toBe('do-i-wanna-know')
    expect(matchEgg('Do I Wanna Know? - Remastered', 'Arctic Monkeys')).toBe('do-i-wanna-know')
    expect(matchEgg('Do I Wanna Know?', 'Some Cover Band')).toBeNull()
  })
  it('picks a picture from the words of the line', () => {
    expect(sceneFor('crawling under the fence')).toBe('crawl')
    expect(sceneFor('a phone in the kitchen')).toBe('dial')
    expect(sceneFor('always the blue door')).toBe('echo')
    expect(sceneFor('busy with the lamps')).toBe('hang')
    expect(sceneFor('leaves fall on the roof')).toBe('fall')
    expect(sceneFor('maybe the bus is late')).toBe('maybe')
    expect(sceneFor('something else entirely')).toBe('type')
  })
})
