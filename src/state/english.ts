import { useEffect, useMemo, useRef } from 'react'
import { create } from 'zustand'
import { clock } from '@/core/clock'
import { inEnglish, planEnglish, withEnglish, type LyricLang } from '@/core/lyrics/english'
import { lineAt } from '@/core/lyrics/lrc'
import { savedEnglish, translateLines, TranslateError, type Stop, type Via } from '@/core/lyrics/translate'
import type { Lyrics } from '@/core/lyrics/types'

/** Where the English for the song on screen stands. The menu reads this; `useShownLyrics` fills it. */
interface EnglishState {
  /** off: not asked for. none: the song is in Latin letters. loading, done, and the reasons it stopped. */
  status: 'off' | 'none' | 'loading' | 'done' | Stop
  lang: string | null
  /** lines that have English, and lines that need it */
  have: number
  total: number
  /** where the lines came from: the lyrics file, saved answers, this PC or MyMemory */
  via: (Via | 'lyrics')[]
  attempt: number
  retry: () => void
}
const OFF = { status: 'off', lang: null, have: 0, total: 0, via: [] } satisfies Partial<EnglishState>
export const useEnglish = create<EnglishState>((set) => ({ ...OFF, attempt: 0, retry: () => set((s) => ({ attempt: s.attempt + 1 })) }))

/** a song skipped within this time is never sent anywhere */
const SETTLE_MS = 1500

/**
 * The lyrics as the stage should show them. `base` is the original with its pronunciation filled in;
 * `shown` is what styles draw; `english` is one entry per line for the caption.
 *
 * English only swaps in once, when the whole song has settled: styles lay a song out when it changes,
 * and a new object per arriving line would restart them every few hundred ms. Until then the original
 * stays up, with each English line under it as it comes.
 */
export function useShownLyrics(lyrics: Lyrics | null, mode: LyricLang, inline: boolean, notify: (m: string) => void) {
  const plan = useMemo(() => (lyrics ? planEnglish(lyrics) : null), [lyrics])
  const attempt = useEnglish((s) => s.attempt)
  const found = useFound((s) => (s.plan === plan ? s.lines : null))
  const settled = useFound((s) => s.plan === plan && s.settled)
  const tell = useRef(notify)
  useEffect(() => { tell.current = notify }, [notify])

  useEffect(() => {
    const put = useEnglish.setState
    if (!plan || mode === 'original') return put(OFF)
    const { lines } = plan.base
    const want = [...new Set(lines.flatMap((l, i) => (plan.need[i] ? [l.text] : [])))]
    const own = plan.own.filter(Boolean).length
    const total = own + plan.need.filter(Boolean).length
    if (!total) return put({ ...OFF, status: 'none' })
    const got = new Map<string, string>()
    const via = new Set<Via | 'lyrics'>(own ? ['lyrics'] : [])
    const publish = (status: EnglishState['status']) => {
      const all = lines.map((l, i) => plan.own[i] ?? (plan.need[i] ? got.get(l.text) ?? null : null))
      useFound.setState({ plan, lines: all, settled: status !== 'loading' })
      put({ status, lang: plan.lang, have: all.filter(Boolean).length, total, via: [...via] })
    }
    if (!want.length) return publish('done')
    const stop = new AbortController()
    publish('loading')
    void (async () => {
      const lang = plan.lang!
      for (const [t, e] of await savedEnglish(lang, want)) { got.set(t, e); via.add('saved') }
      if (stop.signal.aborted) return
      const left = want.filter((t) => !got.has(t))
      if (!left.length) return publish('done')
      publish('loading')
      await new Promise((r) => setTimeout(r, SETTLE_MS))
      if (stop.signal.aborted) return
      // start from the line being sung, then wrap round to what has already gone by
      const now = lines.slice(Math.max(0, lineAt(lines, clock.now()))).map((l) => l.text)
      const order = [...new Set([...now, ...left])].filter((t) => left.includes(t))
      try {
        await translateLines({ lang, texts: order, signal: stop.signal, onLine: (t, e, v) => { got.set(t, e); via.add(v); publish('loading') } })
        if (!stop.signal.aborted) publish('done')
      } catch (e) {
        if (stop.signal.aborted) return
        const why = e instanceof TranslateError ? e.why : 'failed'
        publish(why)
        tell.current(STOPPED[why])
      }
    })()
    return () => stop.abort()
  }, [plan, mode, attempt])

  return useMemo(() => {
    if (!plan) return null
    const english = mode === 'original' ? null : found ?? plan.own
    const ready = settled || !plan.need.some(Boolean)
    const swapped = mode === 'english' && ready && !!english?.some(Boolean)
    const shown = !english ? plan.base : swapped ? inEnglish(plan.base, english) : inline ? withEnglish(plan.base, english) : plan.base
    return { shown, english: swapped ? null : english, swapped }
  }, [plan, mode, found, settled, inline])
}

/** the lines themselves, apart from the menu's summary so the menu does not redraw for each one */
const useFound = create<{ plan: object | null; lines: (string | null)[]; settled: boolean }>(() => ({ plan: null, lines: [], settled: false }))

/** said once on the stage when it stops; the menu keeps the longer version */
const STOPPED: Record<Stop, string> = {
  limit: 'English lyrics stopped: the free daily limit is used up. Showing the original.',
  offline: 'English lyrics need the internet. Showing the original.',
  failed: 'The translation service did not answer. Showing the original.',
}
