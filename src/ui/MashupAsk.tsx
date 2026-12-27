import { AnimatePresence } from 'motion/react'
import { answerMashup, usePlayer } from '@/ui/search/player'
import './toast.css'
import Notice from './Notice'

/**
 * "There's a mashup of this song. Play it now?" It drops from the top bar like the other notices.
 * It never says which song the mashup brings in. No answer within the wait means no.
 */
export default function MashupAsk({ reduced }: { reduced: boolean }) {
  const ask = usePlayer((s) => s.mashAsk)
  return (
    <div className="toast-slot">
      <AnimatePresence mode="popLayout">
        {ask && (
          <Notice
            key={ask.for}
            className="toast mash-ask"
            role="group"
            aria-label="Mashup"
            reduced={reduced} big
          >
            <span role="status">There's a mashup of this song. Play it now?</span>
            <button className="mash-yes" onClick={() => answerMashup(true)}>Yes</button>
            <button className="mash-no" onClick={() => answerMashup(false)}>No</button>
          </Notice>
        )}
      </AnimatePresence>
    </div>
  )
}
