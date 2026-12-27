/**
 * Song-agnostic "edit brain": turns any synced lyric sheet into the cues a human editor would
 * hand-keyframe. Everything comes from signals every song has (text + timing), so it works for
 * all music, not one track. Styles combine these with the live beat from audio.
 */
import type { Line, Lyrics, Word } from './types'

const STOP = new Set(
  'a an the and or but so to of in on at by for with from up down out off over into onto i me my mine you your yours he him his she her hers it its we us our they them their is am are was were be been being do does did have has had will would can could should shall may might must just not no yes oh ooh ah yeah uh hey la na da that this these those there here what when where who why how if then than as all any some too very'
    .split(' '),
)

const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '')

export interface LineCue {
  /** index of the hero word in line.words, -1 if none */
  hero: number
  /** line belongs to a repeated section (chorus / hook) */
  chorus: boolean
  /** first line of a new section (after a gap or a chorus boundary) */
  sectionStart: boolean
  /** at most one small icon for this line */
  icon: string | null
  /** 0..1 how hard this line should hit (chorus, short punchy lines, held words) */
  energy: number
}

/** Keyword to emoji. Small on purpose: an icon only appears when it clearly adds something. */
const ICONS: [RegExp, string][] = [
  [/^(love|loving|loved|lover|heart|hearts)$/, '❤️'],
  [/^(fire|burn|burning|flame|flames|lit)$/, '🔥'],
  [/^(money|cash|paid|rich|dollar|dollars|bands)$/, '💸'],
  [/^(night|moon|midnight)$/, '🌙'],
  [/^(star|stars|shooting|shootin)$/, '⭐'],
  [/^(sun|sunshine|summer)$/, '☀️'],
  [/^(rain|raining|storm|thunder)$/, '🌧️'],
  [/^(cry|crying|tears|tear)$/, '💧'],
  [/^(dance|dancing|dancer)$/, '💃'],
  [/^(car|cars|drive|driving|ride|riding)$/, '🚗'],
  [/^(phone|call|calling|text|texting)$/, '📱'],
  [/^(diamond|diamonds|ice)$/, '💎'],
  [/^(crown|king|queen)$/, '👑'],
  [/^(ocean|sea|waves|wave|water)$/, '🌊'],
  [/^(tree|trees|wood|forest)$/, '🌳'],
  [/^(flower|flowers|rose|roses)$/, '🌹'],
  [/^(fly|flying|wings|sky)$/, '🕊️'],
  [/^(party|drunk|drinks|drink|champagne)$/, '🥂'],
  [/^(gun|bullet|shot|shots)$/, '💥'],
  [/^(ghost|ghosts|dead|die|dying)$/, '👻'],
  [/^(music|song|songs|radio|beat)$/, '🎵'],
  [/^(world|earth|globe)$/, '🌍'],
  [/^(time|clock|forever)$/, '⏳'],
  [/^(kiss|kissing|lips)$/, '💋'],
  [/^(eyes|see|watch|watching)$/, '👀'],
]

function iconFor(word: string): string | null {
  const w = bare(word)
  for (const [re, e] of ICONS) if (re.test(w)) return e
  return null
}

/** The word a human editor would make big: longest held content word, then longest content word. */
export function heroWord(words: Word[]): number {
  let best = -1
  let score = 0
  words.forEach((w, i) => {
    const b = bare(w.text)
    if (!b || STOP.has(b)) return
    const held = w.end - w.start
    const s = b.length + Math.min(6, held / 150) + (i === words.length - 1 ? 1.5 : 0)
    if (s > score) {
      score = s
      best = i
    }
  })
  return best
}

const cache = new WeakMap<Lyrics, LineCue[]>()

export function analyze(lyrics: Lyrics): LineCue[] {
  const hit = cache.get(lyrics)
  if (hit) return hit
  const lines = lyrics.lines
  const key = (l: Line) => l.text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim()
  const count = new Map<string, number>()
  for (const l of lines) count.set(key(l), (count.get(key(l)) ?? 0) + 1)
  let iconBudget = 0
  const cues = lines.map((l, i): LineCue => {
    const chorus = (count.get(key(l)) ?? 0) >= 2 && key(l).length > 3
    const prev = lines[i - 1]
    const prevChorus = prev ? (count.get(key(prev)) ?? 0) >= 2 : false
    const sectionStart = !prev || l.start - prev.end > 2500 || chorus !== prevChorus
    const hero = heroWord(l.words)
    // icons: at most one per ~5 lines so they stay a surprise
    iconBudget += 0.2
    let icon: string | null = null
    if (iconBudget >= 1) {
      for (const w of l.words) {
        icon = iconFor(w.text)
        if (icon) {
          iconBudget = 0
          break
        }
      }
    }
    const dur = Math.max(400, l.end - l.start)
    const density = l.words.length / (dur / 1000)
    const energy = Math.min(1, (chorus ? 0.45 : 0.15) + Math.min(0.35, density / 12) + (l.words.length <= 3 ? 0.2 : 0))
    return { hero, chorus, sectionStart, icon, energy }
  })
  cache.set(lyrics, cues)
  return cues
}
