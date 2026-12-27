import { memo, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { MusicNotes } from '@phosphor-icons/react'
import { REACTIONS, followHere, openLinks, react, useRoom } from '@/core/room'
import { inShell } from '@/core/bridge'
import { Avatar } from '@/ui/Avatar'
import { useHeld } from '@/ui/useHeld'
import './room.css'

/**
 * In a room: the host banner (the host's hamster, whose room it is, the code, who is here and the
 * reaction buttons). When the room's song isn't what you're playing: one tap plays it here in sync,
 * or opens it in your own player.
 */
function RoomBanner() {
  const { status, mismatch: other, members, code } = useRoom()
  const inRoom = status === 'live' || status === 'reconnecting'
  const host = members.find((m) => m.role === 'owner')
  const others = members.filter((m) => m.role !== 'owner')
  // the room's song and the listener's may differ for a moment only: the banner still stays to be read,
  // unless the listener took it up on it, left, or the room went on to another song
  const taken = useRef<typeof other>(null)
  const [mismatch, settled] = useHeld(inRoom ? other : null, (m) => m.title + m.artist, (m) => !inRoom || taken.current === m || (!!other && other !== m))
  const links = mismatch ? openLinks(mismatch) : null
  const open = (url: string) => {
    if (inShell()) window.open(url, '_blank')
    else if (url.startsWith('spotify:')) location.href = url
    else window.open(url, '_blank', 'noopener')
  }
  return (
    <>
      {inRoom && (
        <div className="room-chip" role="group" aria-label={`Listening together in ${host?.name ?? 'a'} room, code ${code}`}>
          {host && <Avatar hamster={host.hamster} backdrop={host.backdrop} size={40} label={`${host.name}, host`} />}
          <span className="room-chip-text">
            <b>{host ? `${host.name}'s room` : 'Room'}</b>
            {status === 'reconnecting' ? <small className="away">Reconnecting, still in sync</small> : <small>{code} · {members.length}</small>}
          </span>
          {others.length > 0 && (
            <span className="room-stack" aria-label={others.map((m) => m.name).join(', ')}>
              {others.slice(0, 4).map((m) => <Avatar key={m.id} hamster={m.hamster} backdrop={m.backdrop} size={28} />)}
              {others.length > 4 && <span className="room-more">+{others.length - 4}</span>}
            </span>
          )}
          <span className="room-reacts" role="group" aria-label="React">
            {REACTIONS.map((e) => (
              <button key={e} className="room-react press" onClick={() => react(e)} aria-label={`React ${e}`}>{e}</button>
            ))}
          </span>
        </div>
      )}
      <AnimatePresence>
        {inRoom && mismatch && links && (
          <motion.div className="room-banner glass" role="status" onAnimationComplete={settled} initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}>
            <MusicNotes size={18} weight="fill" />
            <span>
              The room is playing <b>{mismatch.title}</b> · {mismatch.artist}
            </span>
            {mismatch.videoId && <button className="press" onClick={() => { taken.current = mismatch; followHere() }}>Play here, in sync</button>}
            <button className="press" onClick={() => open(links.spotify)}>Open in Spotify</button>
            <button className="press" onClick={() => open(links.youtubeMusic)}>YouTube Music</button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

export default memo(RoomBanner)
