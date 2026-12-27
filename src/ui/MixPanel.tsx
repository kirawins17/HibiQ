import { COMPUTER } from '@/core/platform'
import { useEffect, useState } from 'react'
import { Shuffle } from '@phosphor-icons/react'
import { Button, Switch } from '@/components/ui/controls'
import { youtubeResolver } from '@/core/automix'
import { mixNow, setAutomix, setResolver, useMix } from '@/core/mixer'
import { link, setClientId, syncLikes, unlink, ytAccount } from '@/core/ytAccount'
import { likedKeys, useTaste } from '@/core/taste'
import { save } from '@/state/save'
import { YT_KEY_STORAGE as KEY } from '@/core/ytsearch' // the user's own key, kept on this PC only (never in presets or share links)

/** Panel section: turn automix on, add the YouTube key it needs, see what's coming up. */
export default function MixPanel() {
  const mix = useMix()
  const [key, setKey] = useState(() => localStorage.getItem(KEY) ?? '')
  useEffect(() => {
    // tests can supply their own resolver; otherwise use the user's key
    const test = (window as unknown as { __hibiqMixResolver?: Parameters<typeof setResolver>[0] }).__hibiqMixResolver
    setResolver(test ?? (key ? youtubeResolver(key) : null))
  }, [key])
  return (
    <section className="mixpanel">
      <p className="room-label">Old Automix</p>
      <p className="panel-note">The older mix: popular songs and their remixes, crossfaded at the end of a chorus. It works on its own, apart from DJMIZ in the queue.</p>
      <Switch label="Old Automix" checked={mix.on} onChange={setAutomix} hint={mix.status} />
      <label className="room-label" htmlFor="yt-key">YouTube key</label>
      <input
        id="yt-key"
        className="gl-input"
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder="Paste your free key"
        value={key}
        onChange={(e) => {
          setKey(e.target.value.trim())
          save(KEY, e.target.value.trim())
        }}
      />
      <p className="panel-note">Old Automix needs a free key from Google Cloud (YouTube Data API v3, about 100 lookups a day). The key stays on this {COMPUTER}. Song search in the desktop app works without one.</p>
      {mix.on && (
        <Button className="room-wide" onClick={mixNow}>
          <Shuffle size={16} weight="bold" /> Mix into the next one now
        </Button>
      )}
      <TasteBlock />
      {mix.next && <p className="panel-note">Up next: <b>{mix.next.title}</b> · {mix.next.artist}</p>}
      {mix.error && <p className="room-error">{mix.error}</p>}
    </section>
  )
}

/**
 * What the mix knows about the owner's taste (all on this PC), plus the optional YouTube link:
 * it appears only once the owner pastes their own Google OAuth client ID.
 */
function TasteBlock() {
  const events = useTaste((x) => x.events)
  const [acct, setAcct] = useState(ytAccount)
  const [cid, setCid] = useState(acct.clientId)
  const [msg, setMsg] = useState('')
  const likes = likedKeys(events).size
  const found = events.filter((e) => e.kind === 'search').length
  const skips = events.filter((e) => e.kind === 'skip').length
  return (
    <>
      <p className="room-label">Your taste</p>
      <p className="panel-note">
        {found || likes ? `The mix learns from the songs you like and look up here: ${likes} liked, ${found} looked up, ${skips} skipped. Skipped artists come up less; nothing repeats within 3 hours.` : `Like songs and look them up here, and the mix learns what you like. It stays on this ${COMPUTER}.`}
      </p>
      <details className="taste-yt">
        <summary>Use your YouTube likes and playlists (optional)</summary>
        <p className="panel-note">Paste the client ID of your own Google OAuth app (type Desktop app). HibiQ asks for read-only access and keeps the sign-in on this {COMPUTER}.</p>
        <input className="gl-input" aria-label="Google OAuth client ID" spellCheck={false} autoComplete="off" placeholder="....apps.googleusercontent.com" value={cid} onChange={(e) => { setCid(e.target.value); setClientId(e.target.value) ; setAcct(ytAccount()) }} />
        {acct.clientId && !acct.linked && (
          <Button onClick={async () => { setMsg('Finish in your browser'); const err = await link(); setMsg(err ?? 'Linked. Reading your liked songs and playlists'); setAcct(ytAccount()); if (!err) { const n = await syncLikes(); setAcct(ytAccount()); setMsg(`Linked. ${n} songs added`) } }}>Link YouTube</Button>
        )}
        {acct.linked && (
          <p className="panel-note" role="status">
            {acct.found && acct.synced
              ? `Last read from YouTube ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(acct.synced)}: ${acct.found.likes} liked songs, and ${acct.found.songs} songs from ${acct.found.playlists} of your playlists. It reads again once a day.`
              : 'Linked. Your liked songs and playlists are read once a day.'}
          </p>
        )}
        {acct.linked && <Button onClick={() => { unlink(); setAcct(ytAccount()); setMsg('Unlinked') }}>Unlink YouTube</Button>}
        {msg && <p className="panel-note" role="status">{msg}</p>}
      </details>
    </>
  )
}
