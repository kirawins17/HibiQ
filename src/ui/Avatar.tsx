import { memo } from 'react'
import { avatarSrc, type Backdrop } from '@/core/avatars'
import './avatar.css'

/**
 * The five vibe backdrops, drawn in SVG (no images): a soft sticker-book look that matches the
 * hand-drawn hamsters. Static, so they cost nothing per frame.
 */
function Backdrop({ id }: { id: Backdrop | 'none' }) {
  switch (id) {
    case 'none':
      return null
    case 'sunny':
      return (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <rect width="100" height="100" fill="#ffe7a3" />
          <g className="bd-rays" stroke="#ffcf4a" strokeWidth="6" strokeLinecap="round" opacity=".7">
            {Array.from({ length: 9 }, (_, i) => {
              const a = (Math.PI / 2) * (i / 8)
              return <line key={i} x1={100 - Math.cos(a) * 28} y1={Math.sin(a) * 28} x2={100 - Math.cos(a) * 62} y2={Math.sin(a) * 62} />
            })}
          </g>
          <circle cx="100" cy="0" r="22" fill="#ffb81f" />
          <ellipse className="bd-cloud" cx="22" cy="30" rx="14" ry="6" fill="#fff" opacity=".85" />
        </svg>
      )
    case 'night':
      return (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <linearGradient id="av-night" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#1b1f4b" />
              <stop offset="1" stopColor="#3b2f6b" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#av-night)" />
          <circle cx="80" cy="20" r="9" fill="#fff4c9" />
          <circle cx="84" cy="17" r="8" fill="#232657" />
          {[[14, 14, 1.6], [30, 28, 1], [52, 10, 1.3], [66, 38, 0.9], [10, 44, 1.1], [90, 50, 1], [40, 46, 0.8]].map(([x, y, r], i) => (
            <circle key={i} className="bd-star" style={{ animationDelay: `${i * -0.7}s` }} cx={x} cy={y} r={r} fill="#fff" opacity=".9" />
          ))}
        </svg>
      )
    case 'rainbow':
      return (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <rect width="100" height="100" fill="#f4f0ff" />
          {['#ffc4d6', '#ffe0b5', '#fff5b8', '#c9f2d0', '#c4e3ff', '#dccbff'].map((c, i) => (
            <circle key={c} className="bd-arc" style={{ animationDelay: `${i * -0.5}s` }} cx="50" cy="104" r={88 - i * 9} fill="none" stroke={c} strokeWidth="9" />
          ))}
        </svg>
      )
    case 'neon':
      return (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <rect width="100" height="100" fill="#140b1f" />
          <circle cx="50" cy="58" r="40" fill="none" stroke="#ff3d81" strokeWidth="3" opacity=".9" />
          <circle className="bd-glow" cx="50" cy="58" r="40" fill="none" stroke="#ff3d81" strokeWidth="9" opacity=".18" />
          <circle cx="50" cy="58" r="31" fill="none" stroke="#35e6ff" strokeWidth="2" opacity=".85" />
          <circle className="bd-glow b" cx="50" cy="58" r="31" fill="none" stroke="#35e6ff" strokeWidth="7" opacity=".15" />
        </svg>
      )
    case 'pink':
      return (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <rect width="100" height="100" fill="#ffd9e6" />
          {[[16, 18], [78, 14], [88, 46], [10, 56], [46, 8]].map(([x, y], i) => (
            <g key={i} className="bd-heart" style={{ animationDelay: `${i * -1.1}s` }}><path transform={`translate(${x} ${y}) scale(.5)`} d="M0 4 C0 -2 8 -2 8 4 C8 -2 16 -2 16 4 C16 10 8 14 8 16 C8 14 0 10 0 4Z" fill="#ff8fb3" opacity=".7" /></g>
          ))}
        </svg>
      )
  }
}

/** A backdrop alone (the backdrop chooser): animated with `live`, which pauses when off screen */
export function BackdropTile({ id, size = 44, live = false }: { id: Backdrop; size?: number; live?: boolean }) {
  return (
    <span className={`av av-${id} ${live ? 'av-live' : ''}`} style={{ '--av': `${size}px` } as React.CSSProperties} aria-hidden="true">
      <Backdrop id={id} />
    </span>
  )
}

/** A hamster on its backdrop, in a rounded square. Uses the 96 px file up to 48 px, the 256 px one above. */
export const Avatar = memo(function Avatar({ hamster, backdrop, size = 40, label, className = '' }: { hamster: string; backdrop: Backdrop | 'none'; size?: number; label?: string; className?: string }) {
  return (
    <span className={`av av-${backdrop} ${className}`} style={{ '--av': `${size}px` } as React.CSSProperties} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <Backdrop id={backdrop} />
      <img src={avatarSrc(hamster, size <= 48 ? 96 : 256)} srcSet={`${avatarSrc(hamster, 96)} 96w, ${avatarSrc(hamster, 256)} 256w`} sizes={`${size}px`} alt="" draggable={false} decoding="async" />
    </span>
  )
})
