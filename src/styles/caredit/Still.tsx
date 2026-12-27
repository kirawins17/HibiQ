import { useEffect, useRef, useState, type RefObject } from 'react'
import { lowPower } from '@/core/screen'
import { quality } from '@/core/gpu'
import { Deck } from './pool'
import { createSift, type Plate, type Sift } from './sift'
import { STILLS, type StillPhoto } from './stills'

/**
 * Still: one photo at a time with real depth (sift.ts): the car, the ground and what stands behind
 * them move apart as the pointer moves, the picture leans like a curved sheet, light shafts drift
 * across, and it pushes in slowly. A new photo arrives over the old one with its layers assembling.
 * A click (or Space on the button) deals another; the deck never repeats one back to back. A few
 * photos are always decoded ahead, so even quick clicks each change the picture at once.
 * Edits uses it too: `held` keeps it dark and idle behind the video until a photo has to hold the screen.
 * Without WebGL, or with reduced motion, the photo is flat.
 */
const PUSH_S = 26
const FADE_S = 0.3
const AHEAD = 4

type Dealt = StillPhoto & { plate: Plate }
const decoded = async (src: string) => {
  if (typeof createImageBitmap === 'function') return createImageBitmap(await (await fetch(src)).blob())
  const im = new Image()
  im.src = src
  await im.decode?.().catch(() => {}) // jsdom has no decode()
  return im
}
const prepare = async (n: StillPhoto): Promise<Dealt> => {
  const [pic, depth] = await Promise.all([decoded(n.src), decoded(n.depth).catch(() => null)])
  return { ...n, plate: { pic, depth } }
}
const free = (d: Dealt) => {
  for (const x of [d.plate.pic, d.plate.depth]) if (x && 'close' in x) x.close()
}

