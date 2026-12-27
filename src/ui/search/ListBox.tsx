import { useState } from 'react'
import { LinkSimple, Shuffle, X } from '@phosphor-icons/react'
import { learnList, readList } from '@/core/ytlist'
import { showToast } from '@/state/toast'
import { noYouTube } from '@/core/noYouTube'
import { addList, listOf, removeList, setShuffle, usePlayer } from './player'

/** read the list behind a link into the queue, if it is still `wanted` by then; resolves with a message when it could not */
export async function addListLink(link: string, wanted = () => true): Promise<string | null> {
  if (noYouTube()) return null
  try {
    const l = await readList(link)
    if (!wanted()) return null
    addList(l)
    learnList(l.items)
    showToast(`${l.items.length} ${l.items.length === 1 ? 'song' : 'songs'} from ${l.title} added${l.cut ? '. It is a long list, so this is the first part.' : ''}`)
    return null
  } catch (e) {
    return e instanceof Error ? e.message : 'That link could not be opened.'
  }
}

/** the queue's own list: a place to paste a playlist or album link, then its name, shuffle and remove */
export default function ListBox() {
  const list = usePlayer(listOf)
  const left = usePlayer((s) => (list ? s.queue.reduce((n, q, i) => n + +(i > s.index && q.list === list.id), 0) : 0))
  const shuffle = usePlayer((s) => s.shuffle)
  const [link, setLink] = useState('')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const add = async (v: string) => {
    if (!v.trim() || busy) return
    setBusy(true)
    setMsg('')
    const bad = await addListLink(v)
    setBusy(false)
    if (bad) setMsg(bad)
    else {
      setLink('')
      setOpen(false)
    }
  }
  return (
    <div className="q-list-box">
      {list && (
        <div className="q-own-list">
          <span className="sp-meta"><b>{list.title}</b><span>{left ? `${left} of ${list.n} still to come` : 'All played'}</span></span>
          <button className={`sp-icon q-shuffle ${shuffle ? 'on' : ''}`} aria-pressed={shuffle} aria-label="Shuffle" title={shuffle ? 'Back to its own order' : 'Shuffle'} onClick={() => setShuffle(!shuffle)}><Shuffle size={18} weight="bold" /></button>
          <button className="sp-icon" aria-expanded={open} aria-label="Add another playlist or album" title="Add another by its link" onClick={() => setOpen(!open)}><LinkSimple size={18} weight="bold" /></button>
          <button className="sp-icon" aria-label={`Remove ${list.title} from the queue`} title="Remove from the queue" onClick={removeList}><X size={16} weight="bold" /></button>
        </div>
      )}
      {(!list || open) && <form className="q-link" onSubmit={(e) => { e.preventDefault(); void add(link) }}>
        <input
          type="text" inputMode="url" autoComplete="off" spellCheck={false} value={link} disabled={busy}
          aria-label="YouTube playlist or album link" placeholder="Paste a YouTube playlist or album link" autoFocus={open}
          onChange={(e) => { setLink(e.target.value); setMsg('') }}
          onPaste={(e) => {
            const v = e.clipboardData.getData('text')
            if (link || !v.trim()) return
            e.preventDefault()
            setLink(v)
            void add(v)
          }}
          onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()}
        />
        <button className="sp-btn" disabled={busy || !link.trim()}>{busy ? 'Reading' : 'Add'}</button>
      </form>}
      {busy && <p className="q-msg" role="status">Reading the list from YouTube</p>}
      {msg && <p className="q-msg" role="alert">{msg}</p>}
    </div>
  )
}
