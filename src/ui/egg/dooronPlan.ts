import type { Line } from '@/core/lyrics/types'
import { CLIPS, type Spot } from './dooronClips'
import { smooth, sungEnd, sungWords, type Sung } from './filmKit'

/**
 * Dooron Dooron, the shot list. A man of clay loves someone made of light. She is the only light there is, he is only
 * seen by it, and the distance between them is the story: far, nearer, almost touching, far again. Every sung line gets
 * a picture that means that line, and no moment of the footage is ever shown twice.
 */
export type Take = keyof typeof CLIPS

/** which pictures can stand for a thought, in the order they are used */
export const PICTURES = {
  far: ['city', 'gone', 'window', 'house', 'leaves', 'small', 'behind'], // far, and he looks
  watch: ['window', 'house', 'small', 'behind'],
  you: ['reach', 'empty', 'palm', 'still', 'looks'], // where are you
  me: ['alone', 'comes', 'stands', 'turns', 'dusk'], // where am I
  seen: ['notice', 'back'], worthy: ['worthy', 'doubts'],
  near: ['meet', 'near'], come: ['near', 'meet'], tries: ['tries', 'hands'],
  poison: ['offer', 'weighs', 'glass'], thought: ['brow'], heart: ['heart'], greed: ['price'], love: ['brow', 'hold'],
  practise: ['rehearse', 'speaks', 'says'], poem: ['writes', 'hair', 'wings'], meets: ['sees'],
  earth: ['angel'], lost: ['lanes'], hope: ['hope'], more: [],
} satisfies Record<string, Take[]>
export type Theme = keyof typeof PICTURES

// music alone: what the song thinks of while nobody sings
const VERDICT: Take[] = ['offer', 'heart', 'price', 'brow'] // the poison, a heart for a heart, greed: told in pictures when no line says it
const DREAM: Take[] = ['hold', 'gives', 'dream', 'asks', 'lean', 'wings', 'held', 'nears', 'still', 'back', 'rain', 'dusk', 'turns', 'looks', 'behind', 'waits', 'weighs', 'glass']
const AFTER: Take[] = ['trace', 'slip', 'waits', 'dusk', 'behind', 'nears', 'small', 'leaves', 'asks', 'back']
const OPENING: Take[] = ['small', 'behind', 'waits']
const LAST: Take = 'light' // she alone, for the last line
const END: Take = 'fades'

// written without their dots below, as `plain` leaves them
const RULES: [Theme, RegExp][] = [
  ['far', /do+r+[ao]+n|dur+on|ਦੂਰ|दूर/],
  ['you', /(kah|kith|kit)\S*\s+t(u|oo)|(ਕਹਾਂ|ਕਿੱਥੇ|ਕਿਥੇ|कहाँ|कहां|कित्थे|किथे)\s+(ਤੂੰ|तू)/],
  ['me', /(kah|kith|kit)\S*\s+m|(ਕਹਾਂ|ਕਿੱਥੇ|ਕਿਥੇ|कहाँ|कहां|कित्थे|किथे)\s+(ਮੈਂ|मैं)/],
  ['earth', /mit+i|\bpar+i\b|ਮਿੱਟੀ|ਮਿਟੀ|मिट्टी|मिटटी|ਪਰੀ|परी/],
  ['meets', /vekheg|ਵੇਖੇਗੀ|वेखेगी/],
  ['poison', /z[ae]+h+[ae]*r|j[ae]h[ae]*r|\bpe+t+a\b|ਜਹਿਰ|जहर|ਪੀਤਾ|पीता/],
  ['heart', /\bdil\b.*\bdil\b|(ਦਿਲ|दिल).*(ਦਿਲ|दिल)|\bde\s*ke\b.*\bdil\b|\bdil\b.*\bl(ai|e|ae)n|(ਦੇ\s*ਕੇ|दे\s*के).*(ਦਿਲ|दिल)|(ਦਿਲ|दिल).*(ਲੈਣ|लैन|लैण)/],
  ['greed', /la+l+a+ch|ਲਾਲਚ|लालच/],
  ['lost', /gal+iy|ਗਲੀ|गली|गलिय/],
  ['thought', /(ishq|ishk|pya+r|ਇਸਕ|ਇਸ਼ਕ|ਪਿਆਰ|इश्क|प्यार).*(soch|ਸੋਚ|सोच)|(soch|ਸੋਚ|सोच).*(ishq|ishk|pya+r|ਇਸਕ|ਇਸ਼ਕ|ਪਿਆਰ|इश्क|प्यार)/],
  ['love', /ishq|ishk|\bpya+r|ਇਸਕ|ਇਸ਼ਕ|ਪਿਆਰ|इश्क|प्यार/],
  ['hope', /\ba+s\b|(^|[\s,.!?])(ਆਸ|आस)(?=$|[\s,.!?])/],
  ['watch', /vekh|ਵੇਖ|वेख/],
  ['seen', /na[zj]ar|ਨਜਰ|नजर/],
  ['worthy', /la+yak|ਲਾਇਕ|लायक/],
  ['poem', /sha+y|ਸਾਇਰੀ|ਸ਼ਾਇਰੀ|शायरी/],
  ['practise', /sho?cho|soch|ਸੋਚ|सोच/],
  ['tries', /jat+an|ਜਤਨ|जतन/],
  ['near', /\bkol\b|ਕੋਲ|कोल/],
  ['come', /\ba+n de\b|ਆਣ ਦੇ|ਆਉਣ ਦੇ|आण दे|आन दे/],
  ['love', /^o\b|^ਓ|^ओ/],
]
/** the letters without the dots some lyrics leave out, and without marks that cannot be seen */
const bare = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f\u0a3c\u093c\u200b-\u200d]/g, '')
const plain = (s: string) => bare(s.toLowerCase())
const PLAIN = RULES.map(([t, r]) => [t, new RegExp(bare(r.source))] as const)

