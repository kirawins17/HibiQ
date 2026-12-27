import { COMPUTER } from '@/core/platform'
import { useState } from 'react'
import { ArrowClockwise, Check, DownloadSimple } from '@phosphor-icons/react'
import { STYLES } from '@/styles'
import { getPack, megabytes, usePacks } from '@/state/packs'
import { addPending, restartApp, useAdded } from '@/state/added'
import { showToast } from '@/state/toast'
import { pressed, seenFor } from './press'

/** what waits for the restart, by name while that is still short */
export const readyText = (names: string[]) =>
  names.length === 1 ? `${names[0]} is ready.` : names.length === 2 ? `${names[0]} and ${names[1]} are ready.` : `${names.length} styles are ready.`

/**
 * Get styles: the looks that are not on this PC yet, and only those, each with its red-and-black preview,
 * its size and a Download button. Downloads carry on in the background with the menu shut. A finished one
 * leaves the list and waits for a restart, which the banner on top offers; after it the style is in the
 * picker, marked Newly added.
 */
export default function StyleStore() {
  const all = usePacks((s) => s.all)
  const busy = usePacks((s) => s.busy)
  const pending = useAdded((s) => s.pending)
  const here = STYLES.filter((d) => all[d.id])
  const [got1, setGot1] = useState<string[]>([]) // just in: it says so for a moment before it leaves the list
  const [again, setAgain] = useState(false)
  const away = here.filter((d) => !all[d.id].have || got1.includes(d.id))
  const ready = pending.map((id) => STYLES.find((d) => d.id === id)?.name ?? 'A style')
  const get = async (id: string, name: string) => {
    try {
      await getPack(id)
      setGot1((l) => [...l, id])
      addPending(id)
      await seenFor(1500)
      setGot1((l) => l.filter((x) => x !== id))
    } catch (e) {
      showToast(`${name} did not download: ${(e as Error).message}. Check the connection and try again.`)
    }
  }
  if (!here.length) return <p className="panel-note st-empty">Every style is already on this {COMPUTER}. New ones will show up here when an update brings them.</p>
  return (
    <div className="st">
      {pending.length > 0 && (
        <div className="st-restart" role="status">
          <p><b>{readyText(ready)}</b> Restart HibiQ to add {pending.length === 1 ? 'it' : 'them'} to your styles.</p>
          <button type="button" className="gl-btn gl-btn-solid st-restart-go" disabled={again} onClick={(e) => { pressed(e.currentTarget); setAgain(true); setTimeout(restartApp, 420) }}>
            <ArrowClockwise size={14} weight="bold" /> Restart HibiQ
          </button>
        </div>
      )}
      {away.length === 0 && <p className="panel-note st-empty">{pending.length ? 'That was the last one: nothing is left to download.' : 'You have every style. Remove one from the picker to free its space; it can come back from here.'}</p>}
      {away.length > 0 && <ul className="st-list">
        {away.map((d) => {
          const p = all[d.id]
          const got = busy[d.id]
          return (
            <li key={d.id} className={`st-item ${got !== undefined ? 'going' : ''}`}>
              <span className="sp-img st-img">
                <img src={`/thumbs/${d.id}.webp`} alt="" width={960} height={540} loading="lazy" decoding="async" draggable={false} onError={(e) => (e.currentTarget.hidden = true)} />
              </span>
              <span className="st-text">
                <b>{d.name}</b>
                <small>{d.blurb}</small>
              </span>
              {got1.includes(d.id) ? (
                <span className="st-state in" role="status"><Check size={14} weight="bold" /> Installed</span>
              ) : got !== undefined ? (
                <span className="st-state" role="progressbar" aria-label={`Downloading ${d.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(got * 100)}>
                  <i style={{ scale: `${got} 1` }} />
                  {got > 0 ? `${Math.round(got * 100)}%` : 'Starting'}
                </span>
              ) : (
                <button type="button" className="gl-btn st-get" onClick={(e) => { pressed(e.currentTarget.closest('li')!.querySelector('.st-img') as HTMLElement); void get(d.id, d.name) }} aria-label={`Download ${d.name}, ${megabytes(p.left)}`}>
                  <DownloadSimple size={14} weight="bold" /> {megabytes(p.left)}
                </button>
              )}
            </li>
          )
        })}
      </ul>}
      {away.length > 0 && <p className="panel-note">Each download is checked before HibiQ uses it. Styles you get stay on this {COMPUTER} through updates.</p>}
    </div>
  )
}
