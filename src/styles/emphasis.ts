/** Word emphasis shared by the edit-style lyrics (CapCut edit, Drive & Listen): how big a sung word
 * should land, from what it is (filler, long word, shout, the line's hero word). */
import { rng } from '@/core/util'
export const FILLER = new Set('a an the of to in on at by for with and or but so if is am are was be it its i me my you your we us our he she him her they them this that these those do did not no yeah oh uh like just'.split(' '))

/** how hard a word lands, ~0.45 (filler) to ~2.1 (the hero, shouted): a >4x size range */
export function impact(text: string, j: number, n: number, hero: boolean, chorus: boolean) {
  const bare = text.replace(/[^\p{L}\p{N}']/gu, '')
  const lower = bare.toLowerCase()
  let v = 0.95
  if (FILLER.has(lower)) v = 0.45
  else if (bare.length >= 7) v = 1.25
  if (j === n - 1 && !FILLER.has(lower)) v = Math.max(v, 1.35)
  if (/!$/.test(text) || (bare.length > 1 && bare === bare.toUpperCase() && /\p{L}/u.test(bare))) v = 1.7
  if (hero) v = 2.1
  return Math.min(2.2, v * (chorus ? 1.12 : 1))
}

/** a line looks the same every frame but different every play */
export { rng as seeded }
