import { AnimatePresence, motion } from 'motion/react'
import { useRef } from 'react'
import { levels } from '@/core/audio'
import { useScreen } from '@/core/screen'
import { baseVars, useActiveIndex, useFit, useFrame, type StyleProps } from './shared'

const ENTRIES = ['from-left', 'from-below', 'slam', 'tilt', 'from-right'] as const

/**
 * Classic kinetic (the original web version): each word lands on its own timing with a different
 * entrance, the longest word large and narrow, short words wide and small. Pulses with the beat.
 */
export default function ClassicKinetic({ lyrics, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const stage = useRef<HTMLDivElement>(null)
  const glow = useRef<HTMLElement>(null)

  useFrame((t) => {
    const s = stage.current
    if (!s) return
    const ws = s.querySelectorAll<HTMLElement>(`[data-line="${active}"] .kn`)
    lines[active]?.words.forEach((w, j) => ws[j]?.classList.toggle('on', t >= w.start - 40))
    s.style.transform = reduced ? '' : `scale(${1 + levels.beat * 0.035})`
    if (glow.current) glow.current.style.opacity = ((10 + (reduced ? 0 : levels.beat) * 25) / 35).toFixed(3)
  })

  const line = active >= 0 ? lines[active] : null
  const bare = (t: string) => t.replace(/[^\p{L}\p{N}]/gu, '').length
  const longest = line ? Math.max(...line.words.map((w) => bare(w.text))) : 0

  // a large Size is brought down until every row is in sight
  const { w: W, h: H } = useScreen()
  useFit(() => stage.current, (el) => { const cs = getComputedStyle(el.parentElement!); return el.parentElement!.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) }, [active, settings.size, settings.font, W, H])

  return (
    <div className="kinetic classic-k" style={baseVars(settings, palette)}>
      <div ref={stage} className="kinetic-stage">
        <i ref={glow} className="kinetic-glow" aria-hidden="true" />
        <AnimatePresence mode="popLayout">
          {line && (
            <motion.div
              key={line.index}
              data-line={line.index}
              dir="auto"
              className={`kinetic-line ${reduced ? 'reduced' : ''}`}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, filter: 'blur(10px)', transition: { duration: 0.22 * settings.motion ** -1 } }}
            >
              {line.words.map((w, j) => {
                const len = bare(w.text)
                const hero = len === longest && len >= 4
                const small = len <= 3
                return (
                  <span
                    key={j}
                    className={`kn ${w.sp === false ? 'tight' : ''} ${ENTRIES[(j + line.index) % ENTRIES.length]} ${hero ? 'hero' : ''} ${small ? 'small' : ''}`}
                    style={{ fontVariationSettings: `"wdth" ${hero ? 72 : small ? 125 : 100}` }}
                  >
                    {w.text}
                  </span>
                )
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
