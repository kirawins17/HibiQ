import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp } from '@phosphor-icons/react'
import { baseVars, inGap, useActiveIndex, useFrame, type StyleProps } from './shared'
import { clock } from '@/core/clock'
import { analyze } from '@/core/lyrics/analysis'
import { lineEmoji } from '@/core/lyrics/emoji'
import { coverFallback } from '@/core/palette'
import { ScreenEffect } from './msgfx'
import { planFx, type ScreenFx } from './msglex'
import { useMyName } from '@/core/identity'
import './messages.css'
import './messages-fx.css'

const TAPBACKS = ['❤️', '👍', '👎', '😂', '‼️', '❓']
const TAIL = 'M0 0v14c0 3.3 2.5 6 6.7 6.9 1.7.4 3.5.2 5.3-.6-3.1-1.2-5-4-5-7.3V0z' // the iOS bubble hook

/**
 * Messages: the song as an iMessage conversation, without the phone. A tall column as wide as the
 * player bar; the lyric bubbles pop in on their own. Each section of the song switches speaker
 * (blue sent on the right, grey received on the left) with iOS tails on the last bubble of a run, a
 * typing indicator in the gaps and an emoji on lines that name something. It's interactive:
 * double-click (or long-press) a bubble for a tapback, and type in the field to send your own.
 */
