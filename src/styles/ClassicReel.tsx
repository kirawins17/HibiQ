import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Heart, PaperPlaneRight, SealCheck, X } from '@phosphor-icons/react'
import type { Line } from '@/core/lyrics/types'
import { coverFallback } from '@/core/palette'
import { handleOf, useMyName } from '@/core/identity'
import { inRoom, roomComment, roomLike, songKey, useRoom, type RoomComment } from '@/core/room'
import { baseVars, useActiveIndex, type StyleProps } from './shared'
import './comments.css'

const GAP_MS = 1200 // a breath longer than this starts a new comment
const CAP = 40 // older items scroll off the top and are dropped from the DOM
const EMOJI = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂']

// made-up people: common first and last names from many places, combined at random into the kind
// of handles real accounts use (never real people's accounts)
const FIRST = ['maya', 'jordan', 'aisha', 'diego', 'priya', 'liam', 'sofia', 'kenji', 'amara', 'noah', 'zara', 'mateo', 'leah', 'arjun', 'chloe', 'omar', 'emma', 'tyrese', 'hana', 'lucas',
  'isabel', 'malik', 'nina', 'ethan', 'yuki', 'gabriel', 'fatima', 'ryan', 'mei', 'santiago', 'olivia', 'kwame', 'anya', 'daniel', 'layla', 'marcus', 'ines', 'sam', 'riya', 'theo']
const LAST = ['ortiz', 'nguyen', 'patel', 'johnson', 'kim', 'okafor', 'rossi', 'silva', 'cohen', 'ali', 'brooks', 'tanaka', 'mensah', 'garcia', 'novak', 'singh', 'murphy', 'haddad', 'lopez', 'walker',
  'chen', 'adeyemi', 'santos', 'reyes', 'fischer', 'khan', 'park', 'dubois', 'moreno', 'hughes']
function personHandle(r: () => number) {
  const f = FIRST[Math.floor(r() * FIRST.length)], l = LAST[Math.floor(r() * LAST.length)]
  const n = Math.floor(r() * 99)
  const style = Math.floor(r() * 6)
  return [`${f}.${l}`, `${f}${l}`, `${f}_${l}${n}`, `${f[0]}${l}`, `${f}.${l[0]}${n}`, `${f}${l}_`][style]
}
const AV = ['#e0567a', '#f2a541', '#4cc38a', '#4d8dff', '#a86bff', '#ff7a45', '#3ec7d6', '#d4d45a']

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) & 0x7fffffff) / 2147483647
}

interface Thread {
  lines: Line[]
  user: string
  color: string
  likes: number
  time: string
  replyLikes: number[]
  /** who posted each line of the thread (index 0 is the comment itself): a random listener, or (now and then) the song's artist */
  replyFrom: { user: string; color: string; artist: boolean }[]
}

/** one row of the feed, in the order it happened: a sung line, or a comment or reaction (yours or someone else's) */
type Entry =
  | { k: 'lyric'; id: string; index: number }
  | { k: 'post'; id: string; thread: number; to: string; text: string; author: string; mine: boolean; authorId: string; line?: number }

const NONE: ReadonlySet<string> = new Set()
interface Log {
  song: string
  items: Entry[]
  /** highest lyric line index already in the feed */
  last: number
  /** newest room comment time already in the feed */
  seen: ReadonlySet<string> // room comments already placed
  /** nothing of the song has been placed yet */
  fresh: boolean
}

const EMOJI_ONLY = /^[\p{Extended_Pictographic}️‍\s]+$/u
const isReaction = (text: string) => EMOJI_ONLY.test(text) && text.trim().length <= 8

const fmtLikes = (n: number) => (n >= 10000 ? `${(n / 1000).toFixed(0)}K` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n))
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

