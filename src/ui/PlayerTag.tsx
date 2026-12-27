import { useSyncExternalStore } from 'react'
import { ArrowsClockwise, Check, WarningCircle } from '@phosphor-icons/react'
import { recheckPlayer, type PlayerCheck } from '@/core/session'
import { tagWords } from '@/core/whichPlayer'

type Phase = 'idle' | 'busy' | 'ok' | 'fail'

/* one shared state: the bar remounts when the source changes, and the answer must outlive that */
let now: { p: Phase; say: string } = { p: 'idle', say: '' }
let resetTimer = 0
const listeners = new Set<() => void>()
const put = (p: Phase, say = '') => {
  now = { p, say }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
const get = () => now

async function triggerPlayerCheck(): Promise<void> {
  if (now.p === 'busy') return
  clearTimeout(resetTimer)
  put('busy', 'Checking which player is playing')
  const r = await recheckPlayer().catch((): PlayerCheck => ({ moved: false, nothing: true, say: 'Could not check the players' }))
  put(r.nothing ? 'fail' : 'ok', r.say)
  resetTimer = window.setTimeout(() => put('idle'), 2600)
}

/**
 * The source tag beside the lyric tag ("Spotify", "YouTube"), with a refresh on top of it like the lyric
 * tag's: a press looks again at which player is playing and follows it (see recheckPlayer).
 */
export default function PlayerTag({ label }: { label: string }) {
  const { p, say } = useSyncExternalStore(subscribe, get, get)
  return (
    <>
      <button
        type="button"
        className={`tp-src pc-tag is-${p}`}
        aria-busy={p === 'busy'}
        aria-label={p === 'idle' ? `${label}. Check which player is playing` : say}
        title={p === 'idle' ? `${label}: check which player is playing` : say}
        onClick={() => void triggerPlayerCheck()}
      >
        <span className="pc-face" aria-hidden="true">
          {p === 'ok' ? <Check size={12} weight="bold" /> : p === 'fail' ? <WarningCircle size={12} weight="bold" /> : p === 'busy' ? <ArrowsClockwise className="rc-spin" size={12} weight="bold" /> : null}
          <span className="pc-t">{p === 'idle' ? label : p === 'busy' ? 'Checking' : tagWords(say)}</span>
        </span>
        {p === 'idle' && <span className="pc-over" aria-hidden="true"><ArrowsClockwise size={12} weight="bold" /> Refresh</span>}
        {p === 'idle' && <ArrowsClockwise className="pc-mini" size={12} weight="bold" aria-hidden="true" />}
      </button>
      <span className="sr-only" role="status">{p === 'idle' ? '' : say}</span>
    </>
  )
}
