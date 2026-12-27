import { COMPUTER, keys } from '@/core/platform'
import { flyToQueue } from '@/state/actionFx'
import { useEffect, useId, useRef, useState } from 'react'
import { ArrowSquareOut, MagnifyingGlass, Plus, Play, SkipForward, X, YoutubeLogo } from '@phosphor-icons/react'
import { MIN_QUERY, SearchError, YT_KEY_STORAGE, resolveSong, searchSongs, type SearchItem } from '@/core/ytsearch'
import { keylessSearch } from '@/core/ytmsearch'
import { catalogSearch, rankByTaste, recommendations, type CatalogItem, type Rec } from '@/core/catalog'
import { markSearched } from '@/core/taste'
import { addToQueue, listOf, moveItem, playFromList, playNext, playNow, usePlayer } from './player'
import { addListLink } from './ListBox'
import { parseListLink } from '@/core/ytlist'
import { normBracketed as norm } from '@/core/util'
import { fmt } from './format'
import { useFocusBack } from '../focusBack'
import { showToast } from '@/state/toast'
import { noYouTube } from '@/core/noYouTube'
import { save } from '@/state/save'

const HOWTO = 'https://console.cloud.google.com/apis/library/youtube.googleapis.com'

const getKey = () => localStorage.getItem(YT_KEY_STORAGE) ?? ''

/** The API key field with a short how-to; the key lives in this browser's storage and is only sent to googleapis.com */
function KeySetup({ onSaved, compact }: { onSaved: () => void; compact?: boolean }) {
  const [v, setV] = useState(getKey())
  const id = useId()
  return (
    <form
      className={`sp-setup ${compact ? 'compact' : ''}`}
      onSubmit={(e) => {
        e.preventDefault()
        save(YT_KEY_STORAGE, v.trim())
        onSaved()
      }}
    >
      {!compact && (
        <>
          <h3>Search needs a free YouTube key</h3>
          <ol>
            <li>Open Google Cloud, create a project and enable <b>YouTube Data API v3</b>.</li>
            <li>Under Credentials, create an <b>API key</b> and paste it here.</li>
          </ol>
          <a className="sp-link" href={HOWTO} target="_blank" rel="noreferrer">Open Google Cloud <ArrowSquareOut size={13} weight="bold" /></a>
        </>
      )}
      <label htmlFor={id}>YouTube API key</label>
      <div className="sp-setup-row">
        <input id={id} type="password" autoComplete="off" spellCheck={false} placeholder="Paste your key" value={v} onChange={(e) => setV(e.target.value)} />
        <button type="submit" className="sp-btn primary" disabled={!v.trim()}>Save</button>
      </div>
      <p className="sp-fine">Stays on this {COMPUTER}. HibiQ only sends it to Google to run your searches. The free quota is about 100 searches a day.</p>
    </form>
  )
}

type How = 'play' | 'next' | 'queue'
type Row =
  | { kind: 'song'; it: CatalogItem; because?: string }
  | { kind: 'yt'; it: SearchItem }
  | { kind: 'more' }
  | { kind: 'mine'; it: SearchItem; i: number }

/** search only the added album or playlist, or all of YouTube; kept while HibiQ is open */
let inAlbum = false
const MINE = 60 // rows of the list drawn at once

/**
 * Search: instant song results from a keyless catalog as you type (from the first letter, about
 * 120 ms after the last key). A song is looked up on YouTube only when it is picked, and that
 * lookup is remembered, so browsing costs no quota. "Search YouTube for" is the explicit way to
 * reach uploads the catalog lacks (covers, live sets): it runs one search, never per keystroke.
 * With nothing typed, the sheet suggests songs near what the owner likes.
 */
