import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Pause, Play, X } from '@phosphor-icons/react'
import { closeEgg, matchEgg } from '@/core/eggs'
import type { Lyrics, Track } from '@/core/lyrics/types'
import { usePlayback } from '@/state/playback'

const Dooron = lazy(() => import('./Dooron'))
const WannaFilm = lazy(() => import('./WannaFilm'))
const AWAKE_MS = 2600

/**
 * A film over the whole window, whichever player and style are on. The song goes on in its own player; the film only
 * follows its clock. Moving the mouse brings up pause and close, Escape closes it.
 */
export default function Film({ egg, reduced, lite, onPlayPause }: { egg: 'do-i-wanna-know' | 'dooron-dooron'; reduced: boolean; lite: boolean; onPlayPause: () => void }) {
  const now = usePlayback((s) => s.track)
  const lz = usePlayback((s) => s.lyrics)
  const playing = usePlayback((s) => s.playing)
  // another song starts while this film fades: it keeps its own song and words to the end
  const kept = useRef<{ track: Track | null; lyrics: Lyrics | null }>({ track: null, lyrics: null })
  if (now && matchEgg(now.title, now.artist, now.artists) === egg) kept.current = { track: now, lyrics: lz.status === 'ready' ? lz.lyrics : null }
  const { track, lyrics } = kept.current
  const [awake, setAwake] = useState(false)
  const timer = useRef(0)
  const wake = () => {
    setAwake(true)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setAwake(false), AWAKE_MS)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && closeEgg()
    addEventListener('keydown', key)
    return () => { removeEventListener('keydown', key); clearTimeout(timer.current) }
  }, [])
  if (!track) return null
  return (
    <motion.div className="egg-film" data-film={egg} data-awake={awake || undefined} role="group" aria-label={`Film for ${track.title}`} onPointerMove={wake}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0.15 : 0.8 }}>
      <Suspense fallback={null}>
        {egg === 'dooron-dooron' ? <Dooron lyrics={lyrics} track={track} reduced={reduced} lite={lite} /> : <WannaFilm lyrics={lyrics} track={track} reduced={reduced} lite={lite} />}
      </Suspense>
      <div className="film-keys">
        <button onClick={onPlayPause} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={20} weight="fill" /> : <Play size={20} weight="fill" />}</button>
        <button onClick={closeEgg} aria-label="Close the film"><X size={18} weight="bold" /></button>
      </div>
    </motion.div>
  )
}
