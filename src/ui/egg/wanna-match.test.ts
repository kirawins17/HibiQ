import { describe, expect, it } from 'vitest'
import { matchEgg } from '@/core/eggs'

// the titles the song really turns up under on YouTube, Spotify and the desktop players
describe('Do I Wanna Know? is found under its usual titles', () => {
  const cases: [string, string][] = [
    ['Do I Wanna Know?', 'Arctic Monkeys'],
    ['Do I Wanna Know? (Official Video)', 'ArcticMonkeysVEVO'],
    ['Arctic Monkeys - Do I Wanna Know? (Official Video)', 'ArcticMonkeysVEVO'],
    ['Do I Wanna Know? - Remastered 2023', 'Arctic Monkeys'],
    ['Do I Wanna Know?', 'Arctic Monkeys - Topic'],
    ['do i wanna know', 'arctic monkeys'],
  ]
  for (const [t, a] of cases) it(`${t} / ${a}`, () => expect(matchEgg(t, a)).toBe('do-i-wanna-know'))
  it('not a cover by someone else', () => expect(matchEgg('Do I Wanna Know? (Cover)', 'Someone Else')).toBe(null))
})
