import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { lowPower } from '@/core/screen'
import { quality } from '@/core/gpu'
import { usePlayback } from '@/state/playback'
import { useSettings } from '@/state/settings'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import Edits from './caredit/Edits'
import Intro from './caredit/Intro'
import Still from './caredit/Still'
import type { StillPhoto } from './caredit/stills'
import { useOnline, useVisible } from '@/core/visible'
import type { Edit } from './caredit/pool'
import { LiquidSeg } from '@/ui/Liquid'
import { useLocalClips } from './caredit/localClips'
import './drive.css'
import './caredit.css'
import { save } from '@/state/save'

/**
 * Car edit: creator edits (YouTube embeds, never downloaded), landscape and 1080p+, a no-repeat
 * shuffle, each tagged with its creator and car, lyrics as a clean cinematic lower third: words
 * emerge as sung and a slim light sweeps each one once. Still shows one free-licence photo at a time instead, and takes over by
 * itself when there is no connection. The translation and the romanisation of a line (when it has
 * them) sit in their own small caption under it. The refresh button beside the active mode (or R)
 * deals another edit or photo. An optional local clips folder mixes in the user's own videos.
 */
const MODE_KEY = 'hibiq.caredit.mode'

function Refresh({ label, spin, onClick }: { label: string; spin: number; onClick: () => void }) {
  return (
    <button type="button" data-join="" className="ce-refresh" onClick={onClick} title={`${label} (R)`} aria-label={label} aria-keyshortcuts="R">
      <svg key={spin} className={spin ? 'go' : ''} viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 12a8 8 0 1 1-2.4-5.7" />
        <path d="M20 4v5h-5" />
      </svg>
    </button>
  )
}

