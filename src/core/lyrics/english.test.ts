import { afterEach, describe, expect, it, vi } from 'vitest'
import { inEnglish, judgeSecond, planEnglish, songLang, soundsLike, spreadWords, withEnglish } from './english'
import { lyricsFromLrc } from './lrc'
import { readAnswer, translateLines, TranslateError } from './translate'

const store = vi.hoisted(() => new Map<string, unknown>())
vi.mock('idb-keyval', () => ({
  set: async (k: string, v: unknown) => void store.set(k, v),
  getMany: async (ks: string[]) => ks.map((k) => store.get(k)),
  entries: async () => [...store],
  delMany: async (ks: string[]) => ks.forEach((k) => store.delete(k)),
}))

const lrc = (rows: [string, ...string[]][]) => rows.flatMap((r, i) => r.map((t) => `[00:${String(i * 4 + 1).padStart(2, '0')}.00]${t}`)).join('\n')
// made-up lines, the way uploads carry them: the script, then Hinglish, then (sometimes) English
const HINDI: [string, string, string][] = [
  ['रात की गली में रोशनी है', 'raat ki gali mein roshni hai', 'There is light in the street at night'],
  ['तेरे साथ चलना है मुझे', 'tere saath chalna hai mujhe', 'I want to walk with you'],
  ['बारिश में भीगते रहे हम', 'baarish mein bheegte rahe hum', 'We kept getting wet in the rain'],
  ['दिल ने कहा रुक जा', 'dil ne kaha ruk ja', 'The heart said stop'],
]

describe('telling a pronunciation from a translation', () => {
  it('knows Hinglish is how the line sounds, not what it means', () => {
    expect(judgeSecond(HINDI.map(([text, second]) => ({ text, second })))).toBe('letters')
    expect(judgeSecond(HINDI.map(([text, , second]) => ({ text, second })))).toBe('translation')
    expect(soundsLike('teri galiyon mein', 'teree galiyon men')).toBeGreaterThan(0.8)
  })
  it('keeps the two apart when a file has both', () => {
    const p = planEnglish(lyricsFromLrc(lrc(HINDI), 'local', 30_000))
    expect(p.lang).toBe('hi')
    expect(p.own).toEqual(HINDI.map((r) => r[2]))
    expect(p.need.some(Boolean)).toBe(false)
    expect(p.base.lines[3].letters).toBeTruthy()
    expect(p.base.lines.every((l) => l.translation === undefined)).toBe(true)
  })
  it('still asks for a translation when the file only has Hinglish', () => {
    const p = planEnglish(lyricsFromLrc(lrc(HINDI.map(([a, b]) => [a, b])), 'local', 30_000))
    expect(p.own.every((x) => x === null)).toBe(true)
    expect(p.need.every(Boolean)).toBe(true)
  })
  it('uses the file\'s pronunciation for kanji, which cannot be worked out here', () => {
    const rows: [string, string][] = [['夜の街', 'yoru no machi'], ['雨の音', 'ame no oto'], ['君の声', 'kimi no koe'], ['朝の光', 'asa no hikari']]
    const p = planEnglish(lyricsFromLrc(lrc(rows), 'local', 30_000))
    expect(p.lang).toBe('ja')
    expect(p.base.lines[0].letters).toBe('yoru no machi')
  })
  it('names the language by script, and makes no guess for Latin letters', () => {
    expect(songLang([{ text: '夜空' }, { text: 'きみの声' }, { text: '星空' }])).toBe('ja')
    expect(songLang([{ text: 'Baby tonight' }, { text: '너의 목소리' }])).toBe('ko')
    expect(songLang([{ text: 'me gusta la noche' }])).toBeNull()
  })
  it('leaves an English song alone, the very same object', () => {
    const l = lyricsFromLrc(lrc([['Hello there'], ['Good night']]), 'local', 20_000)
    expect(planEnglish(l).base).toBe(l)
  })
})

