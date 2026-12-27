import { useState } from 'react'
import { Heart } from '@phosphor-icons/react'
import { toggleLike } from '@/core/taste'
import { mark } from '@/state/actionFx'
import './like.css'

/** the heart: it squeezes, fills and throws off sparks in the cover's colours; unliking just lets go */
export default function LikeButton({ song, liked }: { song: { title: string; artist: string; id: string }; liked: boolean }) {
  // only a press plays the animation, not a song change that happens to land on a liked song
  const [beat, setBeat] = useState<{ n: number; on: boolean; id: string } | null>(null)
  const press = () => {
    toggleLike(song)
    setBeat((b) => ({ n: (b?.n ?? 0) + 1, on: !liked, id: song.id }))
    mark(liked ? 'Unliked' : 'Liked', liked ? 'heart-off' : 'heart')
  }
  const show = beat?.id === song.id ? beat : null
  return (
    <button className={`tbtn small like ${liked ? 'on' : ''}`} aria-label={liked ? 'Unlike' : 'Like'} title={liked ? 'Unlike' : 'Like'} aria-pressed={liked} onClick={press}>
      <span key={show?.n ?? 0} className={`lk ${show ? (show.on ? 'lk-on' : 'lk-off') : ''}`}>
        <Heart size={18} weight={liked ? 'fill' : 'bold'} />
        {show?.on && (
          <span className="lk-burst" aria-hidden="true">
            <b />
            {Array.from({ length: 9 }, (_, i) => <i key={i} style={{ '--a': `${i * 40 + 8}deg`, '--d': `${i % 2 ? 19 : 25}px` } as React.CSSProperties} />)}
          </span>
        )}
      </span>
    </button>
  )
}
