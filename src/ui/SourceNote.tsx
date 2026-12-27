import { AnimatePresence } from 'motion/react'
import Notice from './Notice'
import { useHeld } from './useHeld'

/** What the music source has to say over a song ("You are offline"), in the notices column. */
export default function SourceNote({ text, reduced }: { text: string | null; reduced: boolean }) {
  const [note, settled] = useHeld(text, (t) => t)
  return <AnimatePresence>{note && <Notice key="note" className="notice" role="status" reduced={reduced} onSettled={settled}>{note}</Notice>}</AnimatePresence>
}
