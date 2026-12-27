import { AnimatePresence, motion } from 'motion/react'
import { useLayoutEffect, useRef } from 'react'
import { foreign } from '@/core/lyrics/english'
import type { Lyrics } from '@/core/lyrics/types'
import { useEnglish } from '@/state/english'
import { useSettings, type StyleId } from '@/state/settings'
import { useActiveIndex } from '@/styles/shared'
import './romanised.css'

/** Styles that set the English line in their own layout (`line.translation`); the caption leaves it to them. */
export const OWN_ENGLISH: ReadonlySet<StyleId> = new Set<StyleId>(['caredit', 'karaoke', 'editorial'])
/** Styles that draw the pronunciation themselves too, so the caption has nothing left to say. */
const OWN_LETTERS: ReadonlySet<StyleId> = new Set<StyleId>(['caredit'])

const GAP = 14 // px between the caption and the bar

/**
 * Keeps the caption clear of whichever player is on screen, by measuring it: the bar, the hi-fi deck
 * and the resting circle all have their own size, and each changes with the window. Layout offsets, not the
 * bounding box, so the caption stays put while the bar slides away when idle.
 */
function useClearOfBar(ref: React.RefObject<HTMLElement | null>, player: string, rows: number) {
  useLayoutEffect(() => {
    const el = ref.current
    const bar = document.querySelector<HTMLElement>('.transport, .retro-deck, .circle-player')
    if (!rows || !el || !bar) return
    // styles leave this much more room over the bar, through the same --bar-safe they already use
    const stage = el.closest<HTMLElement>('.stage')
    stage?.style.setProperty('--cap-room', rows === 2 ? 'clamp(72px, 5.6vw, 132px)' : 'clamp(44px, 3.4vw, 80px)')
    const put = () => {
      const z = (bar as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom ?? 1 // big screens zoom the player
      el.style.setProperty('--cap-b', `${Math.max(0, window.innerHeight - bar.offsetTop * z) + GAP}px`)
    }
    put()
    const ro = new ResizeObserver(put)
    ro.observe(bar)
    ro.observe(document.documentElement)
    return () => { ro.disconnect(); stage?.style.removeProperty('--cap-room') }
  }, [ref, player, rows])
}

/**
 * The caption under the lyric, for songs in another language. Up to two rows, never mixed up:
 * how the line sounds in English letters (italic), and what it means in English (upright).
 */
export default function Romanised({ lyrics, english, reduced }: { lyrics: Lyrics; english: (string | null)[] | null; reduced: boolean }) {
  const active = useActiveIndex(lyrics.lines)
  const { style, romanize, player } = useSettings()
  const loading = useEnglish((s) => s.status === 'loading')
  const letters = romanize && !OWN_LETTERS.has(style) && lyrics.lines.some((l) => l.letters)
  const meaning = !!english && !OWN_ENGLISH.has(style) && (loading || english.some(Boolean))
  const on = letters || meaning
  const box = useRef<HTMLDivElement>(null)
  useClearOfBar(box, player, (letters ? 1 : 0) + (meaning ? 1 : 0))
  if (!on) return null
  const line = lyrics.lines[active]
  const sound = letters ? line?.letters : undefined
  const means = meaning ? english[active] ?? undefined : undefined
  // only while a line that needs English is being fetched, so it never shows on lines already in English
  const waiting = meaning && loading && !means && !!line && foreign(line.text)
  return (
    <div ref={box} className="romanised" data-style={style} aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        {(sound || means || waiting) && (
          <motion.div
            key={active}
            lang="en"
            className="cap"
            initial={{ opacity: 0, y: reduced ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : -6 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            {sound && <p className="cap-sound">{sound}</p>}
            {means ? <p className="cap-means">{means}</p> : waiting && <p className="cap-wait">Translating</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
