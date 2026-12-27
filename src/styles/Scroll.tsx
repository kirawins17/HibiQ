import { animate, motion, useMotionValue } from 'motion/react'
import { useLayoutEffect, useRef } from 'react'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'

/**
 * Blurred stacked scroll: the whole lyric sheet on a tilted plane, like credits on glass. Focus
 * falls off with distance (blur, fade, scale) so only the sung line is sharp.
 */
export default function Scroll({ lyrics, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const listRef = useRef<HTMLDivElement>(null)
  const y = useMotionValue(0)

  useLayoutEffect(() => {
    const el = listRef.current?.children[Math.max(0, active)] as HTMLElement | undefined
    if (!el) return
    const target = -(el.offsetTop + el.offsetHeight / 2)
    if (reduced) y.set(target)
    else animate(y, target, { duration: 0.9 * settings.motion ** -1, ease: [0.22, 1, 0.36, 1] })
  }, [active, reduced, settings.motion, settings.size, y])

  useFrame((t) => {
    const el = listRef.current?.children[active] as HTMLElement | undefined
    const l = lines[active]
    if (!el || !l) return
    const ws = el.querySelectorAll<HTMLElement>('.sw')
    l.words.forEach((w, j) => ws[j]?.classList.toggle('on', t >= w.start))
  })

  const blurK = settings.blur * 3.2
  const range = Math.max(2, settings.lines)
  return (
    <div className="scroll" style={baseVars(settings, palette)}>
      <div className={`scroll-plane ${reduced ? 'flat' : ''}`}>
        <motion.div ref={listRef} className="scroll-list" style={{ y }}>
          {lines.map((l) => {
            const d = l.index - active
            const ad = Math.abs(d)
            return (
              <p
                key={l.index}
                dir="auto"
                className={`scroll-line ${d === 0 ? 'active' : ''}`}
                style={{
                  opacity: d === 0 ? 1 : ad > range ? 0 : Math.max(0.08, 0.55 - ad * (0.5 / range)),
                  filter: d === 0 || reduced ? 'none' : `blur(${Math.min(10, ad * blurK).toFixed(1)}px)`,
                  transform: `scale(${d === 0 ? 1 : Math.max(0.78, 0.94 - ad * 0.025)})`,
                }}
              >
                {ad > range + 1
                  ? l.text
                  : l.words.map((w, j) => (
                      <span key={j} className={`sw ${d < 0 ? 'on' : ''}`}>{w.text}{w.sp === false ? '' : ' '}</span>
                    ))}
              </p>
            )
          })}
        </motion.div>
      </div>
    </div>
  )
}
