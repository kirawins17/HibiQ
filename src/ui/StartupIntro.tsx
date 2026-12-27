import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { clock } from '@/core/clock'
import { useSettings } from '@/state/settings'
import { CALM, drawScene, H, makeScene, Q_MID, qScale, T, W, type Scene } from './intro/scene'
import './intro.css'
import { save } from '@/state/save'

/**
 * The cold-start film (src/ui/intro/): square bits gather into the HibiQ logo, the camera flies into its
 * red Q, and on the other side the Q takes the word's place in "Into the Q", then "Ready to Q the music",
 * as the app opens behind it. Once per app start, off in Settings.
 *
 * The first one ever is shown whole, with a Skip button after a second. After that any key or click ends
 * it at once. With reduced motion the line simply fades into the app. If it cannot be drawn,
 * the app is simply there.
 */
const SEEN = 'hibiq.intro-played'
/** kept between starts: this listener has seen it before */
const KNOWN = 'hibiq.intro-known'
const LOGO = `${import.meta.env.BASE_URL}brand/hibiq-logo-640.webp`

function introWanted() {
  if (location.hash === '#mini') return false
  if (sessionStorage.getItem(SEEN)) return false
  if (!useSettings.getState().startupIntro) return false
  // automated test runs skip it unless they ask for it
  if (navigator.webdriver && localStorage.getItem('hibiq.force-intro') !== '1') return false
  return true
}

/** pixel ratios to fall back to, finest first, when frames come late */
const RATIOS = [1.5, 1, 0.7]

export default function StartupIntro({ reduced }: { reduced: boolean }) {
  const [on, setOn] = useState(introWanted)
  const [skip, setSkip] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const line = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const leave = useRef(() => {})

  useEffect(() => {
    if (!on) return
    sessionStorage.setItem(SEEN, '1')
    const known = localStorage.getItem(KNOWN) === '1'
    const app = document.getElementById('root')!
    let raf = 0, over = false, leaving = false, t = 0, last = 0
    let scene: Scene | null = null
    const g = cv.current!.getContext('2d')!
    const words = line.current!
    const say = (what: '' | 'into' | 'ready' | 'gone') => void (words.dataset.say !== what && (words.dataset.say = what))
    let sound: { cue(t: number): void; stop(fast?: boolean): void } | null = null
    const end = () => { if (!over) { save(KNOWN, '1'); setOn(false) } }
    // the app is not drawn at all until the film lifts: a live page behind it cost more than the film
    const hide = (on: boolean) => {
      app.style.visibility = on ? 'hidden' : ''
      box.current!.toggleAttribute('data-lift', !on)
    }
    hide(true)
    leave.current = () => {
      if (leaving) return
      leaving = true
      cancelAnimationFrame(raf)
      app.style.visibility = ''
      sound?.stop(true)
      box.current!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-out', fill: 'forwards' }).onfinish = end
    }

    // keys and clicks belong to the film while it runs: Space must not also pause the song behind it
    const press = (e: Event) => {
      const onSkip = e.target === button.current
      if (e instanceof KeyboardEvent) {
        if (e.ctrlKey || e.altKey || e.metaKey) return
        if (onSkip && (e.key === 'Enter' || e.key === ' ')) return
        if (e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); button.current?.focus(); return }
      } else if (onSkip) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (known || (e instanceof KeyboardEvent && e.key === 'Escape' && t > 1000)) leave.current()
    }
    const still = (e: WheelEvent) => e.preventDefault()
    addEventListener('pointerdown', press, true)
    addEventListener('keydown', press, true)
    addEventListener('wheel', still, { passive: false, capture: true })

    let step = 0
    const late: number[] = []
    let spot = { x: 0, y: 0, s: 1 }, vw = 0, vh = 0, ratio = 1
    const size = () => {
      vw = innerWidth
      vh = innerHeight
      ratio = Math.min(devicePixelRatio || 1, RATIOS[step])
      cv.current!.width = Math.round(vw * ratio)
      cv.current!.height = Math.round(vh * ratio)
      // it gathers where the start page shows the logo
      const r = document.querySelector('.connect-mark img')?.getBoundingClientRect()
      const w = Math.min(820, vw * 0.74)
      spot = r && r.width > 40 ? { x: r.left, y: r.top, s: r.width / W } : { x: (vw - w) / 2, y: vh / 2 - (w * H) / W / 2, s: w / W }
      // the words stand either side of the Q's ring and tail
      const s = qScale(vw, vh)
      words.style.setProperty('--left', `${(Q_MID.x - 398) * s}px`)
      words.style.setProperty('--right', `${(612 - Q_MID.x) * s}px`)
    }
    addEventListener('resize', size)

    const frame = (now: number) => {
      const dt = last ? Math.min(60, now - last) : 16
      if (last && now - last < 400) late.push(now - last)
      last = now
      t += dt
      const lift = reduced ? CALM.lift : T.lift
      if (t >= lift) hide(false)
      if (reduced) {
        // the finished Q and its line, held still
        drawScene(g, scene!, T.ready + 420, vw, vh, ratio, spot)
        box.current!.style.opacity = String(1 - Math.min(1, Math.max(0, (t - lift) / (CALM.end - lift))))
        say(t < 200 ? '' : t < lift ? 'ready' : 'gone')
      } else {
        // late frames: fewer pixels, not fewer pictures
        if (late.length >= 24) {
          late.sort((a, b) => a - b)
          if (late[12] > 21 && step < RATIOS.length - 1) { step++; size() }
          late.length = 0
        }
        drawScene(g, scene!, t, vw, vh, ratio, spot)
        say(t < T.out + 90 ? '' : t < T.ready ? 'into' : t < lift ? 'ready' : 'gone')
        sound?.cue(t)
        setSkip(t > 1000 && t < lift - 400)
      }
      if (t >= (reduced ? CALM.end : T.end)) return end()
      raf = requestAnimationFrame(frame)
    }
    const guard = window.setTimeout(end, T.end * 2.9 + 6000) // never stand in the way
    void (async () => {
      try {
        const img = new Image()
        img.src = LOGO
        const [{ filmSound }] = await Promise.all([import('./intro/sound'), img.decode()])
        if (over || leaving) return
        size()
        scene = makeScene(img)
        // a song that is already playing keeps the room to itself
        if (!reduced && useSettings.getState().introSound && !clock.isPlaying()) sound = filmSound()
        raf = requestAnimationFrame(frame)
      } catch (e) {
        window.hibiq?.log?.(`startup film: ${(e as Error)?.message}`)
        leave.current()
      }
    })()
    return () => {
      over = true
      cancelAnimationFrame(raf)
      clearTimeout(guard)
      app.style.visibility = ''
      if (!leaving) sound?.stop()
      removeEventListener('resize', size)
      removeEventListener('pointerdown', press, true)
      removeEventListener('keydown', press, true)
      removeEventListener('wheel', still, true)
    }
  }, [on, reduced])

  if (!on) return null
  // outside the app's own element: that one is hidden while the film runs
  return createPortal(
    <div ref={box} className={`startup-intro ${reduced ? 'calm' : ''}`}>
      <canvas ref={cv} aria-hidden="true" />
      <div ref={line} className="intro-line" aria-hidden="true">
        <p className="before"><span className="a">Into the</span><span className="b">Ready to</span></p>
        <p className="after"><span className="b">the music</span></p>
      </div>
      {!reduced && <button ref={button} className="intro-skip" data-on={skip || undefined} tabIndex={skip ? 0 : -1} aria-hidden={!skip} onClick={() => leave.current()}>Skip</button>}
    </div>,
    document.body,
  )
}
