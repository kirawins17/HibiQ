import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { ArrowClockwise, ArrowCounterClockwise, CheckCircle, MagnifyingGlass, MusicNoteSimple, Timer } from '@phosphor-icons/react'
import { HOLD, LATE } from '@/state/noticeTime'
import { useIntroNote } from '@/state/introNote'
import { useSettings } from '@/state/settings'
import { retryLyrics } from '@/core/session'
import { usePlayback } from '@/state/playback'
import Notice from './Notice'

type Show = { kind: 'finding' | 'found' | 'none' | 'instrumental' | 'shift'; title: string } | null
const SAYS = { finding: 'Finding lyrics', found: 'Lyrics found', none: 'No lyrics available', instrumental: 'No words in this one', shift: 'Lyrics shifted to match this video' }

/**
 * A small status capsule above the player, in the island's style: "Finding lyrics" while the
 * search runs (playing or paused), a brief "Lyrics found", or "No lyrics available" with Retry.
 * A lookup answered instantly from cache shows nothing, so it never flickers. One capsule all the way:
 * while it is up it changes its words, and the last ones stay long enough to read.
 */
export default function LyricsPill({ reduced }: { reduced: boolean }) {
  const status = usePlayback((s) => s.lyrics.status)
  // not the track itself: a cover or a credit that comes in later is no news about the lyrics
  const id = usePlayback((s) => s.track?.id)
  const title = usePlayback((s) => s.track?.title ?? '')
  const note = useIntroNote((n) => n.note)
  const [show, setShow] = useState<Show>(null)
  const up = useRef(false)
  const since = useRef(0)
  const timer = useRef(0)
  const still = useRef(false)
  const stay = useRef(0)
  /** say it, for `ms` from when it can be read, or until something else is said; null takes the capsule away */
  const say = (what: Show, ms = 0) => {
    up.current = !!what
    if (!what) still.current = false
    stay.current = what ? ms : 0
    setShow(what)
    count()
  }
  const count = () => {
    clearTimeout(timer.current)
    if (stay.current) timer.current = window.setTimeout(() => {
      say(null)
      useIntroNote.setState({ note: null }) // its Undo goes with it
    }, stay.current + (still.current ? 0 : LATE))
  }
  const settled = () => {
    still.current = true
    if (stay.current) count()
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  // before the picture is drawn: not one frame with the last song's title
  useLayoutEffect(() => {
    if (!id || id.startsWith('demo:')) return say(null)
    if (status === 'loading') {
      since.current = performance.now()
      if (useIntroNote.getState().note?.id === id) useIntroNote.setState({ note: null }) // looked up again: the old shift is told
      if (up.current) return say({ kind: 'finding', title }) // the last song's words go at once
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => say({ kind: 'finding', title }), 350)
      return
    }
    if (status === 'ready') {
      if (useIntroNote.getState().note?.id === id) return // the shift has its own words
      if (!up.current && performance.now() - since.current < 350) return say(null)
      return say({ kind: 'found', title }, HOLD)
    }
    if (status === 'none' || status === 'error') return say({ kind: 'none', title }, 10_000) // L, or Re-check in the + menu, still searches again
    say(status === 'instrumental' && up.current ? { kind: 'instrumental', title } : null, HOLD)
  }, [status, id, title]) // eslint-disable-line react-hooks/exhaustive-deps
  // an intro shift was just applied: say so, with Undo, instead of "Lyrics found"
  useEffect(() => {
    if (!note || note.id !== id) return
    say({ kind: 'shift', title: note.sure ? 'Matched to where the song starts' : `Moved ${Math.round(note.ms / 1000)} s later for the intro` }, 8000)
  }, [note, id]) // eslint-disable-line react-hooks/exhaustive-deps
  const undo = () => {
    if (note) useSettings.getState().setIntroShift(note.id, 0) // remembered: this video stays unshifted
    useIntroNote.setState({ note: null })
    say(null)
  }
  return (
    <AnimatePresence>
      {show && (
        <Notice
          key="lyrics-pill"
          className={`island lyrics-pill ${show.kind}`}
          role="status"
          reduced={reduced}
          onSettled={settled}
          layout
        >
          <div className="island-row">
            <span className={`island-icon ${show.kind === 'finding' ? 'loading' : ''}`}>
              {show.kind === 'finding' ? <MagnifyingGlass size={15} weight="bold" /> : show.kind === 'shift' ? <Timer size={15} weight="bold" /> : show.kind === 'found' ? <CheckCircle size={16} weight="fill" /> : <MusicNoteSimple size={15} weight="fill" />}
            </span>
            <span className="island-text">
              <b>{SAYS[show.kind]}</b>
              <small>{show.title}</small>
            </span>
            {show.kind === 'shift' && (
              <button className="island-undo press" onClick={undo}>
                <ArrowCounterClockwise size={13} weight="bold" /> Undo
              </button>
            )}
            {show.kind === 'none' && (
              <button className="island-stop" onClick={() => void retryLyrics()} aria-label="Search for the lyrics again" title="Search again">
                <ArrowClockwise size={14} weight="bold" />
              </button>
            )}
          </div>
        </Notice>
      )}
    </AnimatePresence>
  )
}