export default function SearchSheet({ onClose, initialQuery = '' }: { onClose: () => void; initialQuery?: string }) {
  useFocusBack()
  const [q, setQ] = useState(initialQuery)
  const [songs, setSongs] = useState<CatalogItem[]>([])
  const [recs, setRecs] = useState<Rec[]>([])
  const [yt, setYt] = useState<SearchItem[] | null>(null)
  const [busy, setBusy] = useState<'' | 'typing' | 'youtube' | 'resolve'>('')
  const [msg, setMsg] = useState<{ text: string; alert?: boolean } | null>(null)
  const [needKey, setNeedKey] = useState(false)
  const [sel, setSel] = useState(0)
  const [editKey, setEditKey] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const run = useRef(0)
  /** what the songs shown were found for, and an Enter pressed before they were */
  const [found, setFound] = useState('')
  const entered = useRef<How | null>(null)
  /** the last song picked to play, the lookups under way, and whether the sheet is still open */
  const picked = useRef(0)
  const looking = useRef(new Set<string>())
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => { open.current = false }
  }, [])
  const term = q.trim()
  const own = usePlayer(listOf)
  const queue = usePlayer((s) => s.queue)
  const [mineOnly, setMineOnly] = useState(inAlbum)
  const album = !!own && mineOnly
  const pick = (on: boolean) => {
    inAlbum = on
    setMineOnly(on)
    setSel(0)
    setMsg(null)
    input.current?.focus()
  }

  useEffect(() => input.current?.focus(), [])
  // the empty sheet: songs near what you like (keyless; cached for the session)
  useEffect(() => {
    let live = true
    void recsOnce().then((r) => live && setRecs(r))
    return () => void (live = false)
  }, [])
  useEffect(() => {
    setYt(null)
    setMsg(null)
    setSel(0)
    entered.current = null
    // a pasted playlist or album link goes straight into the queue
    const link = /^(https?:|(www\.|m\.|music\.)?youtu)/i.test(term) ? parseListLink(term) : null
    if (!term || album || link) {
      const id = ++run.current
      setFound('')
      setSongs([])
      setBusy('')
      if (link) {
        if ('why' in link) return setMsg({ text: link.why, alert: true })
        setMsg({ text: 'Reading the list from YouTube' })
        // a moment's wait, so a link still being typed or edited is read once
        const t = window.setTimeout(() => void addListLink(term, () => id === run.current).then((bad) => {
          if (!open.current) return bad ? showToast(bad) : undefined
          if (id === run.current) bad ? setMsg({ text: bad, alert: true }) : onClose()
        }), 250)
        return () => clearTimeout(t)
      }
      return
    }
    const id = ++run.current
    setBusy('typing')
    const t = window.setTimeout(() => {
      void catalogSearch(term).then((items) => {
        if (id !== run.current) return
        setSongs(rankByTaste(items).slice(0, 8))
        setFound(term)
        setSel(0)
        setBusy('')
      })
    }, 120)
    return () => clearTimeout(t)
  }, [term, album])

  const words = norm(term).split(' ').filter(Boolean)
  const mine = album ? queue.flatMap((it, i) => (it.list === own.id && words.every((w) => norm(`${it.title} ${it.artist}`).includes(w)) ? [{ kind: 'mine' as const, it, i }] : [])).sort((a, b) => a.it.nth! - b.it.nth!) : []
  const rows: Row[] = album ? mine.slice(0, MINE) : yt
    ? yt.map((it) => ({ kind: 'yt' as const, it }))
    : term
      ? [...songs.map((it) => ({ kind: 'song' as const, it })), ...(term.length >= MIN_QUERY ? [{ kind: 'more' as const }] : [])]
      : recs.map((it) => ({ kind: 'song' as const, it, because: it.because }))
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  /** the explicit YouTube search (one search.list call, cached) */
  const searchYouTube = () => {
    if (noYouTube()) return onClose()
    const key = getKey()
    if (!key && !keylessSearch()) return setNeedKey(true)
    const id = ++run.current
    setBusy('youtube')
    searchSongs(key, term)
      .then((items) => {
        if (id !== run.current) return
        setYt(items)
        setSel(0)
        setBusy('')
        if (!items.length) setMsg({ text: 'Nothing found for that. Try the artist and the song together.' })
      })
      .catch((e: unknown) => {
        if (id !== run.current) return
        setBusy('')
        const kind = e instanceof SearchError ? e.kind : 'http'
        if (kind === 'no-key' || kind === 'bad-key') setNeedKey(true)
        setMsg({ text: e instanceof Error ? e.message : 'Search failed.', alert: true })
      })
  }
  /** a catalog song becomes a YouTube video only now (remembered per song on this PC) */
  const resolve = (it: CatalogItem, how: How, then: (v: SearchItem) => void) => {
    const key = getKey()
    if (!key && !keylessSearch()) {
      pending.current = () => resolve(it, how, then)
      return setNeedKey(true)
    }
    const job = `${how} ${it.id}`
    if (looking.current.has(job)) return
    looking.current.add(job)
    const id = ++picked.current
    // the last pick wins, and closing the sheet calls it off; songs for the queue are added all the same
    const off = () => how === 'play' && (id !== picked.current || !open.current)
    const last = () => id === picked.current
    setBusy('resolve')
    setMsg({ text: `Finding ${it.title} on YouTube` })
    resolveSong(key, { title: it.title, artist: it.artist, durationMs: it.durationMs }, 'search')
      .then((v) => {
        looking.current.delete(job)
        if (last()) setBusy('')
        if (off()) return
        if (!v) return setMsg({ text: `${it.title} is not on YouTube as a playable video. Try Search YouTube.`, alert: true })
        if (last()) setMsg(null)
        markSearched(`yt:${v.videoId}`)
        then({ ...v, title: it.title, artist: it.artist, thumb: v.thumb || it.cover })
      })
      .catch((e: unknown) => {
        looking.current.delete(job)
        if (!last()) return
        setBusy('')
        setMsg({ text: e instanceof Error ? e.message : 'YouTube lookup failed.', alert: true })
      })
  }
  const pending = useRef<null | (() => void)>(null)
  const act = (r: Row | undefined, how: How) => {
    if (!r) return
    if (noYouTube()) return onClose()
    // where its cover flies from; read now, since a catalog song is looked up first and the list may move on
    const from = document.querySelector(`#sp-r-${rows.indexOf(r)} .sp-art`)
    if (r.kind === 'more') return searchYouTube()
    if (r.kind === 'mine') {
      if (how === 'next') {
        moveItem(r.i, usePlayer.getState().index + (r.i > usePlayer.getState().index ? 1 : 0))
        return flyToQueue({ title: r.it.title, art: r.it.thumb }, 'next', from)
      }
      if (how === 'play') playFromList(r.i), onClose()
      return
    }
    const go = (v: SearchItem) => {
      if (how !== 'play') {
        if (how === 'next') playNext(v)
        else addToQueue(v)
        flyToQueue({ title: v.title, art: v.thumb }, how, from)
      } else {
        playNow(v)
        onClose()
      }
    }
    if (r.kind === 'yt') {
      markSearched(`yt:${r.it.videoId}`)
      go(r.it)
    } else resolve(r.it, how, go)
  }
  // Enter came before the songs did: act on them now that they are here
  useEffect(() => {
    const how = entered.current
    if (!how || found !== term) return
    entered.current = null
    act(rows[0], how)
  }, [found, songs]) // eslint-disable-line react-hooks/exhaustive-deps
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation() // HibiQ's global shortcuts must not fire while typing
    if (e.key === 'Tab') {
      // Tab goes round inside the sheet
      const all = [...e.currentTarget.querySelectorAll<HTMLElement>('input, button:not(:disabled), a[href]')].filter((x) => x.offsetParent)
      const end = e.shiftKey ? all[0] : all[all.length - 1]
      if (document.activeElement === end || document.activeElement === e.currentTarget) (e.preventDefault(), (e.shiftKey ? all[all.length - 1] : all[0])?.focus())
    } else if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') (e.preventDefault(), setSel((s) => Math.min(rows.length - 1, s + 1)))
    else if (e.key === 'ArrowUp') (e.preventDefault(), setSel((s) => Math.max(0, s - 1)))
    else if (e.key === 'Enter' && e.target === input.current) {
      e.preventDefault()
      if (!album && !rows.length && term.length >= MIN_QUERY) return searchYouTube()
      const how = e.shiftKey ? 'queue' : e.altKey ? 'next' : 'play'
      // the songs on show are still for what was typed before
      if (!album && !yt && term && found !== term) return void (entered.current = how)
      act(rows[sel], how)
    }
  }
  const label = (r: Row) => (r.kind === 'more' ? `Search YouTube for ${term}` : r.it.title)

  return (
    <div className="sp-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sp-sheet glass" tabIndex={-1} role="dialog" aria-modal="true" aria-label="Search songs" onKeyDown={onKey}>
        <div className="sp-field">
          <MagnifyingGlass size={20} weight="bold" aria-hidden="true" />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded={rows.length > 0}
            aria-controls="sp-results"
            aria-activedescendant={rows[sel] ? `sp-r-${sel}` : undefined}
            aria-label="Search any song"
            placeholder={album ? `Search in ${own.title}` : 'Search any song or artist'}
            autoComplete="off"
            spellCheck={false}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {own && (
            <div className="sp-where" role="radiogroup" aria-label="Where to search">
              <button type="button" role="radio" aria-checked={album} onClick={() => pick(true)} title={`Only ${own.title}`}>Album</button>
              <button type="button" role="radio" aria-checked={!album} onClick={() => pick(false)} title="All of YouTube">YouTube</button>
            </div>
          )}
          {busy && busy !== 'typing' && <span className="sp-spin" role="status" aria-label={busy === 'resolve' ? 'Finding it on YouTube' : 'Searching'} />}
          <button className="sp-icon" onClick={onClose} aria-label="Close search"><X size={18} weight="bold" /></button>
        </div>

        <div className="sp-body">
          {needKey && (
            <KeySetup
              onSaved={() => {
                setNeedKey(false)
                setEditKey(false)
                const again = pending.current
                pending.current = null
                input.current?.focus()
                again?.()
              }}
            />
          )}
          {msg && <p className="sp-msg" role={msg.alert ? 'alert' : 'status'}>{msg.text}</p>}
          {album && <p className="sp-section">{mine.length ? `${own.title}${mine.length > MINE ? `, first ${MINE} of ${mine.length}` : ''}` : `Nothing in ${own.title} matches. Switch to YouTube to search everything.`}</p>}
          {!album && !term && !recs.length && !needKey && <p className="sp-msg">Type a song or an artist. Results show as you type. Enter plays, {keys('Alt+Enter')} plays next, Shift+Enter adds to the queue.</p>}
          {!album && !term && recs.length > 0 && <p className="sp-section">For you</p>}
          {!album && !msg && term && !busy && !yt && !songs.length && <p className="sp-msg">{!navigator.onLine ? 'You are offline. Search needs the internet.' : term.length >= MIN_QUERY ? 'No songs match yet. Keep typing, or search YouTube below.' : 'No songs match yet. Keep typing.'}</p>}
          {rows.length > 0 && (
            <ul className="sp-list" id="sp-results" role="listbox" aria-label="Results" ref={list}>
              {rows.map((r, i) => (
                <li key={r.kind === 'more' ? 'more' : r.kind === 'yt' ? r.it.videoId : r.kind === 'mine' ? r.it.qid : r.it.id} id={`sp-r-${i}`} role="option" aria-selected={i === sel} className={`sp-row ${r.kind === 'more' ? 'sp-more-row' : ''} ${i === sel ? 'sel' : ''}`} onMouseMove={() => i !== sel && setSel(i)} onClick={() => act(r, 'play')}>
                  {r.kind === 'more' ? (
                    <>
                      <span className="sp-art sp-art-icon"><YoutubeLogo size={22} weight="fill" aria-hidden="true" /></span>
                      <span className="sp-meta"><b>Search YouTube for “{term}”</b><span>Covers, live sets and uploads not in the catalog</span></span>
                    </>
                  ) : (
                    <>
                      <span className="sp-art">{(r.kind !== 'song' ? r.it.thumb : r.it.cover) ? <img src={r.kind !== 'song' ? r.it.thumb : r.it.cover} alt="" loading="lazy" draggable={false} /> : <span className="sp-art-letter" aria-hidden="true">{r.it.title.slice(0, 1)}</span>}</span>
                      <span className="sp-meta">
                        <b>{r.it.title}</b>
                        <span>{r.kind === 'song' && r.because ? `${r.it.artist} · Because you liked ${r.because}` : r.it.artist || (r.kind === 'yt' ? r.it.channel : '')}</span>
                      </span>
                      <span className="sp-dur">{r.it.durationMs ? fmt(r.it.durationMs) : ''}</span>
                      <span className="sp-acts">
                        <button className="sp-icon" aria-label={`Play ${label(r)} next`} title="Play next" onClick={(e) => (e.stopPropagation(), act(r, 'next'))}><SkipForward size={16} weight="fill" /></button>
                        {r.kind !== 'mine' && <button className="sp-icon" aria-label={`Add ${label(r)} to queue`} title="Add to queue" onClick={(e) => (e.stopPropagation(), act(r, 'queue'))}><Plus size={16} weight="bold" /></button>}
                        <button className="sp-icon play" aria-label={`Play ${label(r)}`} title="Play" onClick={(e) => (e.stopPropagation(), act(r, 'play'))}><Play size={16} weight="fill" /></button>
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="sp-foot">
          <span className="sp-keys"><span><kbd>{'↑'}</kbd><kbd>{'↓'}</kbd> move</span><span><kbd>Enter</kbd> play</span><span><kbd>Esc</kbd> close</span></span>
          <button className="sp-link" onClick={() => setEditKey((v) => !v)}>YouTube API key</button>
        </div>
        {editKey && <KeySetup compact onSaved={() => setEditKey(false)} />}
      </div>
    </div>
  )
}

let recsCache: Promise<Rec[]> | null = null
const recsOnce = () => (recsCache ??= recommendations(6).catch(() => []))
