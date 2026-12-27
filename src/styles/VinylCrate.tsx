import { CaretLeft, CaretRight, Check, Plus, X } from '@phosphor-icons/react'
import { Dialog } from 'radix-ui'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react'
import { fillRecords, recKey, useRecords, type Rec } from '@/state/records'
import { playRecords } from '@/ui/search/playRecord'
import './vinylCrate.css'

const SIDE = 11 // how many stand on each side of the middle
const SET = 3 // a set is up to this many
const url = (r: Rec) => `url("${r.art.replace(/["\\\n]/g, '')}")`

/**
 * The crate beside the deck, holding the listener's own records (src/state/records.ts). On the table it
 * is a small box seen from above, with one edge per record. Opened, the records stand in one long row
 * on a walnut shelf with their spines out; each turns to face you as it passes the lamp in the middle.
 * Press the one in the middle to pull it out and play it, or set up to three aside and play them in order.
 */
export default function VinylCrate({ reduced }: { reduced: boolean }) {
  const list = useRecords((s) => s.list)
  const [open, setOpen] = useState(false)
  useEffect(() => void fillRecords(), [])
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="vc-box" aria-label={list.length ? `Your records, ${list.length}` : 'Your records, empty'}>
        <span className="vc-in" aria-hidden="true">
          {list.slice(0, 16).map((r) => <i key={recKey(r)} style={{ backgroundImage: url(r) }} />)}
        </span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="vc-dim" />
        {/* the app's own keys (arrows change the style and the volume) wait while the records are open */}
        <Dialog.Content className="vc" onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()} data-still={reduced || undefined} aria-describedby={undefined}>
          <Dialog.Title className="vc-title">Your records</Dialog.Title>
          {list.length ? <Row list={list} reduced={reduced} close={() => setOpen(false)} /> : (
            <div className="vc-none">
              <div className="vc-shelf" />
              <p>Nothing in the box yet. Play a song for 20 seconds and its record lands here.</p>
            </div>
          )}
          <Dialog.Close className="vc-x" aria-label="Close the records"><X size={20} weight="bold" /></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

