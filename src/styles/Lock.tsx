import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { trackCredits } from '@/core/meta'
import { coverFallback } from '@/core/palette'
import { baseVars, useActiveIndex, type StyleProps } from './shared'

/**
 * Lock screen: the cover as a blurred wallpaper, a big clock and date, the sung line beneath,
 * and a now-playing card at the bottom (a homage to phone lock screens, no real branding).
 */
export default function Lock({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const active = useActiveIndex(lyrics.lines)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const iv = window.setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(iv)
  }, [])
  const line = lyrics.lines[active]
  const next = lyrics.lines[active + 1]
  const art = track.artUrl ?? coverFallback(palette, track.id)
  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '')
  const date = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <div className="lock" style={baseVars(settings, palette)}>
      <div className="lock-wall" style={{ backgroundImage: `url("${art}")` }} aria-hidden="true" />
      <div className="lock-top">
        <p className="lock-date">{date}</p>
        <p className="lock-time">{time}</p>
      </div>
      <div className="lock-lyric">
        <AnimatePresence mode="popLayout" initial={false}>
          {line && (
            <motion.p
              key={active}
              className="lock-line"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -16, filter: 'blur(8px)' }}
              transition={{ duration: 0.5 * settings.motion ** -1, ease: [0.22, 1, 0.36, 1] }}
            >
              {line.text}
            </motion.p>
          )}
        </AnimatePresence>
        <p className="lock-next">{next?.text ?? ''}</p>
      </div>
      <div className="lock-player glass">
        <img src={art} alt="" />
        <div>
          <p className="lock-title">{track.title}</p>
          <p className="lock-artist">{trackCredits(track)}</p>
        </div>
      </div>
    </div>
  )
}
