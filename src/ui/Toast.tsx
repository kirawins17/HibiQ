import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Heart, HeartBreak } from '@phosphor-icons/react'
import { reading, settled, useToast } from '@/state/toast'
import Notice from './Notice'
import './toast.css'

/** The pop-up under the top bar: drops out of the nav pill, carries the cover for likes, leaves once it has been read. */
export default function Toast({ reduced }: { reduced: boolean }) {
  const t = useToast((s) => s.toast)
  const slot = useRef<HTMLDivElement>(null)
  // resting the pointer on it keeps it; it is watched from outside, so it never takes a click from what is under it
  useEffect(() => {
    if (t?.id === undefined) return
    let at = [-1, -1]
    const move = (e: PointerEvent) => void (at = [e.clientX, e.clientY])
    addEventListener('pointermove', move, { passive: true })
    reading.now = () => {
      const r = slot.current?.lastElementChild?.getBoundingClientRect()
      return !!r && at[0] >= r.left && at[0] <= r.right && at[1] >= r.top && at[1] <= r.bottom
    }
    return () => { removeEventListener('pointermove', move); reading.now = () => false }
  }, [t?.id])
  return (
    <div ref={slot} className="toast-slot" role="status" aria-live="polite">
      <AnimatePresence mode="popLayout">
        {t && (
          <Notice
            key={t.id}
            className={`toast ${t.art ? 'with-art' : ''}`}
            reduced={reduced}
            onSettled={settled}
          >
            {t.art && <img src={t.art} alt="" />}
            <span>{t.text}</span>
            {t.icon && (
              <motion.i key={t.icon} className={t.icon} initial={reduced ? false : { scale: 0, rotate: -24 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 520, damping: 14, delay: 0.1 }}>
                {t.icon === 'heart' ? <Heart size={17} weight="fill" /> : <HeartBreak size={17} weight="bold" />}
              </motion.i>
            )}
          </Notice>
        )}
      </AnimatePresence>
    </div>
  )
}
