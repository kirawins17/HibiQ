import { AnimatePresence } from 'motion/react'
import { usePlayer } from './search/player'
import Notice from './Notice'
import { useHeld } from './useHeld'
import './mixpill.css'

const BARS = [0.5, 0.9, 0.65, 1, 0.55]
/**
 * What DJMIZ is doing, under the top bar: a quiet line while it looks for a song, and the two
 * songs crossing over (covers sliding past each other) while both play. 3.12: a size up from the
 * other notices, it drops in with a looser spring, a light sweeps across it once, and its parts
 * arrive one after another (covers, words, meter). A short search or a short blend still stays up long
 * enough to read, unless another song came on meanwhile.
 */
export default function MixPill({ reduced }: { reduced: boolean }) {
  const active = usePlayer((s) => s.active)
  const blend = usePlayer((s) => s.blend)
  const on = usePlayer((s) => s.queue[s.index]?.qid)
  const news = active && (blend.phase === 'blending' || (blend.phase === 'finding' && !blend.to)) ? blend : null
  const [b, settled] = useHeld(news, (x) => x.phase + (x.to?.qid ?? ''), (x) => !active || (x !== news && !!x.to && x.to.qid !== on))
  return (
    <div className="mixpill-slot" role="status">
      <AnimatePresence mode="wait">
        {b && (
          <Notice
            key={b.phase + (b.to?.qid ?? '')}
            className={`mixpill ${b.phase}`}
            reduced={reduced} big onSettled={settled}
            style={{ '--fade': `${b.fade ?? 8000}ms` } as React.CSSProperties}
          >
            {b.phase === 'blending' && b.from && b.to ? (
              <>
                <span className="mixpill-art" aria-hidden="true"><img className="out" src={b.from.thumb} alt="" /><img className="in" src={b.to.thumb} alt="" /></span>
                <span className="mixpill-text">
                  <small>{b.matched && b.bpm ? `Mixing at ${Math.round(b.bpm[0])} BPM` : 'Mixing'}</small>
                  <b>{b.to.title}</b>
                </span>
                <span className="mixpill-wave" aria-hidden="true">{BARS.map((h, i) => <i key={i} style={{ '--h': h, '--i': i } as React.CSSProperties} />)}</span>
              </>
            ) : (
              <>
                <span className="mixpill-seek" aria-hidden="true"><i /><i /></span>
                <span className="mixpill-text"><b>Finding your next song</b></span>
              </>
            )}
          </Notice>
        )}
      </AnimatePresence>
    </div>
  )
}
