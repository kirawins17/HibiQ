import { BLUETOOTH, COMPUTER, SYSTEM } from '@/core/platform'
import { Dialog } from 'radix-ui'
import { useEffect, useState } from 'react'
import { Bluetooth, FileAudio, Minus, Plus, SpeakerHifi, Stop } from '@phosphor-icons/react'
import { usePlayback } from '@/state/playback'
import { setCastOpen, useIntents } from '@/state/intents'
import { Switch } from '@/components/ui/controls'
import { liveDelayMs, setCastNudge, setMutePc, startCast, startLive, stopCast, useCast, type CastDevice } from '@/core/cast'
import './castpanel.css'

const SAYS = { connecting: 'Connecting', playing: 'Playing', paused: 'Paused', buffering: 'Loading the song', ended: 'The song is over' }

/**
 * Cast: the speakers on this network, and an honest word about what can be sent to them. The network
 * is only asked while this is open. A file of the listener's own goes as the file; a song HibiQ plays
 * (YouTube in the app, DJ mixes, mashups) goes as HibiQ's own sound, live.
 */
export default function CastPanel({ pickFile }: { pickFile: () => void }) {
  const open = useIntents((s) => s.castOpen)
  return (
    <Dialog.Root open={open} onOpenChange={setCastOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="dlg-overlay" />
        {open && <Panel pickFile={pickFile} />}
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Panel({ pickFile }: { pickFile: () => void }) {
  const { mode, media, track } = usePlayback()
  const { ready, device, state, error, live, mutePc, delay, nudge, capture } = useCast()
  // what HibiQ itself plays (its own YouTube player) can go to the speaker as sound, live
  const canLive = !ready && mode === 'mix' && !!window.hibiq?.castLive
  const [found, setFound] = useState<CastDevice[] | null>(null)
  const find = window.hibiq?.castFind

  useEffect(() => {
    if (!find) return
    let live = true
    let timer = 0
    const look = async () => {
      const v = await find()
      if (!live) return
      // one quiet answer does not make a speaker blink out of the list
      setFound((was) => (v.length || !was ? v : was))
      timer = window.setTimeout(look, 6000)
    }
    void look()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [find])

  const app = media?.appName ?? 'the other app'
  const spotify = /spotify/i.test(app)
  // why the song playing now stays off the speaker, and what does work
  const why =
    ready || canLive ? null
    : mode === 'desktop' && spotify ? 'Spotify plays this song, so pick the speaker in Spotify: its devices button is at the bottom right. Lyrics here keep following along.'
    : mode === 'desktop' ? `${app} plays this song, so HibiQ cannot send it. Your own music files can be cast.`
    : 'HibiQ can cast your own music files. Open one to begin.'
  const rows = device && !found?.some((d) => d.id === device.id) ? [device, ...(found ?? [])] : (found ?? [])
  const speaker = rows[0]?.name

  return (
    <Dialog.Content className="dlg cast" aria-describedby={undefined}>
      <Dialog.Title className="dlg-title">Cast to a speaker</Dialog.Title>
      {why && <p className="cast-why">{why}</p>}
      {error && !device && <p className="cast-error" role="alert">{error}</p>}

      {!find ? (
        <p className="cast-none">Casting needs the HibiQ desktop app.</p>
      ) : !rows.length ? (
        <p className="cast-none" role="status">{found ? `No Cast speaker answered yet. It has to be on the same Wi-Fi as this ${COMPUTER}.` : 'Looking for speakers on your Wi-Fi'}{!found && <i className="cast-wait" aria-hidden="true" />}</p>
      ) : (
        <ul className="cast-list">
          {rows.map((d) => {
            const on = device?.id === d.id
            return (
              <li key={d.id}>
                <button className={`cast-row ${on ? 'on' : ''}`} disabled={!ready && !canLive && !on} onClick={() => (on ? stopCast() : ready ? void startCast(d) : void startLive(d, { title: track?.title ?? 'HibiQ', artist: track?.artist ?? '' }))}>
                  <SpeakerHifi size={26} weight={on ? 'fill' : 'regular'} aria-hidden="true" />
                  <span><b>{d.name}</b><small role={on ? 'status' : undefined}>{on ? SAYS[state] : d.model}</small></span>
                  {on ? <em><Stop size={14} weight="fill" aria-hidden="true" /> Stop</em> : ready ? <em>Play here</em> : canLive && <em>Cast what's playing</em>}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {live && device && (
        <div className="cast-live">
          {capture === 'pc' && <p className="cast-note" role="status">Sending all of this {COMPUTER}&apos;s sound (HibiQ&apos;s own sound was not available).</p>}
          <Switch label={`Mute this ${COMPUTER} while casting`} checked={mutePc} onChange={setMutePc} hint={`The speaker keeps playing. Other sounds on this ${COMPUTER} go quiet too.`} />
          <div className="cast-delay">
            <span role="status">{delay ? `Lyrics wait ${(liveDelayMs() / 1000).toFixed(1)} s for the speaker` : 'Measuring how far the speaker plays behind'}</span>
            <button className="gl-btn" aria-label="Lyrics earlier" title="Lyrics earlier" onClick={() => setCastNudge(nudge - 100)}><Minus size={14} weight="bold" aria-hidden="true" /></button>
            <button className="gl-btn" aria-label="Lyrics later" title="Lyrics later" onClick={() => setCastNudge(nudge + 100)}><Plus size={14} weight="bold" aria-hidden="true" /></button>
          </div>
        </div>
      )}

      {find && !ready && !canLive && (
        <div className="cast-else">
          {!(mode === 'desktop' && spotify) && <button className="gl-btn gl-btn-solid" onClick={() => { setCastOpen(false); pickFile() }}><FileAudio size={18} weight="bold" aria-hidden="true" /> Open a music file</button>}
          <button className="gl-btn" onClick={() => window.open(BLUETOOTH)}><Bluetooth size={18} weight="bold" aria-hidden="true" /> Bluetooth settings</button>
          <p>Bluetooth plays everything, YouTube too. Say "Hey Google, Bluetooth pairing" to {speaker ?? 'the speaker'}, then add it in {SYSTEM}.</p>
        </div>
      )}
      {find && canLive && !device && <p className="cast-note">Sends what HibiQ plays to the speaker as it plays: songs, mixes and mashups. Only HibiQ's sound goes, not other apps, and nothing is saved.</p>}
      {find && ready && !device && <p className="cast-note">Only this song's file is shared, only with the speaker, and only while it plays. {SYSTEM} may ask about the firewall the first time: allow private networks.</p>}
      <Dialog.Close className="gl-btn dlg-close">Done</Dialog.Close>
    </Dialog.Content>
  )
}