export default function CarEdit({ lyrics, settings, palette, reduced }: StyleProps) {
  const visible = useVisible()
  const low = lowPower() || quality.tier === 2
  const playing = usePlayback((x) => x.playing) && visible
  const online = useOnline()
  const [mode, setMode] = useState<'edits' | 'still'>(() => (localStorage.getItem(MODE_KEY) === 'still' ? 'still' : 'edits'))
  const [photo, setPhoto] = useState<StillPhoto | null>(null)
  const [blocked, setBlocked] = useState(false) // online, but YouTube can't be reached
  const local = useLocalClips()
  const [now, setNow] = useState<Edit | null>(null)
  const nextEdit = useRef<(() => boolean) | null>(null)
  const [hold, setHold] = useState(true) // a photo is on screen while the next edit loads
  const nextPhoto = useRef<(() => void) | null>(null)
  const [spin, setSpin] = useState(0)
  const skipped = useRef<{ id: string; why: string }[]>([])
  useEffect(() => {
    ;(window as unknown as { __hibiqCarEdit?: unknown }).__hibiqCarEdit = { skipped: () => skipped.current.slice() }
  })

  // no connection and no clips of their own: Still, until YouTube can be reached again
  const waiting = mode === 'edits' && !local.clips.length && (!online || blocked)
  const still = mode === 'still' || waiting
  const [shownOnline, setShownOnline] = useState(online)
  if (shownOnline !== online) {
    setShownOnline(online)
    if (online) setBlocked(false) // back online: try YouTube again
  }
  const refresh = () => {
    setSpin((k) => k + 1)
    // every press changes the picture: the edit that is ready, or a photo until the next one is
    if (still) nextPhoto.current?.()
    else nextEdit.current?.()
  }
  const refreshRef = useRef(refresh)
  refreshRef.current = refresh
  // R, ahead of the app's own key handling (where R is reduced motion): another edit or photo
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'r' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable], [role="dialog"]') || document.querySelector('.menu-reveal.open')) return
      e.stopImmediatePropagation()
      e.preventDefault()
      refreshRef.current()
    }
    addEventListener('keydown', on, true)
    return () => removeEventListener('keydown', on, true)
  }, [])
  const choose = (m: 'edits' | 'still') => {
    save(MODE_KEY, m)
    setMode(m)
    setNow(null)
    setHold(true)
    setBlocked(false)
  }

  const lines = lyrics.lines
  const active = useActiveIndex(lines)
  const cur = lines[active]
  const lineEl = useRef<HTMLParagraphElement>(null)
  useFrame((t) => {
    lineEl.current?.querySelectorAll<HTMLElement>('span[data-t]').forEach((s) => s.classList.toggle('sung', t >= Number(s.dataset.t)))
  })
  // the line that just ended stays a moment so it can fade out instead of vanishing
  const [gone, setGone] = useState<{ i: number; k: number } | null>(null)
  const was = useRef(active)
  useEffect(() => {
    if (was.current === active) return
    const i = was.current
    was.current = active
    const k = performance.now()
    setGone({ i, k })
    const t = window.setTimeout(() => setGone((g) => (g && g.k === k ? null : g)), 700)
    return () => clearTimeout(t)
  }, [active])
  const out = gone && lines[gone.i] ? lines[gone.i] : null

  // the translation and romanisation of each line, in a caption of their own under it
  const showRoman = useSettings((s) => s.romanize)
  const caps = useMemo(() => {
    const rows = lines.map((l) => [showRoman ? l.letters ?? null : null, l.translation ?? null] as const)
    return { rows, n: Math.max(0, ...rows.map((r) => (r[0] ? 1 : 0) + (r[1] ? 1 : 0))) }
  }, [lines, showRoman])
  const text = cur ? cur.words.map((w) => w.text).join(' ') : ''
  const ytUrl = now && !now.file ? `https://www.youtube.com/watch?v=${now.id}` : undefined

  return (
    <div className={`caredit mode-${still ? 'still' : 'edits'} ${reduced ? 'reduced' : ''} ${low ? 'low' : ''}`} style={baseVars(settings, palette)}>
      {/* a photo holds the screen whenever no edit is ready, so it never opens on black */}
      <Still reduced={reduced} playing={playing} held={!still && !hold} onNow={setPhoto} next={nextPhoto} />
      {!still && (
        <Edits
          playing={playing}
          local={local.clips}
          next={nextEdit}
          onNow={(e) => {
            setNow(e)
            setHold(false)
          }}
          onHold={() => {
            setHold(true)
            nextPhoto.current?.()
          }}
          onSkip={(e, why) => {
            skipped.current.push({ id: e.id, why })
            if (why === 'offline') setBlocked(true)
          }}
        />
      )}
      <div className="ed-grade" aria-hidden="true" />

      {cur && (
        <div className="ed-lyrics" aria-live="polite" style={{ '--caps': caps.n } as React.CSSProperties}>
          {out && gone && (
            <p key={`o${gone.k}`} className="ed-line out" dir="auto" aria-hidden="true">
              {out.words.map((w, i) => (
                <Fragment key={i}><span className="sung">{w.text}</span>{w.sp === false ? '' : ' '}</Fragment>
              ))}
            </p>
          )}
          <p ref={lineEl} key={active} className="ed-line" dir="auto" data-text={text}>
            {cur.words.map((w, i) => (
              <Fragment key={i}><span data-t={w.start}>{w.text}</span>{w.sp === false ? '' : ' '}</Fragment>
            ))}
          </p>
          {caps.n > 0 && (
            <div key={`c${active}`} className="ed-caps" lang="en">
              {caps.rows[active]?.[0] && <p className="ed-cap rom">{caps.rows[active][0]}</p>}
              {caps.rows[active]?.[1] && <p className="ed-cap">{caps.rows[active][1]}</p>}
            </div>
          )}
        </div>
      )}

      {(still || hold) && photo && (
        <a key={photo.id} className="ce-tag" href={photo.page} target="_blank" rel="noreferrer" title="Photo page on Wikimedia Commons">
          <b>{photo.car}</b>
          <span>Photo: {photo.by}, {photo.licence}</span>
        </a>
      )}
      {!still && !hold && now && (
        <a key={now.id} className="ce-tag" href={ytUrl} target="_blank" rel="noreferrer" title={ytUrl ? 'Watch on YouTube' : undefined}>
          <b>{now.file ? 'Your clips' : `@${now.creator}`}</b>
          {(now.car || now.event) && <span>{now.car && now.car !== now.event ? `${now.car}, ${now.event}` : now.event}</span>}
        </a>
      )}

      <LiquidSeg className="drive-chip lq ce-chip">
          <button aria-pressed={mode === 'edits'} onClick={() => choose('edits')}>Edits</button>
          {mode === 'edits' && !waiting && <Refresh label="Another edit" spin={spin} onClick={refresh} />}
          <button aria-pressed={mode === 'still'} onClick={() => choose('still')}>Still</button>
          {mode === 'still' && <Refresh label="Another photo" spin={spin} onClick={refresh} />}
          {waiting && <span className="ce-wait" role="status">Connect to load edits</span>}
          {local.supported && !still && (local.needsOk ? (
            <button onClick={() => void local.reconnect()} title={`Allow HibiQ to read ${local.folder}`}>Reconnect clips</button>
          ) : local.folder ? (
            <button onClick={() => void local.forget()} title={`${local.clips.length} clips from ${local.folder}. Click to stop using it.`}>{local.clips.length} own clips</button>
          ) : (
            <button onClick={() => void local.pick()} title="Mix in videos from a folder on this computer. Only you see them.">Add clips folder</button>
          ))}
      </LiquidSeg>

      <Intro reduced={reduced} />
    </div>
  )
}
