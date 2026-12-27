import { COMPUTER } from '@/core/platform'
import { useState } from 'react'
import { findSongs, next, playSong, useFiles, useMusicFolder } from './filePlayer'

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
/** the listener's own music, in DJMIZ's options: pick a folder, search it, play from it */
export default function MusicFolder() {
  const dir = useMusicFolder()
  const { songs, known, now, next: then, why } = useFiles()
  const [q, setQ] = useState('')
  if (!dir.supported) return null
  const hits = findSongs(q, songs)
  return (
    <div className="q-music">
      <p className="q-own">
        <b>Your music folder.</b>{' '}
        {dir.folder ? `${dir.folder}: ${dir.needsOk ? 'needs your OK to be read again' : `${songs.length} songs${known < songs.length ? `, ${known} listened to` : ''}`}` : `DJMIZ learns each song and mixes them with real EQ. Nothing leaves this ${COMPUTER}.`}{' '}
        <button className="sp-link" onClick={() => void (dir.needsOk ? dir.reconnect() : dir.pick())}>{dir.needsOk ? 'Allow' : dir.folder ? 'Change folder' : 'Choose a folder'}</button>
        {dir.folder && <button className="sp-link" onClick={() => void dir.forget()}>Remove</button>}
      </p>
      {now && then && <p className="q-own" role="status">Next: <b>{then.title}</b>{why ? ` (${why})` : ''} <button className="sp-link" onClick={() => void next()}>Play it now</button></p>}
      {songs.length > 0 && (
        <>
          <input className="q-find" type="search" placeholder="Search your songs" aria-label="Search your songs" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="q-songs">
            {hits.slice(0, 40).map((s) => (
              <li key={s.id}>
                <button aria-current={now?.id === s.id || undefined} onClick={() => void playSong(s)}>
                  <span><b>{s.title}</b> {s.artist}</span>
                  <small>{s.facts?.bpm ? `${Math.round(s.facts.bpm)} BPM` : ''}{s.facts?.key ? ` ${NAMES[s.facts.key.pc]}${s.facts.key.minor ? 'm' : ''}` : ''}</small>
                </button>
              </li>
            ))}
            {!hits.length && <li className="q-own">No song matches that.</li>}
          </ul>
        </>
      )}
    </div>
  )
}