describe('English on the original timing', () => {
  const base = planEnglish(lyricsFromLrc(lrc(HINDI.map(([a]) => [a])), 'local', 30_000)).base
  const english = HINDI.map((r) => r[2])
  it('keeps every line start and end, and shares the sung time between the new words', () => {
    const e = inEnglish(base, english)
    e.lines.forEach((l, i) => {
      const o = base.lines[i]
      expect([l.start, l.end, l.index]).toEqual([o.start, o.end, o.index])
      expect(l.text).toBe(english[i])
      expect(l.words.map((w) => w.text).join(' ')).toBe(english[i])
      expect(l.words[0].start).toBe(o.words[0].start)
      expect(l.words.at(-1)!.end).toBe(o.words.at(-1)!.end)
      for (let j = 1; j < l.words.length; j++) expect(l.words[j].start).toBeGreaterThanOrEqual(l.words[j - 1].end)
    })
  })
  it('a word-timed song becomes line-timed, since a translation has no word times', () => {
    expect(inEnglish({ ...base, timing: 'word' }, english).timing).toBe('line')
  })
  it('a line without English stays as it was sung', () => {
    const e = inEnglish(base, [english[0], null, null, null])
    expect(e.lines[1]).toBe(base.lines[1])
    expect(inEnglish(base, [null, null, null, null])).toBe(base)
    expect(withEnglish(base, english).lines[0]).toMatchObject({ text: HINDI[0][0], translation: english[0] })
  })
  it('one word takes the whole time', () => expect(spreadWords('Stay', 1000, 3000)).toMatchObject([{ text: 'Stay', start: 1000, end: 3000 }]))
})

describe('MyMemory', () => {
  afterEach(() => { vi.unstubAllGlobals(); store.clear() })
  const ok = (t: string, matches: object[] = []) => ({ responseData: { translatedText: t }, responseStatus: 200, quotaFinished: false, matches })
  it('takes the machine translation of the line over a near match from its memory', () => {
    expect(readAnswer(ok('love u neha', [{ translation: 'love u neha', 'created-by': 'MateCat' }, { translation: 'I&#39;ll love you &amp; you', 'created-by': 'MT!' }]), 'x')).toBe("I'll love you & you")
  })
  it('treats an echo or question marks as no translation', () => {
    expect(readAnswer(ok('너를'), '너를')).toBeNull()
    expect(readAnswer(ok('?? ???'), '너를')).toBeNull()
    expect(readAnswer({ responseStatus: '403', responseData: { translatedText: 'INVALID' } }, 'x')).toBeNull()
  })
  it('recognises the daily limit in each way it is told', () => {
    expect(() => readAnswer({ ...ok(''), quotaFinished: true }, 'x')).toThrow(TranslateError)
    expect(() => readAnswer(ok('MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.'), 'x')).toThrow('limit')
  })
  it('sends one line at a time, each line once, and only the line and the language', async () => {
    const calls: string[] = []
    let open = 0, most = 0
    vi.stubGlobal('fetch', async (u: string, o: RequestInit) => {
      calls.push(u); most = Math.max(most, ++open)
      expect(o).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
      await Promise.resolve(); open--
      return { status: 200, json: async () => ok(`E${calls.length}`) }
    })
    const got: string[] = []
    const missing = await translateLines({ lang: 'ko', texts: ['하나', '둘', '하나'], signal: new AbortController().signal, onLine: (t, e) => got.push(`${t}=${e}`) })
    expect(got).toEqual(['하나=E1', '둘=E2'])
    expect(missing).toEqual([])
    expect(most).toBe(1)
    for (const c of calls) expect([...new URL(c).searchParams.keys()]).toEqual(['q', 'langpair'])
  })
  it('uses the translator on this PC when it has the language, and then sends nothing', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('Translator', { availability: async () => 'available', create: async () => ({ translate: async (t: string) => `en:${t}` }) })
    const got: string[] = []
    await translateLines({ lang: 'ko', texts: ['하나'], signal: new AbortController().signal, onLine: (_t, e, via) => got.push(`${e} ${via}`) })
    expect(got).toEqual(['en:하나 device'])
    expect(fetch).not.toHaveBeenCalled()
  })
  it('does not wait for a translator on this PC that never answers', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('Translator', { availability: () => new Promise(() => {}), create: async () => null })
    vi.stubGlobal('fetch', async () => ({ status: 200, json: async () => ok('One') }))
    const got: string[] = []
    const done = translateLines({ lang: 'ko', texts: ['하나'], signal: new AbortController().signal, onLine: (_t, e) => got.push(e) })
    await vi.advanceTimersByTimeAsync(2000)
    await done
    vi.useRealTimers()
    expect(got).toEqual(['One'])
  })
  it('says offline when the request cannot leave', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch') })
    await expect(translateLines({ lang: 'ko', texts: ['하나'], signal: new AbortController().signal, onLine: () => {} })).rejects.toThrow('offline')
  })
})