export default function Reel({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const root = useRef<HTMLDivElement>(null)
  const gapRef = useRef<HTMLDivElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const me = useMyName()
  const [taps, setTaps] = useState<Record<string, string>>({})
  const [picker, setPicker] = useState<string | null>(null)
  const [mine, setMine] = useState<{ id: number; after: number; text: string }[]>([])
  const [draft, setDraft] = useState('')
  // message effects: what each line says picks a screen effect, a bubble entrance, an auto tapback
  const fxs = useMemo(() => planFx(lines), [lines])
  const [screen, setScreen] = useState<{ fx: ScreenFx | null; id: number; variant: number }>({ fx: null, id: 0, variant: 0 })
  const lastFx = useRef(0)
  useEffect(() => {
    const f = fxs[active]
    if (!f?.screen || (window as unknown as { __reelFxLock?: boolean }).__reelFxLock) return
    // planFx already spaces screen effects by line; this only guards against seek spam
    if (performance.now() - lastFx.current < 2500) return
    lastFx.current = performance.now()
    setScreen({ fx: f.screen, id: active, variant: f.variant })
  }, [active, fxs])
  // dev and test hook: play any screen effect on demand
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as { __reelFx?: (fx: ScreenFx, variant?: number) => void }
    w.__reelFx = (fx, variant = 0) => setScreen((s) => ({ fx, id: s.id + 1000, variant }))
    return () => { delete w.__reelFx }
  }, [])
  const artistName = (track.artist.split(/,|&| feat\.? | x /i)[0] || track.artist).trim()
  const cover = track.artUrl ?? coverFallback(palette, track.id)

  useFrame((t) => {
    const el = root.current?.querySelector<HTMLElement>('[data-active="true"]')
    if (el) {
      const line = lines[Number(el.dataset.idx)]
      const words = el.querySelectorAll<HTMLElement>('.rw')
      line.words.forEach((w, j) => words[j]?.classList.toggle('on', t >= w.start))
      // invisible ink clears once the line starts being sung
      el.classList.toggle('unveil', t >= (line.words[0]?.start ?? 0) + 0.4)
    }
    gapRef.current?.classList.toggle('show', inGap(lines, active, t))
  })
  useEffect(() => {
    if (!picker) return
    const close = (e: KeyboardEvent | PointerEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as HTMLElement).closest('.imsg-picker')) setPicker(null)
    }
    addEventListener('keydown', close)
    addEventListener('pointerdown', close)
    return () => {
      removeEventListener('keydown', close)
      removeEventListener('pointerdown', close)
    }
  }, [picker])

  const count = Math.max(5, settings.lines + 4)
  const from = Math.max(0, active - count)
  const cues = analyze(lyrics)
  // a conversation: each new section of the song switches speaker
  const sideOf = (i: number) => {
    let n = 0
    for (let k = 0; k <= i; k++) if (cues[k]?.sectionStart) n++
    return n % 2 === 0 ? 'recv' : 'sent'
  }
  type Item = { key: string; side: 'sent' | 'recv'; line?: number; text?: string; mine?: boolean }
  const items: Item[] = []
  if (active >= 0)
    for (let i = from; i <= active; i++) {
      items.push({ key: `l${i}`, side: sideOf(i), line: i })
      for (const m of mine) if (m.after === i) items.push({ key: `m${m.id}`, side: 'sent', text: m.text, mine: true })
    }
  const spring = reduced ? { duration: 0 } : { type: 'spring' as const, stiffness: 420 / settings.motion ** 0.5, damping: 34, mass: 0.85 }
  const lastSent = [...items].reverse().find((it) => it.side === 'sent')?.key
  const send = () => {
    const text = draft.trim().slice(0, 300)
    if (!text) return
    setMine((m) => [...m, { id: Date.now(), after: Math.max(0, active), text }])
    setDraft('')
  }
  let pressTimer = 0

  return (
    <div ref={root} className="reel imsg" style={baseVars(settings, palette)}>
      <ScreenEffect fx={screen.fx} id={screen.id} variant={screen.variant} reduced={reduced} album={[palette.vivid, palette.vivid2]} />
      <div className="imsg-col">
        {/* the conversation is with the artist: their cover as the contact photo, their name under it */}
        <header className="imsg-contact2">
          <img src={cover} alt="" />
          <b>{artistName}</b>
        </header>
        <div ref={thread} className="imsg-thread">
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((it, n) => {
              const next = items[n + 1]
              const tail = !next || next.side !== it.side
              const l = it.line !== undefined ? lines[it.line] : null
              const isActive = it.line === active
              const emoji = l && !isActive ? lineEmoji(l.words) : null
              return (
                <motion.div
                  key={it.key}
                  layout
                  className={`imsg-row ${it.side}`}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 22, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: -24 }}
                  transition={spring}
                >
                  {it.mine && <p className="imsg-from">{me}</p>}
                  <div
                    data-idx={it.line}
                    data-active={isActive}
                    className={`imsg-bubble ${it.side} ${tail ? 'tail' : ''} ${l?.kind === 'backing' ? 'backing' : ''} ${it.mine ? 'mine' : ''} ${l && !reduced && fxs[it.line!]?.bubble ? 'fx-' + fxs[it.line!].bubble : ''}`}
                    dir="auto"
                    tabIndex={0}
                    role="button"
                    aria-label="Message. Double-click or press Enter to react."
                    onDoubleClick={() => setPicker(it.key)}
                    onKeyDown={(e) => e.key === 'Enter' && setPicker(it.key)}
                    onPointerDown={() => (pressTimer = window.setTimeout(() => setPicker(it.key), 500))}
                    onPointerUp={() => clearTimeout(pressTimer)}
                    onPointerLeave={() => clearTimeout(pressTimer)}
                  >
                    {l
                      ? l.words.map((w, j) => (
                          <span key={j} className={`rw ${isActive && clock.now() < w.start ? '' : 'on'} ${w.sp === false ? 'tight' : ''}`}>
                            {w.text}
                          </span>
                        ))
                      : it.text}
                    {emoji && <span className="imsg-emoji" aria-hidden="true">{emoji}</span>}
                    {tail && <svg className="imsg-tail" viewBox="0 0 12 21" aria-hidden="true"><path d={TAIL} /></svg>}
                    {(taps[it.key] ?? (l && !isActive ? fxs[it.line!]?.tap ?? '' : '')) && (
                      <span className="imsg-tapback" aria-label={`Reacted ${taps[it.key] ?? fxs[it.line!]?.tap}`}>{taps[it.key] ?? fxs[it.line!]?.tap}</span>
                    )}
                    {picker === it.key && (
                      <span className="imsg-picker" role="menu">
                        {TAPBACKS.map((e) => (
                          <button key={e} role="menuitem" className={taps[it.key] === e ? 'on' : ''} aria-label={`React ${e}`}
                            onClick={(ev) => { ev.stopPropagation(); setTaps((t) => ({ ...t, [it.key]: t[it.key] === e ? '' : e })); setPicker(null) }}>
                            {e}
                          </button>
                        ))}
                      </span>
                    )}
                  </div>
                  {it.key === lastSent && <p className="imsg-receipt">{isActive || it.mine ? 'Delivered' : 'Read'}</p>}
                </motion.div>
              )
            })}
          </AnimatePresence>
          <div ref={gapRef} className="imsg-typing" aria-hidden="true">
            <i /> <i /> <i />
          </div>
        </div>
        <form className="imsg-compose" onSubmit={(e) => { e.preventDefault(); send() }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="iMessage" aria-label="Send a message" maxLength={300} />
          <button type="submit" disabled={!draft.trim()} aria-label="Send"><ArrowUp size={16} weight="bold" /></button>
        </form>
      </div>
    </div>
  )
}