/** add what has happened since the last call: sung lines, and room comments that arrived; drop what was un-sung by a seek */
function sync(prev: Log, song: string, lines: Line[], active: number, room: RoomComment[] | null, roomMe: string | undefined): Log {
  const base = prev.song === song ? prev : { song, items: [], last: -1, seen: NONE, fresh: true }
  let items = base.items
  let last = base.last
  let seen = base.seen
  if (active < last) {
    items = items.filter((e) => e.k !== 'lyric' || e.index <= active)
    last = active
  }
  // someone who joins late gets the lines so far, and what was written, all at once: each comment goes where it was written
  let late = false
  const sung = lines.filter((l) => l.index > last && l.index <= active).map<Entry>((l) => ({ k: 'lyric', id: `l${l.index}`, index: l.index }))
  if (sung.length) {
    items = [...items, ...sung]
    last = active
    late = base.fresh
  }
  if (room) {
    const fresh = room.filter((c) => !seen.has(c.id)) // by id: one written without internet arrives with an old time
    if (fresh.length) {
      late ||= !seen.size
      seen = new Set(room.map((c) => c.id))
      const posts = fresh.filter((c) => c.song === song).map<Entry>((c) => ({ k: 'post', id: c.id, thread: c.thread, to: c.to, text: c.text, author: handleOf(c.author), mine: c.authorId === roomMe, authorId: c.authorId, line: c.line }))
      if (posts.length) items = [...items, ...posts]
    }
  }
  if (late) {
    const place = (e: Entry) => (e.k === 'lyric' ? e.index : (e.line ?? Infinity) + 0.5)
    items = [...items].sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)))
  }
  if (items.length > CAP) items = items.slice(-CAP)
  if (base === prev && items === prev.items) return prev
  return { song, items, last, seen, fresh: base.fresh && !sung.length }
}

/**
 * Reel comments: the song as an Instagram comment section. Each run of lyrics sung without a breath
 * is one thread: a fan posts its first line as a comment, and the rest of the run arrives as
 * replies from other listeners (made-up names), and now and then from the song's artist, verified. A pause in the singing starts a new
 * comment. Usernames, likes and times are made up. It is interactive: tap a heart to like, tap
 * Reply (or type below) to post your own comment under your name (Listen tab, else Spotify), or tap an emoji to react.
 * Everything lands in one feed in the order it happens: the newest sits at the bottom and older
 * items scroll off the top. In a listening room the comments and likes are shared: everyone in the
 * room sees each other's, live, on the song they're all hearing.
 */
