import { MOVES, START_MOVES, movesOf } from '@/core/djplan'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, Reorder, motion, useDragControls, useIsPresent } from 'motion/react'
import { Popover } from 'radix-ui'
import { ArrowDown, ArrowLineUp, ArrowUp, DotsSixVertical, Faders, Play, Trash } from '@phosphor-icons/react'
import { Switch } from '@/components/ui/controls'
import LiquidMorphPanel from '@/components/ui/liquid-morph-panel'
import { clock } from '@/core/clock'
import { clearUpcoming, fillCovers, moveItem, playIndex, removeAt, reorderUpcoming, setLock, usePlayer } from './player'
import { setQueueOpen, requestSearch, useIntents } from '@/state/intents'
import { usePlayback } from '@/state/playback'
import { skipNeeded, useRoom, voteSkip } from '@/core/room'
import { useHistory } from '@/state/history'
import { fmt } from './format'
import { useSettings } from '@/state/settings'
import type { SearchItem } from '@/core/ytsearch'
import Bend from '@/ui/Bend'
import ListBox from './ListBox'
import { MAC } from '@/core/platform'
import { noYouTube, useYouTube } from '@/core/noYouTube'
import MusicFolder from './MusicFolder'
import '@/ui/liquid.css'
import './queue.css'

const SHOWN = 40 // rows to come that are drawn at first: a long playlist would cost a lot of them

const spring = { type: 'spring', stiffness: 420, damping: 36 } as const

/**
 * The Queue (the dock's and the bar's Queue buttons), which grows out of the button: what played, what is on, what comes next and
 * what the mix adds after it. It opens on the current song and glides to each new one; songs to come
 * can be dragged. In a room, members see the room's queue and can vote to skip. With no in-app queue
 * it shows the songs heard this session.
 */
export default function QueueSheet({ reduced }: { reduced: boolean }) {
  const open = useIntents((s) => s.queueOpen)
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || useIntents.getState().searchOpen || document.querySelector('.mix-pop')) return // search and the mix options close first
      e.preventDefault()
      e.stopPropagation()
      setQueueOpen(false)
    }
    // a press elsewhere closes it, except on what people use with it: the bar, the video and search
    const press = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('.sp-queue, [data-queue], .transport, .retro-deck, .circle-player, .yt-win, .dock-nav, .sp-motion, [role="dialog"], .notices')) setQueueOpen(false)
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', press)
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', press) }
  }, [open])
  return (
    <AnimatePresence>
      {open && (
        <LiquidMorphPanel key="queue" className="glassy tinted sp-queue" label="Queue" from={queueButton} reduced={reduced} onClose={() => setQueueOpen(false)} actions={<><ClearNext /><MixOptions /></>}>
          <QueueBody reduced={reduced} />
          <Bend of=".lm-skin" blur={26} rim={22} pull={30} dim={0.55} wait={850} />
        </LiquidMorphPanel>
      )}
    </AnimatePresence>
  )
}

const queueButton = () => [...document.querySelectorAll('[data-queue]')].find((b) => b.getBoundingClientRect().width > 0) ?? null

