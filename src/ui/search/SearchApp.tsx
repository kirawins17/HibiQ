import { memo, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import SearchSheet from './SearchSheet'
import { useIntents } from '@/state/intents'
import QueueSheet from './NowPlaying'
import YtTile from './YtTile'
import './search.css'
import './tile.css'

/** Mounted once in App: the search sheet (opened from the dock's Search, the palette or /) and the queue sheet. Ctrl K is the command palette. */
function SearchApp({ reduced }: { reduced: boolean }) {
  const [open, setOpen] = useState(false)
  // other parts of HibiQ (the command palette) can open search, with a query
  const asked = useIntents((s) => s.search)
  const [seed, setSeed] = useState({ q: '', n: 0 })
  useEffect(() => {
    if (!asked) return
    setSeed({ q: asked.q, n: asked.n })
    setOpen(true)
    useIntents.setState({ search: null }) // used once; a later / opens empty
  }, [asked])
  useEffect(() => useIntents.setState({ searchOpen: open }), [open])
  const openEmpty = () => {
    setSeed((x) => ({ q: '', n: x.n + 1 }))
    setOpen(true)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
      // Ctrl K belongs to the command palette; '/' opens song search
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        openEmpty()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div key="sheet" className="sp-motion" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            <SearchSheet key={seed.n} initialQuery={seed.q} onClose={() => setOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>
      <QueueSheet reduced={reduced} />
      <YtTile reduced={reduced} />
    </>
  )
}

export default memo(SearchApp)
