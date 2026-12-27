import { AnimatePresence, motion } from 'motion/react'
import { useRef } from 'react'
import { analyze } from '@/core/lyrics/analysis'
import { trackCredits } from '@/core/meta'
import { useScreen } from '@/core/screen'
import { baseVars, useActiveIndex, useFit, useFrame, type StyleProps } from './shared'

const LAYOUTS = ['left', 'stack', 'number', 'quote'] as const

/**
 * Poster: each line is set as a new still poster. The composition changes with the song's
 * sections (left-set editorial, a justified word stack, a giant line number, a centred quote), so
 * the screen re-composes rather than scrolls. Words warm from dim to full as they are sung and a
 * hairline measures the line.
 */
export default function Editorial({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const cues = analyze(lyrics)
  const rule = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)

  useFrame((t) => {
    const l = lines[active]
    if (!l) return
    const p = Math.min(1, Math.max(0, (t - l.start) / Math.max(1, (l.words.at(-1)?.end ?? l.end) - l.start)))
    if (rule.current) rule.current.style.transform = `scaleX(${p.toFixed(4)})`
    const ws = body.current?.querySelectorAll<HTMLElement>(`[data-line="${active}"] .ew`)
    l.words.forEach((w, j) => ws?.[j]?.classList.toggle('on', t >= w.start))
  })

  const line = active >= 0 ? lines[active] : null
  // layout changes per section, so a verse keeps its look and the chorus gets another
  let section = 0
  for (let i = 0; i <= active; i++) if (cues[i]?.sectionStart) section++
  const layout = settings.align === 'center' ? 'quote' : LAYOUTS[section % LAYOUTS.length]
  const n = (x: number) => String(x).padStart(2, '0')
  const hero = line ? cues[active]?.hero : -1

  // a long line, or a large Size, is set smaller rather than cut off at the top and the foot
  const { w: W, h: H } = useScreen()
  useFit(() => body.current?.querySelector<HTMLElement>(`[data-line="${active}"]`), (p) => {
    const box = root.current!, cs = getComputedStyle(box)
    const others = [...box.children].reduce((a, c) => a + (c as HTMLElement).offsetHeight, 0) - p.offsetHeight
    return box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 2 * (parseFloat(cs.rowGap) || 0) - others
  }, [active, layout, settings.size, settings.font, W, H])

  return (
    <div ref={root} className={`editorial poster-${layout}`} style={baseVars(settings, palette)}>
      <div className="editorial-meta">
        <span className="editorial-count">{line ? n(line.index + 1) : '00'}<span> / {n(lines.length)}</span></span>
        <span className="editorial-track"><em>{track.title}</em> · {trackCredits(track)}</span>
      </div>
      <div ref={body} className="editorial-body">
        {layout === 'number' && line && <span className="poster-num" aria-hidden="true">{n(line.index + 1)}</span>}
        <AnimatePresence mode="popLayout" initial={false}>
          {line && (
            <motion.p
              key={line.index}
              data-line={line.index}
              dir="auto"
              className={`editorial-line ${line.kind === 'backing' ? 'backing' : ''}`}
              initial={reduced ? { opacity: 0 } : { clipPath: 'inset(-40% 100% -40% 0)', opacity: 1 }}
              animate={reduced ? { opacity: 1 } : { clipPath: 'inset(-40% 0% -40% 0)', opacity: 1 }}
              // the old line is gone before the new one's wipe has uncovered much of it, so two lines
              // never print on the same spot (popLayout leaves both in place during the change)
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: '-0.15em', transition: { duration: 0.2, ease: 'easeOut' } }}
              transition={{ duration: reduced ? 0.15 : 0.7 * settings.motion ** -1, ease: [0.65, 0, 0.35, 1] }}
            >
              {line.words.map((w, j) => (
                <span key={j} className={`ew ${j === hero ? 'hero' : ''}`}>{w.text}{w.sp === false ? '' : ' '}</span>
              ))}
            </motion.p>
          )}
        </AnimatePresence>
        {line?.translation && <p className="editorial-trans">{line.translation}</p>}
        <div className="editorial-rule"><div ref={rule} /></div>
      </div>
      <p className="editorial-next" aria-hidden="true">{lines[active + 1]?.text ?? ''}</p>
    </div>
  )
}