const isMember = (r: { status: string; role: string | null }) => (r.status === 'live' || r.status === 'reconnecting') && r.role !== 'owner'
function ClearNext() {
  const some = usePlayer((s) => s.queue.length > s.index + 1)
  const member = useRoom((r) => isMember(r))
  return !member && some ? <button className="sp-link" onClick={clearUpcoming} aria-label="Clear next songs" title="Clear next songs">Clear</button> : null
}
/** how the next song comes in: one small button in the queue's bar, with every mix option behind it */
function MixOptions() {
  const lock = usePlayer((s) => s.lock)
  const member = useRoom((r) => isMember(r))
  const autoTransitions = useSettings((x) => x.autoTransitions)
  const djMix = useSettings((x) => x.djMix)
  const mixMoves = useSettings((x) => x.mixMoves)
  const djDesktop = useSettings((x) => x.djDesktop)
  const off = useYouTube((x) => x.off)
  const setGlobal = useSettings((x) => x.setGlobal)
  if (member) return null
  return (
    <Popover.Root>
      <Popover.Trigger className={`sp-link q-mix ${djMix && (!off || djDesktop) ? 'on' : ''}`} aria-label="Mix options" title="Mix options"><Faders size={15} weight="bold" aria-hidden="true" /> Mix</Popover.Trigger>
      <Popover.Portal container={document.querySelector<HTMLElement>('.app')}>
        <Popover.Content className="mix-pop" side="top" align="end" sideOffset={12} collisionPadding={16} aria-label="Mix options">
          {off ? (
            <>
              <Switch label="DJMIZ" checked={false} onChange={noYouTube} hint="Picks songs that belong together and mixes each into the next like a DJ" />
              {/* works without HibiQ's own player; it is DJMIZ's timing, so that has to be on underneath */}
              <Switch label="Time Spotify and Apple Music" checked={djMix && djDesktop} onChange={(v) => setGlobal(v ? { djDesktop: true, djMix: true } : { djDesktop: false })} hint="Their app still picks the songs. HibiQ turns its volume down, presses next at a good moment and turns it back up" />
              <MusicFolder />
            </>
          ) : (<>
          <Switch label="DJMIZ" checked={djMix} onChange={(v) => setGlobal({ djMix: v })} hint="Picks songs that belong together and mixes each into the next like a DJ" />
          <Switch label="Keep playing" checked={!lock} onChange={(v) => setLock(!v)} hint="When the queue ends, carry on with songs like these" />
          {djMix && (
            <>
              <fieldset className="q-moves">
                <legend>How songs change</legend>
                <p className="q-own">Switch on what you like to hear. HibiQ picks the one that fits the two songs.</p>
                {MOVES.map((m) => {
                  const on = mixMoves.includes(m.id)
                  const last = on && mixMoves.length === 1
                  return <Switch key={m.id} label={m.label} checked={on} onChange={(v) => setGlobal({ mixMoves: movesOf(v ? [...mixMoves, m.id] : mixMoves.filter((x) => x !== m.id)) })} hint={last && m.id === 'fade' ? 'One way has to stay on' : m.hint} />
                })}
                <p className="q-own q-sets">
                  <button className="sp-link" onClick={() => setGlobal({ mixMoves: ['fade'] })}>Only soft fades</button>
                  <button className="sp-link" onClick={() => setGlobal({ mixMoves: START_MOVES })}>Back to the start set</button>
                </p>
              </fieldset>
              <Switch label="Time Spotify and Apple Music too" checked={djDesktop} onChange={(v) => setGlobal({ djDesktop: v })} hint="Their app still picks the songs. HibiQ turns its volume down, presses next at a good moment and turns it back up" />
              {MAC && <MusicFolder />}
              {!lock && <Switch label="Popular mashups" checked={autoTransitions} onChange={(v) => setGlobal({ autoTransitions: v })} hint="When a song starts, asks if you want its well-known mashup instead" />}
            </>
          )}
          </>)}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
/** rows come in one after another, counted from the song on now */
const nth = (n: number) => ({ '--n': Math.min(7, Math.max(0, n)) }) as CSSProperties

function QueueBody({ reduced }: { reduced: boolean }) {
  const { queue, index, lock, mixNote } = usePlayer()
  const djMix = useSettings((x) => x.djMix)
  const room = useRoom()
  const history = useHistory((h) => h.list)
  const member = isMember(room)
  const voted = room.me ? room.votes.includes(room.me) : false
  const list = useRef<HTMLDivElement>(null)
  const [away, setAway] = useState(false)
  const [shown, setShown] = useState(SHOWN)
  const nowId = queue[index]?.qid

  // the current song sits near the top, with the one before it just showing above
  const toNow = useCallback((smooth: boolean) => {
    const box = list.current
    const row = box?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!box || !row) return
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 34
    box.scrollTo({ top, behavior: smooth ? 'smooth' : 'instant' })
  }, [])
  useLayoutEffect(() => toNow(false), [toNow])
  const seen = useRef(nowId)
  useEffect(() => {
    if (seen.current === nowId) return
    seen.current = nowId
    // after the rows have moved to their new places
    const t = window.setTimeout(() => toNow(!reduced), 60)
    return () => clearTimeout(t)
  }, [nowId, toNow, reduced])
  useEffect(() => fillCovers(), [queue.length])
  const onScroll = () => {
    const box = list.current
    const row = box?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!box || !row) return
    const b = box.getBoundingClientRect()
    const r = row.getBoundingClientRect()
    setAway(r.bottom < b.top + 8 || r.top > b.bottom - 8)
  }

  const past = queue.slice(0, Math.max(0, index))
  const now = queue[index]
  const next = queue.slice(index + 1, index + 1 + shown)
  const hidden = Math.max(0, queue.length - index - 1 - shown)
  const ids = next.map((q) => q.qid ?? q.videoId)
  const firstMix = next.findIndex((q) => q.mix)

  return (
    <>
      {member ? (
        <>
          <p className="sp-qnote">The host's queue. Ask for a song from Listen.</p>
          <ol className="q-plain">
            {room.queue.map((q, i) => (
              <li key={i} className="sp-qrow" style={nth(i)}>
                <span className="sp-meta"><b>{q.title}</b><span>{q.artist}{q.mix ? ', from the mix' : ''}</span></span>
              </li>
            ))}
            {!room.queue.length && <li className="sp-qempty">Nothing queued after this song.</li>}
          </ol>
          <div className="sp-qfoot">
            <button className={`sp-btn press ${voted ? 'primary' : ''}`} aria-pressed={voted} onClick={() => voteSkip(!voted)}>
              {voted ? 'Voted to skip' : 'Vote to skip'} ({room.votes.length}/{skipNeeded()})
            </button>
          </div>
        </>
      ) : queue.length ? (
        <>
          <ListBox />
          <div className="q-wrap">
            <motion.div layoutScroll className="q-list" ref={list} onScroll={onScroll} tabIndex={-1}>
              {past.map((it, i) => <Row key={it.qid ?? i} it={it} i={i} kind="past" reduced={reduced} />)}
              {now && <Row key={now.qid ?? 'now'} it={now} i={index} kind="now" reduced={reduced} />}
              {now && <Join />}
              <Reorder.Group as="div" axis="y" values={ids} onReorder={reorderUpcoming} className="q-next">
                <AnimatePresence initial={false}>
                  {next.map((it, k) => (
                    <NextRow key={ids[k]} id={ids[k]} it={it} i={index + 1 + k} last={!hidden && k === next.length - 1} reduced={reduced} label={k === firstMix ? 'From the mix' : undefined} />
                  ))}
                </AnimatePresence>
              </Reorder.Group>
              {hidden > 0 && <button className="sp-link q-rest" onClick={() => setShown(shown + SHOWN)}>Show more, {hidden} {hidden === 1 ? 'song' : 'songs'} left</button>}
              {mixNote && <p className="q-note" role="status">{mixNote}</p>}
              {!next.length && !mixNote && <p className="q-note">{lock ? 'The music stops after this song.' : 'The mix picks a song before this one ends.'}</p>}
            </motion.div>
            <AnimatePresence>
              {away && (
                <motion.button className="q-back" onClick={() => toNow(!reduced)} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} transition={{ duration: 0.16 }}>
                  <ArrowLineUp size={14} weight="bold" /> Back to the current song
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </>
      ) : (
        <>
          <p className="sp-qnote">Nothing queued yet. Search for a song to start, or paste a playlist or album; when it runs out, songs like it keep playing.</p>
          <ListBox />
          <div className="sp-qfoot">
            <button className="sp-btn primary press" onClick={() => { setQueueOpen(false); requestSearch() }}><Play size={14} weight="fill" /> Search songs</button>
            {MAC && djMix && <MusicFolder />}
          </div>
          {history.length > 0 && (
            <ol className="q-plain" aria-label="Recently played">
              {history.slice(0, 6).map((t) => (
                <li key={t.id} className="sp-qrow past"><span className="sp-meta"><b>{t.title}</b><span>{t.artist}</span></span></li>
              ))}
            </ol>
          )}
        </>
      )}
    </>
  )
}

function Cover({ it, on }: { it: SearchItem; on?: boolean }) {
  const playing = usePlayer((s) => s.playing)
  return (
    <span className="q-art">
      {it.thumb && <img src={it.thumb} alt="" draggable={false} />}
      {on && <span className={`q-eq ${playing ? '' : 'still'}`} aria-hidden="true"><i /><i /><i /></span>}
    </span>
  )
}
const about = (it: SearchItem) => (it.transition ? `Mashup by ${it.artist}` : it.artist)
const reason = (it: SearchItem) => (it.why ? `${about(it)} · ${it.why}` : about(it))

/** a song that played, or the one on now; it keeps its identity between the two, so it glides */
function Row({ it, i, kind, reduced }: { it: SearchItem; i: number; kind: 'past' | 'now'; reduced: boolean }) {
  const on = kind === 'now'
  return (
    <motion.div layout={reduced ? false : 'position'} transition={spring} className={`sp-qrow q-row ${kind}`} style={nth(on ? 1 : 0)} aria-current={on || undefined}>
      <button className="q-play" onClick={() => playIndex(i)} aria-label={on ? `Restart ${it.title}` : `Play ${it.title} again`}>
        <Cover it={it} on={on} />
        <span className="sp-meta"><b>{it.title}</b><span>{about(it)}</span></span>
      </button>
      {on ? <TimeLeft /> : <span className="q-time">{it.durationMs ? fmt(it.durationMs) : ''}</span>}
      {on && <Progress />}
    </motion.div>
  )
}

function NextRow({ id, it, i, last, reduced, label }: { id: string; it: SearchItem; i: number; last: boolean; reduced: boolean; label?: string }) {
  const drag = useDragControls()
  const name = it.title
  const here = useIsPresent()
  /** by its own id: a second quick press must not land on the song that took this place */
  const move = (by: 1 | -1) => { const at = usePlayer.getState().queue.findIndex((q) => q.qid === it.qid); if (at >= 0) moveItem(at, at + by) }
  const drop = () => { const at = usePlayer.getState().queue.findIndex((q) => q.qid === it.qid); if (at >= 0) removeAt(at) }
  return (
    <Reorder.Item
      as="div"
      value={id}
      dragListener={false}
      dragControls={drag}
      className="q-item"
      style={{ ...nth(i - usePlayer.getState().index + 1), pointerEvents: here ? undefined : 'none' }}
      initial={reduced ? false : { opacity: 0, x: 26 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, x: 40, transition: { duration: 0.16 } }}
      transition={spring}
      whileDrag={{ scale: 1.025, zIndex: 5 }}
    >
      {label && <p className="q-label">{label}</p>}
      <div className={`sp-qrow q-row next ${it.transition ? 'mash' : ''}`}>
        <span className="q-grip" onPointerDown={(e) => drag.start(e)} aria-hidden="true" title="Drag to reorder"><DotsSixVertical size={16} weight="bold" /></span>
        <button className="q-play" onClick={() => playIndex(i)} aria-label={`Play ${name}`}>
          <Cover it={it} />
          <span className="sp-meta"><b>{it.title}</b><span>{reason(it)}</span></span>
        </button>
        <span className="q-time">{it.durationMs ? fmt(it.durationMs) : ''}</span>
        <span className="sp-acts">
          <button className="sp-icon" aria-label={`Move ${name} up`} title="Move up" disabled={i - 1 <= usePlayer.getState().index} onClick={() => move(-1)}><ArrowUp size={14} weight="bold" /></button>
          <button className="sp-icon" aria-label={`Move ${name} down`} title="Move down" disabled={last} onClick={() => move(1)}><ArrowDown size={14} weight="bold" /></button>
          <button className="sp-icon" aria-label={`Remove ${name}`} title="Remove" onClick={drop}><Trash size={14} /></button>
        </span>
      </div>
    </Reorder.Item>
  )
}

/** between the song on now and the next: how and when they will be joined */
function Join() {
  const b = usePlayer((s) => s.blend)
  const text =
    b.phase === 'blending' ? 'Mixing now'
      : b.phase === 'finding' ? (b.to ? 'Finding the best spot to mix' : 'Finding the next song')
        : b.phase === 'lined' && b.at !== undefined ? `Mixes at ${fmt(b.at)}${b.matched && b.bpm ? `, both near ${Math.round(b.bpm[0])} BPM` : ''}` : ''
  if (!text) return null
  return <p className={`q-join ${b.phase}`}><i aria-hidden="true" />{text}</p>
}

/** the current song's time, drawn without re-rendering the list */
function useClock(paint: (pos: number, dur: number) => void) {
  useEffect(() => {
    const run = () => {
      const dur = usePlayback.getState().track?.durationMs ?? 0
      paint(clock.position(), dur)
    }
    run()
    const iv = window.setInterval(run, 250)
    return () => clearInterval(iv)
  })
}
function TimeLeft() {
  const ref = useRef<HTMLSpanElement>(null)
  useClock((pos, dur) => {
    if (ref.current) ref.current.textContent = dur ? `-${fmt(Math.max(0, dur - pos))}` : ''
  })
  return <span ref={ref} className="q-time" />
}
function Progress() {
  const ref = useRef<HTMLElement>(null)
  useClock((pos, dur) => {
    if (ref.current) ref.current.style.transform = `scaleX(${dur ? Math.min(1, pos / dur) : 0})`
  })
  return <span className="q-bar" aria-hidden="true"><i ref={ref} /></span>
}
