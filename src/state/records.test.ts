import { describe, expect, it } from 'vitest'
import type { TasteEvent } from '@/core/taste'
import { merge, missing, type Rec } from './records'

const rec = (title: string, t: number, more: Partial<Rec> = {}): Rec => ({ title, artist: 'A', art: `https://x/${title}.jpg`, t, ...more })
const ev = (title: string, t: number, kind: TasteEvent['kind'] = 'play') => ({ title, artist: 'A', t, kind }) as TasteEvent

describe('the listener\'s records', () => {
  it('keeps one per song, newest first, and what only the older entry knew', () => {
    const out = merge([rec('one', 1, { video: 'abcdefghijk' }), rec('two', 2)], [rec('one', 3)])
    expect(out.map((r) => r.title)).toEqual(['one', 'two'])
    expect(out[0]).toMatchObject({ t: 3, video: 'abcdefghijk' })
  })
  it('an older entry never replaces a newer one', () => {
    expect(merge([rec('one', 5, { art: 'https://new' })], [rec('one', 1, { art: 'https://old' })])[0].art).toBe('https://new')
  })
  it('holds a limited number', () => {
    expect(merge([], Array.from({ length: 90 }, (_, i) => rec(`s${i}`, i)))).toHaveLength(60)
  })
  it('fills from songs played, not from skips, and not twice', () => {
    const got = missing([ev('a', 1), ev('b', 2, 'skip'), ev('c', 3), ev('c', 4), ev('have', 5)], [rec('have', 1)])
    expect(got.map((e) => e.title)).toEqual(['c', 'a'])
  })
})
