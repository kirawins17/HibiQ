import type { Line } from '@/core/lyrics/types'
import { sungEnd } from './filmKit'

/**
 * Do I Wanna Know?, the picture list. The song in one line: a few drinks in, late at night, someone keeps replaying
 * one song about the person they want to call, and ends up crawling back without ever getting an answer. The
 * choruses are the pictures after hamza.isht's edit (Wanna.tsx, with the credit); everything around them is
 * drawn here in the same red and black. A picture comes from the words of its line.
 */
const SCENES = [
  'cheeks', 'stuck', 'teeth', 'sleeve', 'deep', 'week', 'secrets', 'tune', 'repeat', 'spill', 'question', 'flow', 'leaving', 'hoping', 'pair', 'night', 'morning',
  'guts', 'heart', 'clock', 'simmer', 'edge', 'kiss', 'mirror', 'together', 'door', 'busy', 'receiver', 'last', 'road',
] as const
type Scene = (typeof SCENES)[number]

const RULES: [RegExp, Scene][] = [
  [/cheek|colou?r/, 'cheeks'], [/teeth|summat/, 'teeth'], [/\bfear\b|shift/, 'stuck'], [/\bace|sleeve/, 'sleeve'], [/\bdeep\b/, 'deep'],
  [/dream|\bweek\b/, 'week'], [/secret/, 'secrets'], [/repeat|asleep/, 'repeat'], [/\btune\b|think of you/, 'tune'], [/spill|settee|drink/, 'spill'],
  [/want me|crawl/, 'last'], [/callin|darlin/, 'receiver'], [/\bbusy\b/, 'busy'], [/\bflow|both ways/, 'flow'], [/sad to|see you go/, 'leaving'],
  [/\bstay\b|hopin/, 'hoping'], [/both know|\bbaby\b/, 'pair'], [/tomorrow|\bcan.?t say/, 'morning'], [/\bnights?\b/, 'night'], [/\bguts\b/, 'guts'],
  [/heart|\bopen\b/, 'heart'], [/shuts?\b|what time/, 'clock'], [/simmer|pucker/, 'simmer'], [/\bcusp\b|interrupt|constant/, 'edge'], [/kiss/, 'kiss'],
  [/feel the same|the same as/, 'mirror'], [/together/, 'together'], [/wanted to|if you want/, 'door'], [/wanna know|do i\b/, 'question'],
]
export function sceneOf(text: string): Scene {
  const t = text.toLowerCase().replace(/’/g, "'")
  return RULES.find(([re]) => re.test(t))?.[1] ?? 'road'
}

/** the choruses: from one crawling line to the next one that follows within a verse's length */
export function chorusSpans(lines: Line[]): [number, number][] {
  const out: [number, number][] = []
  const at = lines.flatMap((l, i) => (/crawl/i.test(l.text) ? [i] : []))
  for (let k = 0; k + 1 < at.length; k++) {
    if (at[k + 1] - at[k] >= 3 && lines[at[k + 1]].start - lines[at[k]].start < 45_000) { out.push([at[k], at[k + 1]]); k++ }
  }
  return out
}

export interface WCue { from: number; to: number; line: number; scene: Scene | 'intro' | 'rest' | 'chorus' | 'outro'; /** how often this scene has come before: the look turns inside out, then closer */ take: number }
const GAP = 5000
const ALONE: Scene[] = ['tune', 'secrets', 'deep', 'week', 'night', 'question', 'heart', 'edge', 'pair', 'clock', 'mirror', 'guts', 'spill', 'together', 'busy', 'receiver', 'door', 'leaving', 'repeat', 'last']

/** every picture with its time, in order (pure, tested) */
export function planWanna(lines: Line[], duration = 0): WCue[] {
  const main = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.text.trim())
  const end = Math.max(duration, (main[main.length - 1]?.l.end ?? 0) + 12_000)
  if (!main.length) { // no words: the story in pictures, one for every four bars
    const last = duration || 272_000, bars = (60_000 / 85) * 16
    const run: WCue[] = [{ from: -Infinity, to: 27_000, line: -1, scene: 'intro', take: 0 }]
    for (let i = 0, at = 27_000; at < last - 14_000; i++, at += bars) run.push({ from: at, to: at + bars, line: -1, scene: ALONE[i % ALONE.length], take: Math.floor(i / ALONE.length) + (i % 2) })
    return [...run, { from: run[run.length - 1].to, to: last + 60_000, line: -1, scene: 'outro', take: 0 }]
  }
  const spans = chorusSpans(lines)
  const used = new Map<string, number>()
  const take = (s: string) => { const n = (used.get(s) ?? -1) + 1; used.set(s, n); return n }
  const cues: WCue[] = [{ from: -Infinity, to: main[0].l.start - 150, line: -1, scene: 'intro', take: 0 }]
  for (let k = 0; k < main.length; k++) {
    const { l, i } = main[k]
    const span = spans.find(([a, b]) => i >= a && i <= b)
    const nextStart = main[k + 1]?.l.start ?? Infinity
    if (span) {
      const last = lines[span[1]]
      const after = main.find((m) => m.i > span[1])?.l.start ?? Infinity
      const to = Math.min(after - 150, Math.max(sungEnd(last), last.start + 2600) + 400)
      cues.push({ from: l.start - 150, to, line: i, scene: 'chorus', take: 0 })
      while (k + 1 < main.length && main[k + 1].i <= span[1]) k++
      if (after - 150 - to > 200) cues.push({ from: to, to: after - 150, line: -1, scene: 'rest', take: take('rest') })
      continue
    }
    const hold = Math.max(sungEnd(l), l.start + 1800) + 700
    const to = nextStart - hold > GAP ? hold : nextStart - 150
    const scene = sceneOf(l.text)
    cues.push({ from: l.start - 150, to: to === Infinity ? hold : to, line: i, scene, take: take(scene) })
    if (nextStart !== Infinity && to < nextStart - 150) cues.push({ from: to, to: nextStart - 150, line: -1, scene: 'rest', take: take('rest') })
  }
  const lastTo = cues[cues.length - 1].to
  cues.push({ from: lastTo, to: Math.max(end, lastTo + 1) + 60_000, line: -1, scene: 'outro', take: 0 })
  return cues
}
