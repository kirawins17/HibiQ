import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ROOMS, ROOM_IDS, getFxStatus, subscribeFx, type RoomId } from '@/core/soundfx'
import { useBassSpace, useFxTarget } from '@/state/bassSpace'
import { Segmented, Slider, Switch } from '@/components/ui/controls'
import { gel, LiquidPop, LiquidSeg } from './Liquid'
import './soundfx.css'

const pct = (v: number) => `${Math.round(v * 100)}%`
const rooms = ROOM_IDS.map((value) => ({ value, label: ROOMS[value].label }))

/** what it is doing, in one sentence: on, waiting, or why it cannot work on this song */
function useNote(): { text: string; bad: boolean } {
  const on = useBassSpace((x) => x.on)
  const st = useSyncExternalStore(subscribeFx, getFxStatus)
  const target = useFxTarget()
  if (st.state === 'error') return { text: st.message, bad: true }
  if (target.kind === 'no') return { text: target.why, bad: on }
  if (!on) return { text: 'Adds deep bass and a room around the music. Works with your own files and with music in other apps.', bad: false }
  if (st.state !== 'on' || !st.hearing) return { text: 'On. Starts with the music.', bad: false }
  return { text: st.mode === 'apps' ? 'On, over the music in your other app. It lands a moment after the music, so bigger rooms suit it best.' : 'On, over your file.', bad: false }
}

/** the menu's block, in Listen */
export function BassSpaceBlock() {
  const { on, bass, space, room, set } = useBassSpace()
  const note = useNote()
  return (
    <>
      <Switch label="Turn on" checked={on} onChange={(v) => set({ on: v })} />
      <p className="panel-note sfx-status" role="status">{note.text}</p>
      <Segmented<RoomId> label="Room" value={room} onChange={(r) => set({ room: r })} options={rooms} hint={`${ROOMS[room].label}: ${ROOMS[room].note}`} />
      <Slider label="Space" value={space} min={0} max={1} onChange={(v) => set({ space: v })} format={pct} />
      <Slider label="Bass" value={bass} min={0} max={1} onChange={(v) => set({ bass: v })} format={pct} />
    </>
  )
}

/** Neon's own control: the same switch on a bar of glass, and a pop-up with the rest */
export default function SoundFx() {
  const { on, bass, space, room, set } = useBassSpace()
  const st = useSyncExternalStore(subscribeFx, getFxStatus)
  const note = useNote()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if (note.bad) setOpen(true) }, [note.bad]) // why it cannot work is said where it was asked
  const range = (name: string, v: number, put: (v: number) => void) => (
    <label className="sfx-row">
      <span>{name}</span>
      <input type="range" min={0} max={100} step={1} value={Math.round(v * 100)} aria-label={name} onChange={(e) => put(Number(e.target.value) / 100)} />
      <output>{Math.round(v * 100)}</output>
    </label>
  )
  return (
    <div ref={root} className={`sfx${open ? ' open' : ''}`} data-state={note.bad ? 'error' : st.state}>
      <div className="sfx-bar lq" {...gel}>
        <button type="button" className="sfx-btn lq-on" aria-pressed={on} onClick={() => set({ on: !on })}>
          <span className="sfx-dot" aria-hidden="true" />
          Bass + space
        </button>
        <button type="button" className="sfx-more" aria-expanded={open} aria-label="Adjust bass and space" title="Adjust" onClick={() => setOpen(!open)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 8h9M19 8h1M4 16h1M11 16h9" /><circle cx="16" cy="8" r="2.6" /><circle cx="8" cy="16" r="2.6" /></svg>
        </button>
      </div>
      <LiquidPop open={open} setOpen={setOpen} root={root} opener=".sfx-more" label="Bass + space" className="sfx-card">
        <LiquidSeg className="sfx-rooms" role="group" aria-label="Room">
          {rooms.map((r) => (
            <button key={r.value} type="button" aria-pressed={room === r.value} onClick={() => set({ room: r.value })}>{r.label}</button>
          ))}
        </LiquidSeg>
        {range('Space', space, (v) => set({ space: v }))}
        {range('Bass', bass, (v) => set({ bass: v }))}
        <p className="sfx-note" role="status">{note.text}</p>
      </LiquidPop>
    </div>
  )
}