function Row({ list, reduced, close }: { list: Rec[]; reduced: boolean; close: () => void }) {
  // follow the record, not its place: the list can grow while the row is open
  const [front, setFront] = useState(() => recKey(list[0]))
  const at = Math.max(0, list.findIndex((r) => recKey(r) === front))
  const rec = list[at]
  const [out, setOut] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const set = picked.map((k) => list.find((r) => recKey(r) === k)).filter((r) => !!r)
  const inSet = picked.includes(front)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => void (alive.current = false)
  }, [])

  // where the row stands, in records: the drawing follows `pos`, `pos` glides to `to`
  const row = useRef<HTMLDivElement>(null)
  const m = useRef({ pos: at, to: at, raf: 0, last: 0, c: 300, held: false })
  const draw = useCallback(() => {
    const { pos, c } = m.current
    row.current?.querySelectorAll<HTMLElement>('[data-i]').forEach((el) => {
      const d = +el.dataset.i! - pos
      const near = Math.min(1, Math.abs(d))
      const turn = near * near * (3 - 2 * near)
      const x = Math.sign(d) * (turn * c * 0.62 + Math.max(0, Math.abs(d) - 1) * c * 0.17)
      el.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${((1 - turn) * c * 0.34).toFixed(1)}px) rotateY(${(-Math.sign(d) * turn * 74).toFixed(2)}deg)`
      // in steps: every new shade repaints the sleeve, moving it costs nothing
      const shade = (Math.round(clamp(turn * 0.28 + Math.max(0, Math.abs(d) - 1) * 0.055, 0, 0.86) * 12) / 12).toFixed(2)
      if (el.dataset.shade !== shade) el.style.setProperty('--shade', (el.dataset.shade = shade))
      el.style.zIndex = String(100 - Math.round(Math.abs(d) * 2))
    })
  }, [])
  const run = useCallback(() => {
    const s = m.current
    if (s.raf) return
    s.last = performance.now()
    const frame = (now: number) => {
      s.raf = 0
      const dt = Math.min(0.05, (now - s.last) / 1000)
      s.last = now
      if (reduced || Math.abs(s.to - s.pos) < 0.002) s.pos = s.to
      else s.pos += (s.to - s.pos) * (1 - Math.exp(-dt * 9))
      draw()
      if (s.pos !== s.to) s.raf = requestAnimationFrame(frame)
    }
    s.raf = requestAnimationFrame(frame)
  }, [draw, reduced])
  useLayoutEffect(() => {
    const size = () => {
      m.current.c = row.current?.querySelector<HTMLElement>('[data-i]')?.offsetWidth ?? 300
      draw()
    }
    size()
    addEventListener('resize', size)
    const s = m.current
    return () => {
      removeEventListener('resize', size)
      cancelAnimationFrame(s.raf)
      s.raf = 0
    }
  }, [draw])
  useLayoutEffect(draw) // sleeves that just joined the row get their place before they are seen
  useEffect(() => {
    if (m.current.held) return
    m.current.to = at
    run()
  }, [at, run])

  const go = (i: number) => {
    if (out) return
    const n = clamp(i, 0, list.length - 1)
    if (n === at) {
      m.current.to = n
      run()
      return
    }
    setFront(recKey(list[n]))
    setNote(null)
  }
  const play = async (recs: Rec[]) => {
    if (out || !recs.length) return
    setOut(true)
    // the disc comes out of its sleeve first: a new song takes the whole room away until its lyrics are here
    if (!reduced) await new Promise((r) => setTimeout(r, 620))
    if (!alive.current) return
    const why = await playRecords(recs)
    if (!alive.current) return
    if (!why) return close()
    setOut(false)
    setNote(why)
  }
  const pick = () => {
    if (inSet) setPicked(picked.filter((k) => k !== front))
    else if (picked.length < SET) setPicked([...picked, front])
  }
  const key = (e: KeyboardEvent) => {
    const to = ({ ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, PageDown: at + 5, PageUp: at - 5, Home: 0, End: list.length - 1 } as Record<string, number>)[e.key]
    if (to === undefined) return
    e.preventDefault()
    go(to)
  }
  const roll = useRef(0)
  const wheel = (e: WheelEvent) => {
    roll.current += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    if (Math.abs(roll.current) < 50) return
    go(at + Math.trunc(roll.current / 50 / 2 || Math.sign(roll.current)))
    roll.current = 0
  }
  // the row goes with the hand, and a flick carries on
  const pull = useRef<{ x: number; pos: number; moved: boolean; v: number; px: number; t: number } | null>(null)
  const down = (e: PointerEvent) => {
    if (!out) pull.current = { x: e.clientX, pos: m.current.pos, moved: false, v: 0, px: e.clientX, t: e.timeStamp }
  }
  const move = (e: PointerEvent<HTMLElement>) => {
    const p = pull.current
    if (!p) return
    if (!p.moved && Math.abs(e.clientX - p.x) < 6) return
    if (!p.moved) {
      p.moved = m.current.held = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    const step = m.current.c * 0.3 // between the wide gap in the middle and the narrow ones at the sides
    const dt = Math.max(1, e.timeStamp - p.t)
    p.v = p.v * 0.6 + (-(e.clientX - p.px) / step / dt) * 0.4
    p.px = e.clientX
    p.t = e.timeStamp
    m.current.pos = m.current.to = clamp(p.pos - (e.clientX - p.x) / step, -0.4, list.length - 0.6)
    draw()
    const n = clamp(Math.round(m.current.pos), 0, list.length - 1)
    if (n !== at) setFront(recKey(list[n]))
  }
  const up = (e: PointerEvent) => {
    const p = pull.current
    pull.current = null
    m.current.held = false
    if (!p) return
    if (p.moved) return go(Math.round(m.current.pos + (e.timeStamp - p.t < 80 ? p.v * 220 : 0)))
    if (e.type !== 'pointerup') return
    const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')
    if (!hit) return
    if (+hit.dataset.i! === at) void play([rec])
    else go(+hit.dataset.i!)
  }
  return (
    <div className="vc-dig" onKeyDown={key} onWheel={wheel}>
      <div className="vc-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="vc-shelf" />
        <div className="vc-row" ref={row} aria-hidden="true">
          {list.map((r, i) => {
            if (Math.abs(i - at) > SIDE) return null
            const k = recKey(r)
            const n = picked.indexOf(k)
            return (
              <div key={k} data-i={i} className={`vc-rec${i === at ? ' mid' : ''}${i === at && out ? ' out' : ''}${n >= 0 ? ' in-set' : ''}`}>
                <div className="vc-lift">
                  <i className="vc-disc" />
                  <span className="vc-face" style={{ backgroundImage: url(r) }} />
                  <span className="vc-edge l"><em>{r.title}</em></span>
                  <span className="vc-edge r"><em>{r.title}</em></span>
                  {n >= 0 && <b className="vc-n">{n + 1}</b>}
                </div>
                <span className="vc-mirror" style={{ backgroundImage: url(r) }} />
              </div>
            )
          })}
        </div>
      </div>
      <p className="vc-card" aria-live="polite">
        <b>{rec.title}</b>
        <span>{rec.artist}</span>
        <small>{at + 1} of {list.length}</small>
      </p>
      <div className="vc-keys">
        <button aria-label="Newer record" disabled={!at} onClick={() => go(at - 1)}><CaretLeft size={20} weight="bold" /></button>
        <button className="vc-play" autoFocus aria-busy={out} onClick={() => void play([rec])}>Play this record</button>
        <button className="vc-add" aria-pressed={inSet} disabled={!inSet && picked.length === SET} onClick={pick}>
          {inSet ? <Check size={16} weight="bold" /> : <Plus size={16} weight="bold" />}{inSet ? 'In your set' : picked.length === SET ? 'Set is full' : 'Add to a set'}
        </button>
        <button aria-label="Older record" disabled={at === list.length - 1} onClick={() => go(at + 1)}><CaretRight size={20} weight="bold" /></button>
      </div>
      {set.length > 0 && (
        <div className="vc-set" role="group" aria-label="Your set">
          <ol>
            {set.map((r, i) => (
              <li key={recKey(r)}>
                <button aria-label={`Take ${r.title} out of the set`} title={`${r.title}. Press to take it out`} style={{ backgroundImage: url(r) }} onClick={() => setPicked(picked.filter((k) => k !== recKey(r)))}><b>{i + 1}</b></button>
              </li>
            ))}
          </ol>
          <button className="vc-go" onClick={() => void play(set)}>{set.length > 1 ? `Play these ${set.length} in order` : 'Play the set'}</button>
        </div>
      )}
      <p className="vc-note" role="status">{note}</p>
    </div>
  )
}