export default function Still({ reduced, playing, held = false, onNow, next }: { reduced: boolean; playing: boolean; held?: boolean; onNow: (s: StillPhoto) => void; next?: RefObject<(() => void) | null> }) {
  const [cur, setCur] = useState<StillPhoto | null>(null)
  const [flat, setFlat] = useState(false) // no WebGL: plain image
  const host = useRef<HTMLButtonElement>(null)
  const cb = useRef(onNow)
  const live = useRef({ playing, reduced, held })
  const api = useRef<{ show: (p: Plate) => void; kick: () => void; lean: (x: number, y: number) => void } | null>(null)
  const shelf = useRef<{ ready: Dealt[]; coming: number; wanted: number; fill: () => void; deal: () => void } | null>(null)
  useEffect(() => {
    cb.current = onNow
    live.current = { playing, reduced, held }
    api.current?.kick()
  })
  useEffect(() => {
    if (cur) cb.current(cur)
  }, [cur])

  useEffect(() => {
    // made here, not in the JSX: a remounted effect (dev StrictMode) must not reuse a canvas whose context was released
    const cv = document.createElement('canvas')
    cv.className = 'still-gl'
    cv.setAttribute('aria-hidden', 'true')
    host.current!.prepend(cv)
    const low = lowPower() || quality.tier === 2
    const sift: Sift | null = createSift(cv, low ? 8 : 12)
    if (!sift) {
      cv.remove()
      setFlat(true) // eslint-disable-line react/set-state-in-effect
      return
    }
    const cap = low ? 1024 : 1600
    let raf = 0
    let last = 0
    let tt = 0 // seconds of playing time since this photo arrived
    let age = 0 // seconds since it arrived (the assemble)
    let lx = 0, ly = 0, tx = 0, ty = 0 // pointer lean, eased
    let img: Plate | null = null
    let dirty = true
    const size = () => {
      const r = cv.getBoundingClientRect()
      const k = Math.min(1, cap / Math.max(1, r.width))
      sift.resize(Math.max(2, Math.round(r.width * k)), Math.max(2, Math.round(r.height * k)))
      dirty = true
    }
    const ro = new ResizeObserver(size)
    ro.observe(cv)
    size()
    const frame = (now: number) => {
      raf = 0
      if (!img || live.current.held) return
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const { playing: on, reduced: calm } = live.current
      if (on && !calm) tt += dt
      if (!calm) age = Math.min(FADE_S + 1.5, age + dt)
      else age = FADE_S + 1.5
      const e = 1 - Math.exp(-dt * 4)
      const moved = Math.abs(tx - lx) + Math.abs(ty - ly) > 0.0005
      if (moved) {
        lx += (tx - lx) * e
        ly += (ty - ly) * e
      }
      const fade = calm ? 1 : Math.min(1, age / FADE_S)
      const settle = calm ? 0 : Math.max(0, 1 - age / (FADE_S + 1)) // layers assemble on arrival
      // the viewer sways slowly on their own and follows the pointer
      const x = calm ? 0 : Math.sin(tt * 0.31) * 0.34 + lx * 1.7
      const y = calm ? 0 : Math.sin(tt * 0.23 + 1) * 0.22 + ly * 1.5
      sift.draw({
        zoom: 1.075 + 0.045 * Math.min(1, tt / PUSH_S),
        viewX: x,
        viewY: y,
        offX: settle * settle * -0.05,
        offY: settle * settle * 0.018,
        mix: 0.7 * settle,
        fade: 1 - (1 - fade) * (1 - fade),
        time: calm ? 4 : tt + 4,
      })
      dirty = false
      if ((on && !calm) || (moved && !calm) || age < FADE_S + 1.5) raf = requestAnimationFrame(frame)
    }
    const kick = () => {
      if (!raf && img && !live.current.held) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }
    api.current = {
      show: (im) => {
        img = im
        sift.setImage(im)
        tt = 0
        age = 0
        dirty = true
        kick()
      },
      kick: () => (dirty || live.current.playing) && kick(),
      lean: (x, y) => {
        tx = x
        ty = y
        kick()
      },
    }
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      cv.remove()
      api.current = null
      sift.dispose()
    }
  }, [])

  // the photos to come, decoded ahead; an empty shelf owes the next one that lands
  useEffect(() => {
    let dead = false
    const deck = new Deck(STILLS.map((x) => x.id), 'hibiq.stills.deck')
    const put = (d: Dealt) => {
      api.current?.show(d.plate)
      free(d)
      setCur(d)
    }
    const me = {
      ready: [] as Dealt[],
      coming: 0,
      wanted: 1,
      fill: () => {
        while (me.ready.length + me.coming < AHEAD) {
          const id = deck.next()
          me.coming++
          void prepare(STILLS.find((x) => x.id === id) ?? STILLS[0]).then((d) => {
            me.coming--
            if (dead) return free(d)
            if (me.wanted) {
              me.wanted = 0
              put(d)
              me.fill()
            } else me.ready.push(d)
          }, () => { me.coming-- })
        }
      },
      deal: () => {
        const d = me.ready.shift()
        if (d) put(d)
        else me.wanted = 1
        me.fill()
      },
    }
    shelf.current = me
    me.fill()
    return () => {
      dead = true
      me.ready.forEach(free)
      shelf.current = null
    }
  }, [])
  const another = () => shelf.current?.deal()
  useEffect(() => {
    if (!next) return
    next.current = another
    return () => {
      next.current = null
    }
  })
  const lean = (e: React.PointerEvent) => {
    if (reduced) return
    api.current?.lean(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5)
  }
  return (
    <button ref={host} type="button" tabIndex={held ? -1 : 0} aria-hidden={held || undefined} className={`still ${held ? 'behind' : ''} ${reduced ? 'reduced' : ''} ${playing ? '' : 'held'}`} onClick={another} onPointerMove={lean} onPointerLeave={() => api.current?.lean(0, 0)} aria-label={`Show another car. Now: ${cur?.car ?? ''}`}>
      {flat && cur && <img key={cur.id} className="still-flat" src={cur.src} alt="" draggable={false} />}
    </button>
  )
}