/** what a line is about, in Latin, Gurmukhi or Devanagari letters */
export function themeOf(text: string): Theme {
  const t = plain(text)
  return PLAIN.find(([, r]) => r.test(t))?.[0] ?? 'more'
}
/** the words that say "far": the first of them and how many follow each other */
export function farWords(words: string[]): [number, number] {
  const is = words.map((w) => KEYS.far!.test(plain(w)))
  const a = Math.max(0, is.indexOf(true))
  let n = 1
  while (n < 2 && is[a + n]) n++
  return [a, n]
}
/** the word of a line that carries its thought: it is set large */
export function keyOf(words: string[], theme: Theme): number {
  const r = KEYS[theme]
  const i = r ? words.findIndex((w) => r.test(plain(w))) : -1
  if (i >= 0) return i
  if (words.length <= 3) return words.length - 1
  return words.reduce((b, w, j) => (plain(w).length > plain(words[b]).length ? j : b), 0)
}
const KEYS: Partial<Record<Theme, RegExp>> = Object.fromEntries(Object.entries({
  far: RULES[0][1], you: /^t(u|oo)|^ਤੂੰ|^तू/, me: /^ma|^ਮੈਂ|^मैं/, watch: /vekh|ਵੇਖ|वेख/, seen: /na[zj]ar|ਨਜਰ|नजर/, worthy: /la+yak|ਲਾਇਕ|लायक/, tries: /jat+an|ਜਤਨ|जतन/,
  poison: /[zj][ae]+h+[ae]*r|ਜਹਿਰ|जहर/, greed: /la+l+a+ch|ਲਾਲਚ|लालच/, heart: /^dil|ਦਿਲ|दिल/, thought: /ishq|ishk|ਇਸ਼ਕ|इश्क|pya+r|ਪਿਆਰ|प्यार/, love: /ishq|ishk|ਇਸ਼ਕ|इश्क|pya+r|ਪਿਆਰ|प्यार/,
  poem: /sha+y|ਸ਼ਾਇਰੀ|शायरी/, lost: /gal+iy|ਗਲੀ|गली|गलिय/, hope: /^a+s$|^ਆਸ|^आस/,
}).map(([k, r]) => [k, new RegExp(bare(r.source))]))

type Words = 'drift' | 'hero' | 'line' | 'split' | 'light'
const WORDS: Partial<Record<Theme, Words>> = { far: 'drift', earth: 'split', watch: 'hero', you: 'hero', me: 'hero', worthy: 'hero', tries: 'hero', poison: 'hero', greed: 'hero', poem: 'hero', lost: 'hero', hope: 'hero', heart: 'hero' }

/** one picture, on screen from `from` to `to`. `skip`: where in the clip it starts, `rate`: a long hold plays a little slower */
export interface Shot { from: number; to: number; take: Take; skip: number; rate: number }
/** one sung line. `free` is the empty side of the picture it starts on */
export interface Cue { from: number; to: number; line: number; theme: Theme; words: Words; free: Spot; take: Take }
export interface Plan { quiet: number; post: number; dive: number; titleEnd: number; first: number; shots: Shot[]; cues: Cue[]; last: number }

