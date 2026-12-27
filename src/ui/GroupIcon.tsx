import { memo, useEffect, useRef, useState } from 'react'
import { UsersThree } from '@phosphor-icons/react'
import { useRoom } from '@/core/room'
import { Avatar } from './Avatar'
import './groupIcon.css'

/** Top right, in HibiQ and over Vespera: there while the group has more than one person. Hover, focus or tap shows who. */
function GroupIcon() {
  const members = useRoom((r) => (r.status === 'live' || r.status === 'reconnecting' ? r.members : null))
  const me = useRoom((r) => r.me)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const there = !!members && members.length > 1
  useEffect(() => void (!there && setOpen(false)), [there])
  if (!members || !there) return null
  return (
    <div
      className="group-icon" ref={box} data-open={open || undefined}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)} onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
      onBlur={(e) => !box.current?.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } }}
    >
      <button className="gi-btn" aria-expanded={open} aria-label={`${members.length} people in the group`} onFocus={(e) => e.currentTarget.matches(':focus-visible') && setOpen(true)} onClick={() => setOpen(true)}>
        <UsersThree size={18} weight="fill" />
        <b>{members.length}</b>
      </button>
      {open && (
        <ul className="gi-people">
          {members.map((m) => (
            <li key={m.id}>
              <Avatar hamster={m.hamster} backdrop={m.backdrop} size={36} />
              <span>{m.name}{m.id === me ? ' (you)' : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
export default memo(GroupIcon)
