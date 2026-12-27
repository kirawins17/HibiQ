import { useEffect, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { CaretLineDown, Minus, Plus, YoutubeLogo } from '@phosphor-icons/react'
import { usePlayback } from '@/state/playback'
import { useIntents } from '@/state/intents'
import { usePlayer } from './player'
import { publishKeepOut } from '../ytRect'
import { canResize, headEl, homeEl, makeRoom, resize, setTucked, useTile, windowEl } from './tile'

/** The YouTube mini player's title row and colours; the window itself lives in tile.ts. */
export default function YtTile({ reduced }: { reduced: boolean }) {
  const active = usePlayer((s) => s.active)
  const playing = usePlayer((s) => s.playing)
  const blending = usePlayer((s) => s.blend.phase === 'blending')
  const song = usePlayer((s) => s.queue[s.index])
  const palette = usePlayback((s) => s.palette)
  const queueOpen = useIntents((s) => s.queueOpen)
  const searchOpen = useIntents((s) => s.searchOpen)
  const { w, tucked } = useTile()

  useEffect(() => {
    if (!active) return
    const el = windowEl()
    el.style.setProperty('--yt-tint', palette.vivid)
    el.style.setProperty('--yt-tint2', palette.vivid2)
  }, [active, palette])
  useEffect(() => {
    if (!active) return
    const el = windowEl()
    el.toggleAttribute('data-playing', playing && !reduced)
    el.toggleAttribute('data-blending', blending)
  }, [active, playing, blending, reduced])
  // the queue opens where the window usually sits, and search over the middle: step aside for them
  useEffect(() => {
    if (!active) return
    const t = requestAnimationFrame(() => makeRoom(searchOpen ? searchBox() : queueOpen ? boxOf('.sp-queue') : null))
    return () => cancelAnimationFrame(t)
  }, [active, queueOpen, searchOpen])

  // the menu, the palette, the Cast dialog and the notices keep out of the window: tell them where it is
  useEffect(() => {
    const root = document.documentElement
    if (!active) {
      publishKeepOut(root, null)
      return
    }
    const el = windowEl()
    let later = 0
    const read = () => {
      const r = el.getBoundingClientRect()
      const shown = !useTile.getState().tucked && document.body.dataset.ytOn === '1' && getComputedStyle(el).visibility !== 'hidden'
      publishKeepOut(root, shown ? { x: r.x, y: r.y, w: r.width, h: r.height } : null)
    }
    // again once the window has finished gliding to its new place
    const soon = () => { read(); clearTimeout(later); later = window.setTimeout(read, 700) }
    soon()
    const off = useTile.subscribe(soon)
    addEventListener('resize', soon)
    const mo = new MutationObserver(soon) // the window shows and hides through body[data-yt-on]
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-yt-on'] })
    return () => { off(); mo.disconnect(); removeEventListener('resize', soon); clearTimeout(later); publishKeepOut(root, null) }
  }, [active, queueOpen])

  if (!active) return null
  return (
    <>
      {createPortal(
        <>
          <span className="yt-name" title="Drag to move">{song?.title ?? 'YouTube'}</span>
          <button type="button" onClick={() => resize(-1)} disabled={!canResize(-1, w)} aria-label="Make the video smaller" title="Smaller"><Minus size={15} weight="bold" /></button>
          <button type="button" onClick={() => resize(1)} disabled={!canResize(1, w)} aria-label="Make the video bigger" title="Bigger"><Plus size={15} weight="bold" /></button>
          <button type="button" onClick={() => setTucked(true)} aria-label="Hide the video in the bar" title="Hide in the bar"><CaretLineDown size={16} weight="bold" /></button>
        </>,
        headEl(),
      )}
      {tucked && <StrayButton />}
    </>
  )
}

/** the search sheet at its full height: it grows as songs come in */
function searchBox(): DOMRect | null {
  const r = document.querySelector('.sp-sheet')?.getBoundingClientRect()
  return r ? new DOMRect(r.left, r.top, r.width, Math.min(640, innerHeight * 0.78)) : null
}

/** where a panel will rest (its opening animation scales it, which getBoundingClientRect would include) */
function boxOf(sel: string) {
  const el = document.querySelector<HTMLElement>(sel)
  return el && new DOMRect(el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight)
}
const never = (cb: () => void) => {
  const t = window.setInterval(cb, 600)
  return () => clearInterval(t)
}
/** the Circle and Retro players (and very narrow windows) have no video button: show one by itself */
function StrayButton() {
  const missing = useSyncExternalStore(never, () => !homeEl() || homeEl()!.classList.contains('yt-stray'))
  if (!missing) return null
  return (
    <button type="button" className="yt-stray" data-yt-home onClick={() => setTucked(false)} aria-label="Show the video" title="Show the video">
      <YoutubeLogo size={22} weight="fill" />
    </button>
  )
}