export const FADE = 900
const EARLY = 250 // a picture is there a moment before the voice
const GAP = 5500 // music alone for longer than this gets pictures of its own
const SHORT = 3300 // a picture is not shorter than this if it can be helped
const secs = (t: Take) => CLIPS[t].secs * 1000
const SLOW = 0.88 // the slowest a clip may play
const lengthOf = (t: Take) => (secs(t) - FADE) / SLOW - 10 // it still moves while it fades
/** thoughts that are one thought */
const SAME: Partial<Record<Theme, Theme[]>> = { far: ['watch'], you: ['me'], near: ['come', 'more'], tries: ['more'], me: ['more'], come: ['more'] }

/** the whole film with its times, in order (pure, tested) */
export function planFilm(lines: Line[], duration = 0): Plan {
  let main = lines.filter((l) => l.text.trim())
  // some lyrics begin with a line of credits at 0:00
  if (main.length > 1 && main[0].start < 3000 && main[1].start - main[0].start > 10_000) main = main.slice(1)
  let last = 0 // the last picture that belongs to a line is over
  const said = main.map((l, i) => {
    const next = main[i + 1]?.start ?? Infinity
    const final = i === main.length - 1
    const sung = Math.min(next, Math.max(sungEnd(l), l.start + 1500) + (final ? 5000 : 900))
    const alone = next === Infinity || next - sung > GAP
    return { l, theme: themeOf(l.text), final, alone, from: l.start - EARLY, to: alone ? sung + 600 : next - EARLY }
  })
  const first = said[0] ? Math.max(0, said[0].from) : 16_000

  const used = new Set<Take>([LAST, END, 'worlds', 'sky'])
  const order = Object.keys(CLIPS) as Take[]
  let n = 0
  const shots: Shot[] = []
  const show = (from: number, to: number, take: Take, skip = 0) => { shots.push({ from, to, take, skip, rate: Math.min(1, (secs(take) - skip - 5) / (to - from + FADE)) }); used.add(take); n++ }
  /** the first of these that was not shown yet */
  const fresh = (...wishes: (readonly Take[])[]) => [...wishes, order].flat().find((x) => !used.has(x))
  /** a long song shows every picture. Then the music goes back to one, and sees how it went on: seconds nobody has seen */
  const rest = () => {
    const seen = new Map<Take, number>()
    for (const x of shots) seen.set(x.take, Math.max(seen.get(x.take) ?? 0, x.skip + (x.to - x.from + FADE) * x.rate))
    return [...seen].map(([take, skip]) => ({ take, skip, long: (secs(take) - skip - FADE) / SLOW - 10 })).filter((x) => x.take !== LAST).sort((a, b) => b.long - a.long)[0]
  }

  // 1. the lines: they choose first
  const cues: Cue[] = []
  const gaps: { from: number; to: number; kind: 'gap' | 'after' }[] = []
  /** pictures for [from, to]: one, or more when one clip is too short for it */
  const fill = (from: number, to: number, wish: readonly Take[], spare: readonly Take[]) => {
    for (let at = from; at < to - 1;) {
      const t = fresh(wish, spare)
      const old = t ? undefined : rest()
      const long = t ? lengthOf(t) : old!.long
      const left = to - at
      const end = left <= long ? to : left < long + SHORT ? at + Math.min(long, left / 2) : at + long
      if (t) show(at, end, t)
      else if (old!.long > 1500) show(at, end, old!.take, old!.skip)
      else { shots.push({ from: at, to, take: END, skip: 0, rate: 0.02 }); return } // nothing is left (a song far longer than this one): the dark holds
      at = end
    }
  }
  for (let i = 0; i < said.length;) {
    let j = i
    while (j + 1 < said.length && !said[j].alone && !said[j + 1].final && (SAME[said[i].theme]?.includes(said[j + 1].theme) || said[j].to - said[i].from < SHORT) && said[j + 1].to - said[i].from < 9000) j++
    const group = said.slice(i, j + 1)
    const wish = group.map((x) => PICTURES[x.theme] as Take[])
    // a line that is two thoughts in one shows both, one after the other
    if (group[0].theme === 'you') wish.push(PICTURES.me)
    const at = Math.max(0, group[0].from)
    const to = group[group.length - 1].to
    const mark = shots.length
    if (group[0].final) { show(at, Math.min(to, at + lengthOf(LAST)), LAST); if (to - at > lengthOf(LAST)) last = at + lengthOf(LAST) }
    // the refrain goes to and fro: where are you, where am I
    else fill(at, to, group[0].theme === 'you' && (n % 2 || group.length > 1) ? turn(PICTURES.you, PICTURES.me) : wish.flat(), DREAM)
    const mine = shots.slice(mark)
    for (const x of group) {
      const s = mine.find((q) => x.from < q.to - 1) ?? mine[mine.length - 1]
      // words leave with their picture when the next one has its people where the words are
      const cut = s.to < x.to - 1 && !x.final && s.to - x.from > 3000 && mine.some((q) => q.from >= s.to - 1 && q.from < x.to - 1 && CLIPS[q.take].free !== CLIPS[s.take].free)
      cues.push({ from: x.from, to: x.final && last ? last : cut ? s.to : x.to, line: lines.indexOf(x.l), theme: x.theme, words: x.final ? 'light' : WORDS[x.theme] ?? 'line', free: CLIPS[s.take].free, take: s.take })
    }
    if (group[group.length - 1].alone && said[j + 1]) gaps.push({ from: to, to: said[j + 1].from, kind: 'gap' })
    i = j + 1
  }
  // 2. the opening: quiet clouds, a post with the two of them in it, the title
  const opens = first > 7000
  const quiet = opens ? Math.min(7000, first * 0.3) : 0
  const over = quiet + (secs('worlds') - FADE) / SLOW - 10
  const titleEnd = opens ? (first < over ? first : Math.min(first - 4000, over)) : 0
  const span = titleEnd - quiet
  const dive = quiet + span * 0.57
  const early: Shot[] = opens ? [{ from: 0, to: quiet, take: 'sky', skip: 0, rate: Math.min(1, (secs('sky') - 60) / dive) }, { from: quiet, to: titleEnd, take: 'worlds', skip: 0, rate: Math.min(1, (secs('worlds') - 5) / (titleEnd - quiet + FADE)) }] : []
  if (!opens) used.delete('worlds')
  // 3. music alone, from what is left
  const spoken = new Set(said.map((x) => x.theme))
  if (opens && first - titleEnd > 1) fill(titleEnd, first, OPENING, DREAM)
  else if (!opens && first > 0) fill(0, first, ['worlds'], OPENING)
  const long = gaps.reduce((b, g) => (g.to - g.from > b ? g.to - g.from : b), 0)
  for (const g of gaps) even(g.from, g.to, !spoken.has('poison') && g.to - g.from === long ? VERDICT : [])
  function even(from: number, to: number, wish: Take[], spare = DREAM) {
    const k = Math.max(1, Math.ceil((to - from) / 8600))
    for (let i = 0; i < k; i++) fill(from + ((to - from) * i) / k, from + ((to - from) * (i + 1)) / k, wish, spare)
  }
  last ||= cues.length ? cues[cues.length - 1].to : first
  const stop = Math.max(last, duration - 9500)
  if (!main.length) { even(first, Math.max(first + 60_000, stop), [...PICTURES.far, ...PICTURES.you, ...VERDICT]); last = Math.max(first + 60_000, stop) }
  else if (stop - last > 3000) { even(last, stop, AFTER); last = stop }
  const all = [...early, ...shots].sort((a, b) => a.from - b.from)
  if (all[0]) all[0].from = -Infinity
  all.push({ from: last, to: Infinity, take: END, skip: 0, rate: 1 })
  return { quiet, post: quiet + span * 0.4, dive, titleEnd, first, shots: all, cues, last }
}
/** a, b, a, b ... */
function turn<T>(a: readonly T[], b: readonly T[]): T[] { return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter((x): x is T => x !== undefined) }

/** the words' own opacity in a line: in with the voice, out before the next picture */
export const lineOut = (t: number, to: number, ms = 420) => 1 - smooth((t - (to - ms)) / ms)
/** how long a line takes to go: a short one goes quickly, so that its last word can still be read */
export const outOf = (c: Pick<Cue, 'from' | 'to'>) => (c.to - c.from < 2200 ? 220 : 420)
/** the words of a line in time to be read. Times the lyrics give stay as they are, guessed ones are drawn together. */
export function wordsIn(l: Line, c: Pick<Cue, 'from' | 'to'>): Sung[] {
  const ws = sungWords(l)
  const n = ws.length - 1
  if (l.words.length || n < 1) return ws
  const step = (ws[n].start - ws[0].start) / n
  const fits = (c.to - outOf(c) - 1150 - ws[0].start) / n // 420 to come in, 730 to stand
  return ws.map((w, i) => ({ ...w, start: ws[0].start + i * Math.min(step, Math.max(90, fits)) }))
}
