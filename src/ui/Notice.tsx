import { motion, usePresence, type HTMLMotionProps } from 'motion/react'
import { useLayoutEffect, useRef, type Ref } from 'react'
import { dropIn } from './noticeMotion'
import { swallow } from './swallow'

/**
 * One notice under the top bar, inside an AnimatePresence: it drops out of the bar like a bead of water,
 * and when its time is over the menu bubble reaches out and swallows it (src/ui/swallow.ts).
 * `onSettled`: it has come to rest and can be read from now on.
 */
export default function Notice({ reduced, big, onSettled, ref, ...props }: { reduced: boolean; big?: boolean; onSettled?: () => void; ref?: Ref<HTMLDivElement> } & HTMLMotionProps<'div'>) {
  const [present, remove] = usePresence()
  const el = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => (present ? undefined : swallow(el.current!, reduced, remove)), [present]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <motion.div
      ref={(n) => {
        el.current = n
        if (typeof ref === 'function') ref(n)
        else if (ref) ref.current = n
      }}
      {...dropIn(reduced, big)}
      // two frames on, when that is on the screen too
      onAnimationComplete={() => requestAnimationFrame(() => requestAnimationFrame(() => el.current && present && onSettled?.()))}
      {...props}
    />
  )
}
