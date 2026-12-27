import { animate, motion, useMotionValue, useSpring, useTransform } from 'motion/react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useArtCrop } from '@/core/artBox'
import { levels } from '@/core/audio'
import { trackCredits } from '@/core/meta'
import { coverFallback, type Palette } from '@/core/palette'
import type { Lyrics, Track } from '@/core/lyrics/types'
import { useFrame } from '@/styles/shared'
import AlbumLines from '@/ui/AlbumLines'
import AlbumWater from '@/ui/AlbumWater'

/**
 * Album view: the cover alone, big and centred, floating with a soft 3D tilt toward the pointer
 * and lit from outside: a light in the cover's own colours follows the pointer round the edge, drifts
 * on its own when the pointer rests, and breathes with the music (after the spotlight-card component). It floats on the
 * Koi pond's water, and the words fill in under it. The view stays until the cover itself is pressed (or V, Esc and the
 * player's cover button); the water moves by itself. All the atmosphere (stars, snow, dust, rain on the glass) is drawn on
 * top of it by the overlay, like weather in front of a record sleeve.
 */
export default function AlbumView({ track, lyrics, palette, reduced, onClose }: { track: Track; lyrics: Lyrics | null; palette: Palette; reduced: boolean; onClose: () => void }) {
  const art = track.artUrl ?? coverFallback(palette, track.id)
  const crop = useArtCrop(art)
  const cover = useRef<HTMLButtonElement>(null)
  const [glow, glow2] = palette.glow ?? [palette.vivid, palette.vivid2]
  const aim = useRef({ x: 0.1, y: 0 })
  const lit = useRef({ x: 0.1, y: 0 })
  const moved = useRef(-1e6)
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  // the cover grows out of the player's cover button and shrinks back into it, as the card in the
  // owner's reference reel falls back into its tile while the glass sweeps
  const fx = useMotionValue(0), fy = useMotionValue(0), fs = useMotionValue(reduced ? 1 : 0.86), fo = useMotionValue(0)
  /** the way from here to the cover in the player, measured when it is needed */
  const dock = () => {
    const c = cover.current, v = c?.offsetParent as HTMLElement | null
    const d = document.querySelector('.dock-art, .rd-art, .cp-press')?.getBoundingClientRect()
    if (!c || !v || !d?.width) return null
    const r = v.getBoundingClientRect()
    const cx = r.left + c.offsetLeft + c.offsetWidth / 2, cy = r.top + c.offsetTop + c.offsetHeight / 2
    return { x: d.left + d.width / 2 - cx, y: d.top + d.height / 2 - cy, scale: Math.max(0.06, d.width / Math.max(1, c.offsetWidth)) }
  }
  useLayoutEffect(() => {
    const k = dock()
    if (reduced || !k) {
      const a = [animate(fo, 1, { duration: 0.45 }), animate(fs, 1, { type: 'spring', stiffness: 140, damping: 20 })]
      return () => a.forEach((x) => x.stop())
    }
    fx.set(k.x); fy.set(k.y); fs.set(k.scale)
    // the cover lands as the glass clears (GlassSwap: 1.35 s)
    const fly = { duration: 1.05, delay: 0.25, ease: [0.22, 1, 0.36, 1] as const }
    const a = [animate(fx, 0, fly), animate(fy, 0, fly), animate(fs, 1, fly), animate(fo, 1, { duration: 0.5, delay: 0.2 })]
    return () => a.forEach((x) => x.stop())
  }, [fx, fy, fs, fo, reduced]) // eslint-disable-line react-hooks/exhaustive-deps
  // a variant, not a plain `exit`: that one is fixed at the last render, before the way back is known
  const away = () => {
    const k = reduced ? null : dock()
    return { ...(k ? { ...k, opacity: [1, 1, 0] } : { opacity: 0, scale: reduced ? 1 : 0.9 }), transition: { duration: reduced ? 0.3 : 1.05, ease: [0.3, 0, 0.2, 1] as const } }
  }
  const rx = useSpring(useTransform(my, [-1, 1], [7, -7]), { stiffness: 120, damping: 18 })
  const ry = useSpring(useTransform(mx, [-1, 1], [-9, 9]), { stiffness: 120, damping: 18 })

  useEffect(() => {
    if (reduced) return
    const move = (e: PointerEvent) => {
      moved.current = performance.now()
      const r = cover.current?.getBoundingClientRect()
      if (r?.width) aim.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
      mx.set((e.clientX / innerWidth) * 2 - 1)
      my.set((e.clientY / innerHeight) * 2 - 1)
    }
    addEventListener('pointermove', move)
    return () => removeEventListener('pointermove', move)
  }, [mx, my, reduced])

  useFrame(() => {
    const el = cover.current
    if (!el || reduced) return
    el.style.setProperty('--pulse', (levels.beat * 0.012 + levels.energy * 0.01).toFixed(4))
    el.style.setProperty('--lift', (0.72 + Math.min(0.28, levels.energy * 0.35 + levels.beat * 0.16)).toFixed(3))
    const now = performance.now()
    if (now - moved.current > 2600) aim.current = { x: 0.5 + Math.cos(now / 4200) * 0.6, y: 0.5 + Math.sin(now / 4200) * 0.6 }
    // the light stays just at the cover's edge however far away the pointer is
    const keep = (v: number) => Math.max(-0.06, Math.min(1.06, v))
    lit.current.x += (keep(aim.current.x) - lit.current.x) * 0.09
    lit.current.y += (keep(aim.current.y) - lit.current.y) * 0.09
    el.style.setProperty('--x', `${(lit.current.x * 100).toFixed(2)}%`)
    el.style.setProperty('--y', `${(lit.current.y * 100).toFixed(2)}%`)
    const mix = Math.max(0, Math.min(1, lit.current.x))
    el.style.setProperty('--mix', `${(mix * 100).toFixed(1)}%`)
    el.style.setProperty('--mixn', mix.toFixed(3))
  })

  return (
    <motion.div className="album-view" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: reduced ? 0.3 : 1.25 } }} transition={{ duration: 0.45 }}>
      <AlbumWater art={art} tint={glow} reduced={reduced} />
      <motion.button
        ref={cover}
        type="button"
        className="av-cover"
        aria-label="Back to lyrics"
        onClick={onClose}
        // Space and Enter press this button; App's own Space would pause the song as well
        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation() }}
        style={{ rotateX: rx, rotateY: ry, x: fx, y: fy, scale: fs, opacity: fo, '--glow': glow, '--glow2': glow2 } as never}
        variants={{ away }}
        exit="away"
      >
        <span className="av-light" aria-hidden="true" />
        <img src={art} alt="" style={crop} draggable={false} />
        <span className="av-sheen" aria-hidden="true" />
        <span className="av-rim" aria-hidden="true" />
      </motion.button>
      <div className="av-meta">
        <p className="av-title">{track.title}</p>
        <p className="av-artist">{trackCredits(track)}{track.album ? ` · ${track.album}` : ''}</p>
        {!!lyrics?.lines.length && <AlbumLines key={track.id} lines={lyrics.lines} reduced={reduced} />}
      </div>
    </motion.div>
  )
}
