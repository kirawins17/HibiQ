import { expect, it } from 'vitest'
import { START_MOVES } from '@/core/djplan'
import { useSettings } from './settings'

const migrate = useSettings.persist.getOptions().migrate!
it('carries the old "only soft fades" switch over, and starts everyone else without recorded sounds', () => {
  const st = (s: object, from: number) => (migrate(s, from) as { mixMoves: string[] }).mixMoves
  expect(st({ mixFeel: 'soft' }, 6)).toEqual(['fade'])
  expect(st({ mixFeel: 'mixed' }, 6)).toEqual(START_MOVES)
  expect(START_MOVES).not.toContain('scratch')
})