export default function ClassicReel({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const myName = useMyName()
  const live = useRoom(inRoom)
  const feed = useRoom((r) => r.feed)
  const roomMe = useRoom((r) => r.me)
  const listeners = useRoom((r) => r.members.length)
  const roomName = useRoom((r) => r.members.find((m) => m.id === r.me)?.name)
  const me = handleOf(live && roomName ? roomName : myName)
  const song = songKey(track)
  const art = track.artUrl ?? coverFallback(palette, track.id)
  // the artist's own (verified) account, as a handle: "The Weeknd" -> theweeknd
  const artistHandle = (track.artist.split(/,|&| feat\.? | x /i)[0] || 'artist').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') || 'artist'
  const [liked, setLiked] = useState<Record<string, boolean>>({})
  const [log, setLog] = useState<Log>({ song: '', items: [], last: -1, seen: NONE, fresh: true })
  const [replyTo, setReplyTo] = useState<{ thread: number; user: string } | null>(null)
  const [draft, setDraft] = useState('')
  const input = useRef<HTMLInputElement>(null)
  // likes come from the room when you're in one, otherwise they're yours alone
  const likers = (k: string) => feed.likes[`${song}|${k}`] ?? []
  const isLiked = (k: string) => (live ? likers(k).includes(roomMe ?? '') : !!liked[k])
  const extra = (k: string) => (live ? likers(k).length : liked[k] ? 1 : 0)
  const toggleLike = (k: string) => (live ? roomLike(`${song}|${k}`, !isLiked(k)) : setLiked((m) => ({ ...m, [k]: !m[k] })))
  const startReply = (thread: number, user: string) => {
    setReplyTo({ thread, user })
    input.current?.focus()
  }

  // group the lines into threads at each breath
  const threads = useMemo<Thread[]>(() => {
    const r = rng(lines.length * 7919 + (lines[0]?.text.length ?? 1))
    const out: Thread[] = []
    lines.forEach((l, i) => {
      const prev = lines[i - 1]
      const gap = prev ? l.start - (prev.words.at(-1)?.end ?? prev.end) : Infinity
      if (!out.length || gap >= GAP_MS) {
        const user = personHandle(r)
        out.push({ lines: [l], user, color: AV[Math.floor(r() * AV.length)], likes: Math.floor(40 + r() ** 2.4 * 48000), time: `${1 + Math.floor(r() * 23)}h`, replyLikes: [], replyFrom: [] })
      } else out.at(-1)!.lines.push(l)
      const th = out.at(-1)!
      // roughly one reply in six comes from the artist, verified; the rest from other listeners
      const fromArtist = th.lines.length > 1 && r() < 0.17
      th.replyLikes.push(Math.floor((fromArtist ? 900 : 5) + r() ** 2 * (fromArtist ? 60000 : 9000)))
      th.replyFrom.push({ user: fromArtist ? '' : personHandle(r), color: AV[Math.floor(r() * AV.length)], artist: fromArtist })
    })
    return out
  }, [lines])
  const byIndex = useMemo(() => {
    const m = new Map<number, { t: Thread; pos: number }>()
    threads.forEach((t) => t.lines.forEach((l, pos) => m.set(l.index, { t, pos })))
    return m
  }, [threads])

  const cur = threads.findIndex((t) => t.lines.some((l) => l.index === active))
  const curThread = cur >= 0 ? threads[cur] : undefined
  const roomComments = live ? feed.comments : null
  useEffect(() => {
    setLog((p) => sync(p, song, lines, active, roomComments, roomMe ?? undefined))
  }, [song, lines, active, roomComments, roomMe])
  const items = log.items
  const spring = reduced ? { duration: 0 } : { type: 'spring' as const, stiffness: 380, damping: 34 }
  const enter = reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }
  const rest = reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }

  const add = (e: Entry) => setLog((p) => ({ ...p, items: [...p.items, e].slice(-CAP) }))
  // a reply goes under the comment you picked; otherwise under the comment being sung now
  const send = (text: string) => {
    const body = text.slice(0, 200)
    const thread = replyTo?.thread ?? curThread?.lines[0].index ?? 0
    const to = replyTo?.user ?? curThread?.user ?? ''
    if (live) roomComment(song, thread, to, body, active)
    else add({ k: 'post', id: uid(), thread, to, text: body, author: me, mine: true, authorId: '', line: active })
    setReplyTo(null)
  }
  const submit = () => {
    const text = draft.trim()
    if (!text) return
    send(text)
    setDraft('')
  }

  const like = (k: string, base: number, size: number) => {
    const on = isLiked(k)
    const n = base + extra(k)
    return (
      <button className={`igc-like ${on ? 'liked' : ''}`} onClick={() => toggleLike(k)} aria-pressed={on} aria-label={on ? 'Unlike' : 'Like'}>
        <Heart size={size} weight={on ? 'fill' : 'regular'} className={on ? 'on' : ''} />
        {n > 0 ? fmtLikes(n) : null}
      </button>
    )
  }

  const row = (e: Entry) => {
    if (e.k === 'lyric') {
      const info = byIndex.get(e.index)
      if (!info) return null
      const { t, pos } = info
      const now = e.index === active
      if (pos === 0) {
        const isLive = t === curThread
        return (
          <div className={`igc-comment ${now ? 'now' : ''} ${isLive ? 'live' : ''}`}>
            <span className="igc-av" style={{ background: t.color }}>{t.user[0].toUpperCase()}</span>
            <div className="igc-body">
              <p className="igc-meta"><b>{t.user}</b> <span>{t.time}</span></p>
              <p className="igc-text">{t.lines[0].text}</p>
              <p className="igc-actions">
                <button onClick={() => startReply(t.lines[0].index, t.user)}>Reply</button>
              </p>
            </div>
            {like(`c${t.lines[0].index}`, t.likes, 15)}
          </div>
        )
      }
      const from = t.replyFrom[pos] ?? { user: 'listener', color: AV[0], artist: false }
      const who = from.artist ? artistHandle : from.user
      return (
        <div className={`igc-comment reply ${now ? 'now' : ''} ${from.artist ? 'artist' : ''}`}>
          {from.artist ? <img className="igc-av art" src={art} alt="" /> : <span className="igc-av" style={{ background: from.color }}>{who[0].toUpperCase()}</span>}
          <div className="igc-body">
            <p className="igc-meta"><b>{who}</b>{from.artist && <SealCheck size={13} weight="fill" className="igc-verified" />} <span>{t.time}</span>{from.artist && <span className="igc-creator">Artist</span>}</p>
            <p className="igc-text"><span className="igc-at">@{t.user}</span> {t.lines[pos].text}</p>
            <p className="igc-actions"><button onClick={() => startReply(t.lines[0].index, who)}>Reply</button></p>
          </div>
          {like(`r${e.index}`, t.replyLikes[pos] ?? 12, 13)}
        </div>
      )
    }
    const reaction = isReaction(e.text)
    return (
      <div className={`igc-comment reply ${e.mine ? 'mine' : 'friend'} ${reaction ? 'reaction' : ''}`}>
        <span className={`igc-av ${e.mine ? 'me' : 'pal'}`} aria-hidden="true">{e.author[0].toUpperCase()}</span>
        <div className="igc-body">
          <p className="igc-meta"><b>{e.author}</b> <span>now</span>{!e.mine && <span className="igc-creator">In your room</span>}</p>
          <p className="igc-text">{e.to && <span className="igc-at">@{e.to}</span>} {e.text}</p>
          <p className="igc-actions">
            {e.mine && !live ? <button onClick={() => setLog((p) => ({ ...p, items: p.items.filter((x) => x.id !== e.id) }))}>Delete</button> : <button onClick={() => startReply(e.thread, e.author)}>Reply</button>}
          </p>
        </div>
        {like(`m${e.id}`, 0, 13)}
      </div>
    )
  }

  return (
    <div className="reel igc" style={baseVars(settings, palette)}>
      <div className="igc-sheet">
        <div className="igc-poster">
          <img src={art} alt="" />
          <div className="igc-poster-meta">
            <b>{track.title}</b>
            <span>{track.artist}</span>
          </div>
          {live && <span className="igc-together">Listening with {listeners - 1 || 'nobody yet'}</span>}
        </div>
        <div className="igc-grab" aria-hidden="true" />
        <p className="igc-title">Comments</p>
        <div className="igc-list" data-count={items.length}>
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((e) => (
              <motion.div key={e.id} layout className="igc-item" data-kind={e.k} data-idx={e.k === 'lyric' ? e.index : undefined} initial={enter} animate={rest} exit={{ opacity: 0, transition: { duration: 0.2 } }} transition={spring}>
                {row(e)}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <form className="igc-bar" onSubmit={(e) => { e.preventDefault(); submit() }}>
          {replyTo && (
            <p className="igc-replying">
              Replying to <b>@{replyTo.user}</b>
              <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply"><X size={14} weight="bold" /></button>
            </p>
          )}
          <div className="igc-emoji">
            {EMOJI.map((e) => (
              <button type="button" key={e} onClick={() => send(e)} aria-label={`React ${e}`}>{e}</button>
            ))}
          </div>
          <label className="igc-input">
            <span className="igc-av me" aria-hidden="true">{me[0].toUpperCase()}</span>
            <input ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={replyTo ? `Reply to @${replyTo.user}…` : `Add a comment as ${me}…`} aria-label="Write a comment" maxLength={200}
              onKeyDown={(e) => e.key === 'Escape' && setReplyTo(null)} />
            <button type="submit" className="igc-post" disabled={!draft.trim()} aria-label="Post"><PaperPlaneRight size={18} weight="fill" /></button>
          </label>
        </form>
      </div>
    </div>
  )
}
