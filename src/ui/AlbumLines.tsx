import { AnimatePresence, motion } from 'motion/react'
import { useLayoutEffect, useRef } from 'react'
import { wordProgress } from '@/core/lyrics/lrc'
import type { Line } from '@/core/lyrics/types'
import { useActiveIndex, useFrame } from '@/styles/shared'

const RTL = /[\u0590-\u08ff]/

/**
 * The album view's words: the line being sung fills word by word, the next one waits under it. The block is always as
 * tall as two rows and the next line, so the cover never moves; a line too long for two rows is set smaller.
 */
export default function AlbumLines({ lines, reduced }: { lines: Line[]; reduced: boolean }) {
  const active = useActiveIndex(lines)
  const line = lines[active], next = lines[active + 1]
  const y = reduced ? 0 : 10
  return (
    <div className="av-lyric">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={active} className="av-pair" initial={{ opacity: 0, y }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -y }} transition={{ duration: reduced ? 0.15 : 0.38, ease: [0.22, 1, 0.36, 1] }}>
          {line && <Sung line={line} />}
          {next && <p className="av-next" dir="auto">{next.text}</p>}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

function Sung({ line }: { line: Line }) {
  const el = useRef<HTMLParagraphElement>(null)
  // a line without word times fills as one piece
  const words = line.words?.length ? line.words : [{ text: line.text, start: line.start, end: line.end }]

  useLayoutEffect(() => {
    const p = el.current
    if (!p) return
    const fit = () => {
      for (const k of [1, 0.9, 0.8, 0.7, 0.6]) {
        p.style.setProperty('--fit', String(k))
        if (p.offsetHeight <= parseFloat(getComputedStyle(p).lineHeight) * 2 + 2) return
      }
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [line])

  const fill = (t: number) => {
    const spans = el.current?.children
    if (!spans) return
    words.forEach((w, i) => {
      const s = spans[i] as HTMLElement | undefined, v = wordProgress(w, t).toFixed(3)
      if (s && s.style.getPropertyValue('--p') !== v) s.style.setProperty('--p', v)
    })
  }
  useFrame(fill)

  return (
    <p ref={el} className="av-line" dir="auto">
      {words.map((w, i) => <span key={i} className={`av-w ${RTL.test(w.text) ? 'rtl' : ''}`}>{w.text}{w.sp === false || i === words.length - 1 ? '' : ' '}</span>)}
    </p>
  )
}
