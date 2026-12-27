import { useId, useRef, useState, useSyncExternalStore } from 'react'
import { Popover } from 'radix-ui'
import { ArrowsClockwise, Check, ImageSquare, MusicNotes, WarningCircle, Waveform } from '@phosphor-icons/react'
import { recheckSong, type RecheckResult, type RecheckWhat } from '@/core/session'
import { usePlayback } from '@/state/playback'
import { gel } from './Liquid'
import './recheck.css'

export type RecheckPhase = 'idle' | 'busy' | 'ok' | 'partial' | 'fail'

/* one shared state, so the L shortcut and every mounted button show the same progress */
let phase: RecheckPhase = 'idle'
let asked: RecheckWhat = 'both'
let resetTimer = 0
const listeners = new Set<() => void>()
const setPhase = (p: RecheckPhase) => {
  phase = p
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
const getPhase = () => phase
const getAsked = () => asked

/** what a finished re-check means for the user; asking for one half is judged on that half alone */
export function phaseFor(r: RecheckResult, what: RecheckWhat = 'both'): RecheckPhase {
  if (r.skipped) return 'idle'
  if (what !== 'both') return r[what] ? 'ok' : 'fail'
  if (r.art && r.lyrics) return 'ok'
  return r.art || r.lyrics ? 'partial' : 'fail'
}

export const RECHECK_MESSAGE: Record<RecheckPhase, string> = {
  idle: 'Re-check cover and lyrics',
  busy: 'Checking cover and lyrics',
  ok: 'Cover and lyrics updated',
  partial: 'Updated what could be found',
  fail: 'Nothing new found for this song',
}

/**
 * Re-check the current song (the button and the L key both call this). Resolves with the result;
 * a second call while one runs joins it.
 */
export async function triggerRecheck(what: RecheckWhat = 'both'): Promise<RecheckResult> {
  clearTimeout(resetTimer)
  asked = what
  setPhase('busy')
  const r = await recheckSong(what).catch((): RecheckResult => ({ art: false, lyrics: false }))
  if (asked !== what) return r // a newer request took over the button
  setPhase(phaseFor(r, what))
  if (phase !== 'idle') resetTimer = window.setTimeout(() => setPhase('idle'), 2200)
  return r
}

/**
 * Small round button: re-checks the playing song's cover and lyrics, bypassing everything cached.
 * Spins while working, then briefly shows a tick (found) or a warning (nothing new).
 */
export default function Recheck({ className = '', wide = false }: { className?: string; wide?: boolean }) {
  const p = useSyncExternalStore(subscribe, getPhase, getPhase)
  const track = usePlayback((s) => s.track)
  const tip = useId()
  const disabled = !track || track.id.startsWith('demo:')
  const label = p === 'idle' ? `${RECHECK_MESSAGE.idle} (L)` : RECHECK_MESSAGE[p]
  return (
    <span className={`recheck-wrap ${className}`}>
      <button
        type="button"
        className={`${wide ? 'tp-item' : 'tbtn small'} recheck is-${p}`}
        aria-label={label}
        aria-describedby={tip}
        aria-busy={p === 'busy'}
        disabled={disabled}
        onClick={() => p !== 'busy' && void triggerRecheck()}
      >
        {p === 'ok' || p === 'partial' ? (
          <Check size={17} weight="bold" aria-hidden="true" />
        ) : p === 'fail' ? (
          <WarningCircle size={17} weight="bold" aria-hidden="true" />
        ) : (
          <ArrowsClockwise size={17} weight="bold" className="recheck-icon" aria-hidden="true" />
        )}
        {wide && <span>{disabled ? 'Re-check is for real songs' : RECHECK_MESSAGE[p]}</span>}
      </button>
      <span id={tip} role="tooltip" className={`recheck-tip ${p !== 'idle' ? 'show' : ''}`}>
        {RECHECK_MESSAGE[p]}
      </span>
      <span className="sr-only" role="status" aria-live="polite">
        {p === 'idle' ? '' : RECHECK_MESSAGE[p]}
      </span>
    </span>
  )
}

/** what the tag says while and after it works, for the part that was asked for */
const CHIP_SAYS: Record<RecheckWhat, Partial<Record<RecheckPhase, string>>> = {
  lyrics: { busy: 'Checking lyrics', ok: 'Lyrics checked', fail: 'No lyrics found' },
  art: { busy: 'Checking cover', ok: 'Cover checked', fail: 'No cover found' },
  both: { busy: 'Checking both', ok: 'Both checked', partial: 'Checked what it could', fail: 'Nothing new found' },
}

/**
 * The lyric tag under the song ("Line synced"), with the refresh on top of it: hidden until the pointer or the
 * keyboard is there, then it covers the words. Pressing it opens a drop of glass over the tag with Lyrics and Cover,
 * for when the wrong lyrics or the wrong album was matched. The tag itself says how it goes. Shares the phase above.
 */
export function SyncTag({ label, state, container, onSettings, makeRoom }: {
  label: string
  state: string
  container: HTMLElement | null
  /** the demo has nothing to look up again: there the tag opens the lyrics settings */
  onSettings: () => void
  makeRoom: (box: DOMRect | null) => void
}) {
  const p = useSyncExternalStore(subscribe, getPhase, getPhase)
  const what = useSyncExternalStore(subscribe, getAsked, getAsked)
  const track = usePlayback((s) => s.track)
  const [open, setOpen] = useState(false)
  const pop = useRef<HTMLDivElement>(null)
  if (!track || track.id.startsWith('demo:')) {
    return <button className="tp-lyr" onClick={onSettings} title="Lyrics settings" data-lyr={state}><Waveform size={12} weight="bold" aria-hidden="true" /> <span className="tp-lyr-t">{label}</span></button>
  }
  const says = p === 'idle' ? '' : CHIP_SAYS[what][p] ?? RECHECK_MESSAGE[p]
  const run = (w: RecheckWhat) => { setOpen(false); void triggerRecheck(w) }
  return (
    <Popover.Root open={open} onOpenChange={(o) => setOpen(o && p !== 'busy')}>
      <Popover.Trigger asChild>
        <button className={`tp-lyr rc-tag is-${p}`} data-lyr={state} aria-busy={p === 'busy'} aria-label={`${says || label}. Look the lyrics or the cover up again`}>
          <span className="rc-face" aria-hidden="true">
            {p === 'ok' || p === 'partial' ? <Check size={12} weight="bold" /> : p === 'fail' ? <WarningCircle size={12} weight="bold" /> : p === 'busy' ? <ArrowsClockwise className="rc-spin" size={12} weight="bold" /> : <Waveform size={12} weight="bold" />}
            <span className="tp-lyr-t">{says || label}</span>
          </span>
          {p === 'idle' && <span className="rc-over" aria-hidden="true"><ArrowsClockwise size={12} weight="bold" /> Refresh</span>}
        </button>
      </Popover.Trigger>
      <span className="sr-only" role="status">{says}</span>
      <Popover.Portal container={container}>
        <Popover.Content
          ref={pop} className="rc-pop lq" side="top" align="center" sideOffset={72} collisionPadding={10} aria-label="Look up again" {...gel}
          onOpenAutoFocus={() => requestAnimationFrame(() => makeRoom(pop.current?.getBoundingClientRect() ?? null))}
          onCloseAutoFocus={() => makeRoom(null)}
        >
          <button type="button" onClick={() => run('lyrics')} title="Look the lyrics up again"><MusicNotes size={16} weight="bold" aria-hidden="true" /> Lyrics</button>
          <button type="button" onClick={() => run('art')} title="Look the album cover up again"><ImageSquare size={16} weight="bold" aria-hidden="true" /> Cover</button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
