import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Radio, SpeakerHigh, Stop, WarningCircle } from '@phosphor-icons/react'
import { radioOff, radioVolume, useRadio } from '@/core/radio'
import Notice from './Notice'

/**
 * The radio's island: a dark capsule that rises above the player when
 * local radio is on, the way an iPhone's Dynamic Island grows into a Live Activity. Hover or focus
 * it to expand into the station, a volume slider and a stop button. A web approximation of Apple's
 * look (spring morph + slide), not Apple's own component.
 */
export default function RadioIsland({ reduced }: { reduced: boolean }) {
  const { status, station, city, volume } = useRadio()
  const [open, setOpen] = useState(false)
  const live = status === 'playing'
  return (
    <AnimatePresence>
      {status !== 'off' && (
        <Notice
          key="island"
          className={`island ${open ? 'open' : ''}`}
          role="region"
          aria-label="Local radio"
          reduced={reduced}
          layout
          onPointerEnter={() => setOpen(true)}
          onPointerLeave={() => setOpen(false)}
          onFocus={() => setOpen(true)}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
        >
          <motion.div layout="position" className="island-row">
            <span className={`island-icon ${status}`}>
              {status === 'error' ? <WarningCircle size={16} weight="fill" /> : <Radio size={16} weight="fill" />}
            </span>
            <span className="island-text">
              <b>{status === 'error' ? 'Radio unavailable' : (station?.n ?? 'Local radio')}</b>
              {open && <small>{status === 'loading' ? `Tuning in · ${city}` : status === 'paused' ? `Paused with the song · ${city}` : city}</small>}
            </span>
            {live && (
              <span className="island-eq" aria-hidden="true">
                <i /><i /><i /><i />
              </span>
            )}
            <button className="island-stop" onClick={radioOff} aria-label="Turn local radio off" title="Turn local radio off">
              <Stop size={14} weight="fill" />
            </button>
          </motion.div>
          {open && status !== 'error' && (
            <motion.label className="island-vol" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
              <SpeakerHigh size={14} weight="fill" />
              <input type="range" min={0} max={1} step={0.02} value={volume} onChange={(e) => radioVolume(Number(e.target.value))} aria-label="Radio volume" />
            </motion.label>
          )}
        </Notice>
      )}
    </AnimatePresence>
  )
}
