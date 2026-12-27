import { useEffect, useRef, useState } from 'react'
import { animate, motion, AnimatePresence } from 'motion/react'
import { AirplaneTilt, X } from '@phosphor-icons/react'
import { create } from 'zustand'
import { lowPower } from '@/core/screen'
import { useCalm } from '@/core/calm'
import { usePlayback } from '@/state/playback'

export const TITLE = 'F-67 Sim'

/** whether the game window is up, and whether it has been played (so the menu offers "Resume") */
export const useGame = create<{ open: boolean; played: boolean }>(() => ({ open: false, played: false }))
export const openGame = () => useGame.setState({ open: true, played: true })
const closeGame = () => useGame.setState({ open: false })

/** what F-67 Sim offers when it runs inside HibiQ (window.dusk, the dusk-sim project's src/main.js) */
interface Dusk {
  /** the game itself is up, not only its loader */
  readonly ready: boolean
  pause(): void
  resume(): void
  /** frames a second at most, 0 for no limit */
  limit(fps: number): void
  /** hears 'exit' for Esc, P and G while the keys are the game's */
  on: (what: string) => void
}
type DuskWindow = Window & typeof globalThis & { dusk?: Dusk }

/**
 * The ad-break game window. During an ad a small prompt over the song offers the game (Space to play);
 * with no song up, the start page offers it in its own words (src/ui/Status.tsx). When the
 * ad ends, or you close it, the window squeezes down and flies into the menu button, paused with the
 * flight kept; the menu's Game section or G brings it back any time.
 *
 * F-67 Sim runs in a frame of its own (public/dusk), loaded the first time it is asked for. After that the
 * frame stays, stopped and out of sight, because making its world takes a few seconds.
 */
export default function GameWindow({ reduced }: { reduced: boolean }) {
  const open = useGame((s) => s.open)
  const played = useGame((s) => s.played)
  const ad = usePlayback((s) => s.ad)
  const song = usePlayback((s) => !!s.track)
  const lite = useCalm((s) => s.on)
  const frame = useRef<HTMLIFrameElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false) // stays true through the fly-away animation
  const wasAd = useRef(ad)
  const win = () => frame.current?.contentWindow as DuskWindow | null | undefined

  // an ad ending puts the game away
  useEffect(() => {
    if (wasAd.current && !ad && useGame.getState().open) closeGame()
    wasAd.current = ad
  }, [ad])

  // run or rest, once the frame is there and again whenever the window opens or closes
  const tell = () => {
    const w = win()
    if (!w?.dusk) return
    w.dusk.on = closeGame
    w.dusk.limit(lowPower() ? 30 : 0)
    if (!useGame.getState().open) return w.dusk.pause()
    w.dusk.resume()
    w.focus()
  }
  useEffect(tell, [open, lite])
  // the game hears its own keys only once its world stands; until then the ones that put it away are ours
  const loaded = () => {
    const w = win()
    w?.addEventListener('keydown', (e) => { if (!w.dusk?.ready && ['Escape', 'KeyP', 'KeyG'].includes(e.code)) closeGame() })
    tell()
    window.setTimeout(() => window.hibiq?.tidy?.(), 8000) // its world stands by then: what making it left behind can go
  }
  // put away: the flight is kept, the memory it does not touch while it rests is given back
  useEffect(() => {
    if (open || shown || !win()?.dusk) return
    const t = window.setTimeout(() => window.hibiq?.tidy?.(), 400)
    return () => clearTimeout(t)
  }, [open, shown])

  useEffect(() => {
    const el = box.current
    if (!el || (!open && !shown)) return
    if (open) {
      setShown(true)
      const a = animate(el, { opacity: [0, 1], scaleX: [reduced ? 1 : 0.85, 1], scaleY: [reduced ? 1 : 0.85, 1], x: 0, y: [reduced ? 0 : 20, 0], borderRadius: '14px' }, reduced ? { duration: 0.15 } : { type: 'spring', stiffness: 300, damping: 26 })
      return () => a.stop()
    }
    window.focus() // the keys were the game's: hand them back, on the button it flies into
    document.getElementById('menu-btn')?.focus({ preventScroll: true })
    const target = document.getElementById('menu-btn')?.getBoundingClientRect()
    if (!target || reduced) return setShown(false)
    const r = el.getBoundingClientRect()
    const dx = target.left + target.width / 2 - (r.left + r.width / 2)
    const dy = target.top + target.height / 2 - (r.top + r.height / 2)
    // squeeze, then fly into the menu button and vanish there
    const a = animate(el, { scaleY: [1, 0.55, 0.06], scaleX: [1, 0.7, 0.05], x: [0, dx * 0.25, dx], y: [0, dy * 0.15, dy], borderRadius: ['14px', '40px', '999px'], opacity: [1, 1, 0] }, { duration: 0.7, ease: [0.65, 0, 0.35, 1] })
    let live = true
    void a.then(() => live && setShown(false))
    return () => { live = false; a.stop() }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // keys that land on HibiQ and not on the frame: the game's own are handed over; during an ad, Space opens it
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return
      if (useGame.getState().open) {
        if (['Escape', 'KeyP', 'KeyG'].includes(e.code)) closeGame()
        else if (['Space', 'KeyF', 'KeyM'].includes(e.code) && !(e.target as HTMLElement).closest?.('button')) {
          const w = win()
          w?.focus()
          if (w && !e.repeat) w.dispatchEvent(new w.KeyboardEvent('keydown', { code: e.code, cancelable: true }))
        } else return
      } else if (e.code === 'KeyG' || (usePlayback.getState().ad && e.code === 'Space')) openGame()
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    addEventListener('keydown', down, true)
    return () => removeEventListener('keydown', down, true)
  }, [])

  return (
    <>
      <AnimatePresence>
        {ad && song && !open && (
          <motion.button
            key="ad-prompt"
            className="island game-prompt"
            onClick={openGame}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 26, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.94 }}
            transition={reduced ? { duration: 0.15 } : { type: 'spring', stiffness: 420, damping: 30 }}
          >
            <span className="island-icon"><AirplaneTilt size={16} weight="fill" /></span>
            <span className="island-text">
              <b>Ad break</b>
              <small>Lyrics come back with the next song. Press Space for a quick flight.</small>
            </span>
          </motion.button>
        )}
      </AnimatePresence>
      {played && (
        <div className="game-layer" role="dialog" aria-modal="false" aria-label={`${TITLE}, a flight at sunset`} inert={!open} data-away={(!open && !shown) || undefined}>
          <div ref={box} className="game-box">
            <header className="game-head">
              <b>{TITLE}</b>
              <span>Esc puts it away, and your flight waits for you</span>
              <button onClick={closeGame} aria-label="Put the game away (Esc)"><X size={16} weight="bold" /></button>
            </header>
            <iframe ref={frame} className="game-frame" title={TITLE} src="./dusk/index.html" allow="autoplay" onLoad={loaded} />
          </div>
        </div>
      )}
    </>
  )
}
