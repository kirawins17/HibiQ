import { mark } from '@/state/actionFx'
import { useState } from 'react'
import { Check, Copy, Crown, SignOut, UserMinus, UsersThree, X } from '@phosphor-icons/react'
import { Button, Switch } from '@/components/ui/controls'
import { approve, codeFrom, createRoom, decline, joinRoom, kick, leaveRoom, requestSong, roomProfile, roomRename, setLocked, setOpen, setRole, skipNeeded, useRoom, voteSkip } from '@/core/room'
import { givenName, myHamster, myName, setMyAvatar, setMyName, useIdentity } from '@/core/identity'
import { BACKDROPS, HAMSTERS, type Backdrop } from '@/core/avatars'
import { usePlayback } from '@/state/playback'
import { Avatar, BackdropTile } from '@/ui/Avatar'
import './room.css'

/** Your profile: your hamster and its backdrop, saved on this PC and shown to the room. */
function Profile() {
  const id = useIdentity()
  const hamster = myHamster(id)
  const [picking, setPicking] = useState(false)
  const [preview, setPreview] = useState<Backdrop | null>(null)
  const pick = (p: { hamster?: string; backdrop?: Backdrop }) => {
    setMyAvatar(p)
    roomProfile(p)
  }
  return (
    <section className="room-profile" aria-label="Your profile">
      <div className="room-me">
        <Avatar hamster={hamster} backdrop={id.backdrop} size={72} label={`Your hamster: ${HAMSTERS.find((h) => h.id === hamster)?.name ?? ''}`} />
        <span className="room-me-text">
          <b>{myName(id)}</b>
          <span>{HAMSTERS.find((h) => h.id === hamster)?.name} on {BACKDROPS.find((b) => b.id === id.backdrop)?.name}</span>
          <Button variant="quiet" aria-expanded={picking} onClick={() => setPicking((x) => !x)}>{picking ? 'Done' : 'Change hamster'}</Button>
        </span>
      </div>
      {picking && (
        <>
          <p className="room-label" id="av-label">Hamster</p>
          <div className="av-grid" role="radiogroup" aria-labelledby="av-label">
            {HAMSTERS.map((h) => (
              <button key={h.id} className="av-pick press" role="radio" aria-checked={hamster === h.id} aria-label={h.name} title={h.name} onClick={() => { pick({ hamster: h.id }); setPreview(null) }}>
                <Avatar hamster={h.id} backdrop="none" size={48} />
              </button>
            ))}
          </div>
          {/* the chosen hamster, large, on its backdrop; hovering a backdrop previews it live */}
          <div className="hm-stage">
            <Avatar hamster={hamster} backdrop={preview ?? id.backdrop} size={112} className="av-live" label={`${HAMSTERS.find((h) => h.id === hamster)?.name ?? ''} on ${BACKDROPS.find((b) => b.id === (preview ?? id.backdrop))?.name ?? ''}`} />
            <div className="hm-side">
              <p className="room-label" id="bd-label">Backdrop</p>
              <div className="bd-row" role="radiogroup" aria-labelledby="bd-label" onPointerLeave={() => setPreview(null)}>
                {BACKDROPS.map((b) => (
                  <button
                    key={b.id}
                    className="bd-swatch press"
                    role="radio"
                    aria-checked={id.backdrop === b.id}
                    aria-label={b.name}
                    title={b.name}
                    onPointerEnter={() => setPreview(b.id)}
                    onFocus={() => setPreview(b.id)}
                    onBlur={() => setPreview(null)}
                    onClick={() => pick({ backdrop: b.id })}
                  >
                    <BackdropTile id={b.id} size={40} live />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  )
}

/** Panel tab: create or join a room, see who's in, manage roles and song requests. */
export default function RoomPanel({ notify }: { notify: (m: string) => void }) {
  const r = useRoom()
  const track = usePlayback((s) => s.track)
  const name = useIdentity((s) => s.chosen)
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
  const saveName = (n: string) => setMyName(n)
  // the room, Reel comments and Messages all use this name; Spotify's name fills in when it's empty
  const nameToUse = () => givenName()
  const profile = () => ({ hamster: myHamster(), backdrop: useIdentity.getState().backdrop })
  const owner = r.role === 'owner'
  const admin = owner || r.role === 'admin'

  if (r.status !== 'live' && r.status !== 'reconnecting')
    return (
      <div className="room">
        <Profile />
        <p className="panel-note">Everyone plays the song on their own player, at their own volume and in their own style. HibiQ keeps you all on the same beat.</p>
        <label className="room-label" htmlFor="room-name">Your name</label>
        <input id="room-name" className="gl-input" value={name} maxLength={24} placeholder="Shown to the room and on comments" onChange={(e) => saveName(e.target.value)} />
        <Button variant="solid" className="room-wide" disabled={r.status === 'connecting'} onClick={() => void createRoom(nameToUse(), profile()).catch((err) => { window.hibiq?.log?.(`create room: ${err?.message ?? err}`); notify("Couldn't open a room. Check your connection and try again.") })}>
          <UsersThree size={16} weight="bold" /> {r.status === 'connecting' && !code ? 'Opening…' : 'Create a room'}
        </Button>
        <div className="room-or"><span>or join one</span></div>
        <div className="room-join">
          <input className="gl-input room-code-in" value={code} placeholder="CODE" aria-label="Room code" onChange={(e) => setCode(codeFrom(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && void joinRoom(code, nameToUse(), profile()).catch((err) => notify(err.message))} />
          <Button variant="solid" disabled={code.length !== 6 || r.status === 'connecting'} onClick={() => void joinRoom(code, nameToUse(), profile()).catch((err) => notify(err.message))}>
            {r.status === 'connecting' && code ? 'Joining…' : 'Join'}
          </Button>
        </div>
        {r.error && <p className="room-error" role="alert">{r.error}</p>}
      </div>
    )

  const voted = r.me ? r.votes.includes(r.me) : false
  return (
    <div className="room">
      <Profile />
      <div className="room-codebox">
        <span className="room-codelabel">Room code</span>
        <span className="room-code">{r.code}</span>
        <Button
          aria-label="Copy the room code"
          onClick={() => {
            void navigator.clipboard.writeText(r.code ?? '')
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1400)
          }}
        >
          {copied ? <Check size={16} weight="bold" /> : <Copy size={16} />}
        </Button>
      </div>
      <label className="room-label" htmlFor="room-name-live">Your name</label>
      <input id="room-name-live" className="gl-input" value={name} maxLength={24} placeholder="Shown to the room and on comments"
        onChange={(e) => saveName(e.target.value)} onBlur={() => roomRename(nameToUse())} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      {r.status === 'reconnecting' && <p className="room-status" role="status">Reconnecting. The music keeps playing in sync meanwhile.</p>}
      {!owner && r.driftMs !== null && <p className="room-status">In sync{Math.abs(r.driftMs) > 300 ? ', catching up' : ` (±${Math.abs(r.driftMs)} ms)`}</p>}

      <div className="room-members">
        {r.members.map((m) => (
          <div key={m.id} className="room-member">
            <Avatar hamster={m.hamster} backdrop={m.backdrop} size={36} />
            <span className="room-name">
              {m.name}
              {m.id === r.me && <em> (you)</em>}
            </span>
            {m.role !== 'member' && <span className={`room-role ${m.role}`}>{m.role === 'owner' ? <><Crown size={11} weight="fill" /> Owner</> : 'Admin'}</span>}
            {owner && m.role !== 'owner' && (
              <span className="room-actions">
                <Button variant="quiet" onClick={() => setRole(m.id, m.role === 'admin' ? 'member' : 'admin')}>{m.role === 'admin' ? 'Make member' : 'Make admin'}</Button>
                <Button variant="quiet" aria-label={`Remove ${m.name}`} onClick={() => kick(m.id)}><UserMinus size={15} /></Button>
              </span>
            )}
          </div>
        ))}
      </div>

      <Button className="room-wide" aria-pressed={voted} onClick={() => voteSkip(!voted)}>
        {voted ? 'Voted to skip' : 'Vote to skip this song'} ({r.votes.length}/{skipNeeded()})
      </Button>
      {owner && <Switch label="Members can control playback" checked={r.open} onChange={setOpen} hint="Off: only you and admins can play, pause, seek and skip" />}
      {owner && <Switch label="Lock the room" checked={r.locked} onChange={setLocked} hint="On: nobody new can join, even with the code" />}

      <div className="room-requests">
        <p className="room-label">Song requests</p>
        {r.requests.length === 0 && <p className="panel-note">No requests yet.</p>}
        {r.requests.map((q) => (
          <div key={q.id} className="room-req">
            <span>
              <b>{q.title}</b> · {q.artist} <em>from {q.from}</em>
            </span>
            {admin && (
              <span className="room-actions">
                <Button variant="quiet" aria-label="Play this for the room" onClick={() => approve(q.id)}><Check size={15} weight="bold" /></Button>
                <Button variant="quiet" aria-label="Decline" onClick={() => decline(q.id)}><X size={15} /></Button>
              </span>
            )}
          </div>
        ))}
        {!admin && (
          <Button disabled={!track} onClick={() => { if (track) { requestSong(track.title, track.artist); mark('Sent') } }}>
            Request the song I’m playing
          </Button>
        )}
      </div>

      <Button className="room-wide" onClick={leaveRoom}>
        <SignOut size={16} /> {owner ? 'Close the room' : 'Leave the room'}
      </Button>
    </div>
  )
}
