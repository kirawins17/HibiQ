import { stopSession } from '@/core/session'
import type { LyricsState, Track } from '@/core/lyrics/types'
import { trackCredits } from '@/core/meta'
import { useTransitions } from '@/core/transitions'
import { openGame } from '@/game/GameWindow'

/** Everything that isn't lyrics: loading, none found, instrumental, error, an ad. */
export default function Status({ state, track, notice }: { state: LyricsState; track: Track | null; notice: string | null }) {
  const pair = useTransitions((x) => (track ? x.byId[track.id] : undefined))
  // no song: an ad break. With nothing playing at all the start page stands here instead (App, `home`)
  if (!track) {
    return (
      <div className="status">
        <p className="status-big">{notice ?? 'Ad break'}</p>
        <p className="status-sub">Press Space for a quick flight while you wait.</p>
        <div className="status-actions">
          <button className="gl-btn" onClick={openGame}>Quick flight</button>
          <button
            className="gl-btn"
            onClick={() => {
              localStorage.removeItem('hibiq.lastSource')
              stopSession()
            }}
          >
            All options
          </button>
        </div>
      </div>
    )
  }
  const head = (
    <>
      {track.artUrl && <img className="status-art" src={track.artUrl} alt={`Cover of ${track.album || track.title}`} />}
      <p className="status-title">{track.title}</p>
      <p className="status-artist">{trackCredits(track)}</p>
    </>
  )
  // a transition or mashup plays two songs at once: name both, and show no lyrics rather than wrong ones
  if (pair)
    return (
      <div className="status status-transition">
        <p className="status-kicker">Transition</p>
        <p className="status-title">{pair.from.title}<span className="status-arrow" aria-label="into"> → </span>{pair.to.title}</p>
        <p className="status-artist">{pair.from.artist === pair.to.artist ? pair.from.artist : `${pair.from.artist} and ${pair.to.artist}`}</p>
        <p className="status-sub">Lyrics come back with the next song.</p>
      </div>
    )
  if (state.status === 'loading')
    return (
      <div className="status" aria-busy="true">
        {head}
        <p className="status-sub"><span className="status-pulse" aria-hidden="true" />Finding lyrics</p>
      </div>
    )
  if (state.status === 'instrumental')
    return (
      <div className="status">
        {head}
        <p className="status-sub">Instrumental. Just the light show for this one.</p>
      </div>
    )
  if (state.status === 'error')
    return (
      <div className="status">
        {head}
        <p className="status-sub" role="alert">{state.message}. Lyrics will load when it is back.</p>
      </div>
    )
  return (
    <div className="status">
      {head}
      <p className="status-sub">No lyrics on LRCLIB for this one yet. Know them? You can add them at lrclib.net.</p>
    </div>
  )
}
