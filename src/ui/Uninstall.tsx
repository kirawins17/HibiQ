import { useEffect, useRef, useState } from 'react'
import { Dialog } from 'radix-ui'
import { useCalm } from '@/core/calm'
import { ring } from './StyleLoader'
import { makeVenom } from './venom'
import { pressed, seenFor } from './press'
import './uninstall.css'

/** the bottom of the App tab: one red button in a black box. Only where there is an uninstaller to run */
export default function UninstallBox() {
  const [can, setCan] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => void window.hibiq?.uninstall?.('can').then((v) => setCan(v === true), () => {}), [])
  if (!can) return null
  return (
    <section className="un-box" aria-label="Uninstall">
      <button type="button" className="un-red" onClick={(e) => { pressed(e.currentTarget); setTimeout(setOpen, 200, true) }}>Uninstall</button>
      {open && <Farewell onClose={() => setOpen(false)} />}
    </section>
  )
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** what goes while HibiQ is still open; the program itself goes once it has closed (main.rs, Windows' own uninstaller) */
const STEPS: [string, () => Promise<unknown>][] = [
  ['Removing downloaded styles', async () => window.hibiq?.uninstall?.('clean')],
  ['Removing your saved profile, songs and settings', async () => {
    localStorage.clear()
    sessionStorage.clear()
    for (const d of (await indexedDB.databases?.()) ?? []) if (d.name) indexedDB.deleteDatabase(d.name)
    for (const k of await caches.keys()) await caches.delete(k)
  }],
  ['Getting the program ready to go', async () => {}],
]

function Farewell({ onClose }: { onClose: () => void }) {
  const [at, setAt] = useState(-1) // -1 asks, then the step it is on, then STEPS.length when all is gone
  const [hit, setHit] = useState(false) // pressed: the button says so before the screen changes
  const [bye, setBye] = useState(false)
  const asking = at < 0
  const done = at >= STEPS.length
  const go = async (el: HTMLElement) => {
    if (hit) return
    setHit(true)
    pressed(el)
    await seenFor(650)
    for (let i = 0; i < STEPS.length; i++) {
      setAt(i)
      await Promise.all([STEPS[i][1]().catch(() => {}), wait(1100)]) // what will not go now goes with the folder at the end
    }
    setAt(STEPS.length)
  }
  return (
    <Dialog.Root open onOpenChange={(o) => !o && asking && !hit && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="un-dark" />
        <Dialog.Content className="un" aria-describedby="un-says" onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()}>
          <Dialog.Title className="un-title"><DotType text="Farewell," /><DotType text="Comrade" /></Dialog.Title>
          {asking ? (
            <div className="un-ask">
              <p className="un-q">Do you really want to uninstall HibiQ?</p>
              <p id="un-says">Everything it keeps on this PC will be deleted: your saved profile, songs, settings, achievements, downloaded styles and the program files. This cannot be undone.</p>
              <div className="un-keys">
                <button type="button" className="un-keep" autoFocus disabled={hit} onClick={onClose}>Keep HibiQ</button>
                <button type="button" className="un-red" aria-busy={hit} data-hit={hit || undefined} onClick={(e) => void go(e.currentTarget)}>{hit ? 'Uninstalling' : 'Uninstall'}</button>
              </div>
              <p className="un-thanks">Thank you for listening with us.</p>
            </div>
          ) : (
            <div className="un-work" data-done={done || undefined}>
              <LiquidQ done={done} />
              <p id="un-says" role="status">{done ? 'Done. Press Close and HibiQ takes its last files with it.' : STEPS[at][0]}</p>
              <button type="button" className="un-close" disabled={!done} ref={(el) => { if (done) el?.focus() }} aria-busy={bye} onClick={(e) => { if (bye) return; setBye(true); pressed(e.currentTarget); void window.hibiq?.uninstall?.('go') }}><span>{bye ? 'Closing' : 'Close'}</span></button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** a word in rows of lit dots, like the HibiQ in the logo */
function DotType({ text }: { text: string }) {
  const cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!
    const ROWS = 26, CELL = 8
    const s = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const font = `800 ${ROWS * 1.02}px "Archivo Variable", Archivo, "Segoe UI", sans-serif`
    s.font = font
    const cols = Math.ceil(s.measureText(text).width) + 2
    s.canvas.width = cols
    s.canvas.height = ROWS + 4
    s.font = font
    s.textBaseline = 'alphabetic'
    s.fillText(text, 1, ROWS * 0.86)
    const px = s.getImageData(0, 0, cols, ROWS + 4).data
    c.width = cols * CELL
    c.height = (ROWS + 4) * CELL
    for (let y = 0; y < ROWS + 4; y++) for (let x = 0; x < cols; x++) {
      const a = px[(y * cols + x) * 4 + 3] / 255
      if (a < 0.42) continue
      g.fillStyle = `rgb(255 ${Math.round(66 - y * 1.6)} ${Math.round(58 - y * 1.2)})`
      g.beginPath()
      g.ellipse((x + 0.5) * CELL, (y + 0.5) * CELL, CELL * 0.52, CELL * 0.34, 0, 0, 7)
      g.fill()
    }
  }, [text])
  return <canvas ref={cv} className="un-dots" role="img" aria-label={text} />
}

const AREA = 84 // half the canvas, in the loader's own px; drawn smaller by CSS
/** the Q with the silver turning round it; when all is gone the silver sinks in and the Q flies to the button (CSS) */
function LiquidQ({ done }: { done: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const still = useCalm((s) => s.on) || matchMedia('(prefers-reduced-motion: reduce)').matches
  const end = useRef(done)
  end.current = done
  useEffect(() => {
    const c = cv.current, g = c?.getContext('2d')
    if (!c || !g || still) return
    const venom = makeVenom(AREA * 1.35), t0 = performance.now()
    c.width = c.height = AREA * 2.7
    let raf = 0, k = 0, last = t0
    const frame = (now: number) => {
      k = Math.min(1, Math.max(0, k + ((end.current ? -1 : 1) * (now - last)) / 420))
      last = now
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, c.width, c.height)
      if (end.current && k <= 0) return
      g.setTransform(1, 0, 0, 1, c.width / 2, c.height / 2)
      venom.draw(g, ring((now - t0) / 1000, k), now, 1)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [still])
  return <span className="un-liquid" aria-hidden="true"><canvas ref={cv} /><img src="/brand/hibiq-q-256.png" alt="" draggable={false} /></span>
}
