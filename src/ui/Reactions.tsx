import { memo, useEffect, useState } from 'react'
import { useRoom } from '@/core/room'
import { Avatar } from '@/ui/Avatar'
import './room.css'

/** Room reactions float up the right edge for a few seconds: the sender's hamster and their emoji. */
function Reactions({ reduced }: { reduced: boolean }) {
  const reactions = useRoom((r) => r.reactions)
  const members = useRoom((r) => r.members)
  const [, tick] = useState(0)
  // drop finished ones from view without touching the store every frame
  useEffect(() => {
    if (!reactions.length) return
    const t = window.setTimeout(() => tick((n) => n + 1), 3200)
    return () => clearTimeout(t)
  }, [reactions])
  const now = performance.now()
  const shown = reactions.filter((r) => now - r.at < 3000)
  if (!shown.length) return null
  return (
    <div className={`reactions ${reduced ? 'still' : ''}`} aria-live="polite">
      {shown.map((r, i) => {
        const m = members.find((x) => x.id === r.from)
        return (
          <div key={r.id} className="reaction" style={{ '--i': i % 4 } as React.CSSProperties}>
            {m && <Avatar hamster={m.hamster} backdrop={m.backdrop} size={34} />}
            <span className="reaction-emoji" role="img" aria-label={`${m?.name ?? 'Someone'} reacted ${r.emoji}`}>{r.emoji}</span>
          </div>
        )
      })}
    </div>
  )
}

export default memo(Reactions)
