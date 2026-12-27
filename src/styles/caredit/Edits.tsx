import { useEffect, useRef } from 'react'
import { loadYouTubeApi, type YTPlayer } from '@/core/youtube'
import type { RefObject } from 'react'
import { Deck, EDITS, energyOf, tagsOf, type Edit } from './pool'

/**
 * Edits mode: creator edits played through YouTube's official IFrame Player API, muted (the song is
 * the soundtrack), sized to the video's own frame so it fills the screen with no bars. Two players
 * take turns: one is on screen, and the spare behind it already plays the next edit, slowly, past
 * YouTube's own title card. So a refresh swaps at once. When clicks come faster than YouTube can
 * load, nothing is ignored: `next` answers false, the caller holds the screen with a photo, and the
 * spare takes over as soon as it is ready and the clicking has stopped. Local clips (an optional
 * folder of your own files) ride in the same deck.
 */
const PLAYING = 1
const ENDED = 0
/** a machine too weak to keep a spare running loads it this long before the end */
const LEAD_S = 13
/** and the change happens this long before the end, before YouTube shows its end screen */
const LEAVE_S = 5
/** seconds of playback until YouTube's own title, badge and logo have faded (about 4.2 measured) */
const CHROME_S = 5.5
/** after a pause YouTube shows its controls again for about this long */
const RESUME_S = 4
/** a held photo stays at least this long after the last click */
const HOLD_MS = 1100

interface Slot {
  host: HTMLDivElement
  edit: Edit | null
  yt: YTPlayer | null
  video: HTMLVideoElement | null
  /** it has played at least once */
  live: boolean
  /** video time from which nothing of YouTube's own is on it */
  clean: number
  /** nothing but the picture shows: it can go on screen at any moment */
  ready: boolean
  since: number
}

export interface EditsProps {
  playing: boolean
  local: Edit[]
  /** an edit came on screen */
  onNow: (e: Edit) => void
  /** nothing to show right now: a photo has to hold the screen */
  onHold: () => void
  onSkip: (e: Edit, why: string) => void
  /** filled with a way to ask for another edit: true when it is on screen at once, false when it is on its way */
  next: RefObject<(() => boolean) | null>
}

export default function Edits({ playing, local, onNow, onHold, onSkip, next }: EditsProps) {
  const a = useRef<HTMLDivElement>(null)
  const b = useRef<HTMLDivElement>(null)
  const api = useRef<{ setPlaying: (p: boolean) => void; setLocal: (l: Edit[]) => void } | null>(null)
  const cbs = useRef({ onNow, onHold, onSkip })
  cbs.current = { onNow, onHold, onSkip }
  const playingRef = useRef(playing)
  playingRef.current = playing
  const localRef = useRef(local)
  localRef.current = local

  useEffect(() => {
    let dead = false
    let YT: NonNullable<typeof window.YT> | null = null
    const byId = () => new Map([...EDITS, ...localRef.current].map((e) => [e.id, e]))
    let pool = byId()
    const deck = new Deck([...pool.keys()], undefined, undefined, (id) => tagsOf(pool.get(id)), (id) => energyOf(pool.get(id)))
    const bad = new Set<string>()
    const slots: Slot[] = [a.current!, b.current!].map((host) => ({ host, edit: null, yt: null, video: null, live: false, clean: CHROME_S, ready: false, since: 0 }))
    /** the slot on screen; -1 while a photo holds it */
    let on = -1
    let spare = 0
    let clicked = -1e9
    let running = false

    const clear = (s: Slot) => {
      try {
        s.yt?.destroy()
      } catch {
        /* already gone */
      }
      if (s.video) {
        URL.revokeObjectURL(s.video.src)
        s.video.removeAttribute('src')
        s.video.load()
      }
      s.host.replaceChildren()
      Object.assign(s, { edit: null, yt: null, video: null, live: false, clean: CHROME_S, ready: false })
    }
    const timeOf = (s: Slot) => {
      try {
        return s.yt ? s.yt.getCurrentTime() : (s.video?.currentTime ?? 0)
      } catch {
        return 0
      }
    }
    const lengthOf = (s: Slot) => {
      try {
        return s.yt ? s.yt.getDuration() : (s.video?.duration ?? 0)
      } catch {
        return 0
      }
    }
    const play = (s: Slot) => (s.yt ? s.yt.playVideo?.() : void s.video?.play().catch(() => {}))
    const pause = (s: Slot) => (s.yt ? s.yt.pauseVideo?.() : s.video?.pause())
    const rate = (s: Slot, r: number) => (s.yt as unknown as { setPlaybackRate?: (r: number) => void } | null)?.setPlaybackRate?.(r)

    const pick = (): Edit | null => {
      for (let i = 0; i < pool.size + 1; i++) {
        const id = deck.next()
        const e = pool.get(id)
        if (e && !bad.has(id)) return e
      }
      return null
    }
    const strikes = new Map<string, number>()
    /** `passing`: a playback hiccup (YouTube error 5), worth another try later; twice and it's out */
    const fail = (s: Slot, why: string, passing = false) => {
      if (dead || !s.edit) return
      const id = s.edit.id
      const n = (strikes.get(id) ?? 0) + 1
      strikes.set(id, n)
      if (!passing || n > 1) bad.add(id)
      cbs.current.onSkip(s.edit, why)
      // on screen YouTube draws its error there: the spare or a photo covers it
      if (s === slots[on]) return void change(true)
      clear(s)
      keep()
    }

    const load = (s: Slot) => {
      const e = pick()
      if (!e || dead) return
      clear(s)
      s.edit = e
      s.since = performance.now()
      s.host.style.setProperty('--a', String(e.aspect))
      if (e.file) {
        const v = document.createElement('video')
        v.muted = true
        v.playsInline = true
        v.preload = 'auto'
        v.src = URL.createObjectURL(e.file)
        v.onloadeddata = () => {
          // the same rules as the YouTube pool: landscape, 1080p or better
          if (v.videoWidth <= v.videoHeight) return fail(s, 'not landscape')
          if (Math.min(v.videoWidth, v.videoHeight) < 1080) return fail(s, 'below 1080p')
          e.aspect = v.videoWidth / v.videoHeight
          s.host.style.setProperty('--a', String(e.aspect))
          s.live = s.ready = true
        }
        v.onerror = () => fail(s, 'could not be played')
        v.onended = () => s === slots[on] && change()
        s.video = v
        s.host.append(v)
        return
      }
      if (!YT) return
      const el = document.createElement('div')
      s.host.append(el)
      s.yt = new YT.Player(el, {
        videoId: e.id,
        host: 'https://www.youtube-nocookie.com',
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 1, mute: 1, controls: 0, cc_load_policy: 0, cc_lang_pref: 'zz', disablekb: 1, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0, modestbranding: 1, origin: location.origin.startsWith('http') ? location.origin : undefined },
        events: {
          onReady: (ev: { target: YTPlayer }) => {
            ev.target.mute()
            capsOff(ev.target)
            ev.target.playVideo()
          },
          // the captions module loads after playback starts, and some videos turn captions on by
          // default: switch them off again whenever it (re)loads and when the edit starts playing
          onApiChange: () => s.yt && capsOff(s.yt),
          onStateChange: (ev: { data: number }) => {
            if (dead || !s.yt) return
            if (ev.data === PLAYING) {
              capsOff(s.yt)
              s.live = true
            } else if (ev.data === ENDED) {
              if (s === slots[on]) change()
              else rest(s)
            }
          },
          // 2 bad id, 5 html5 error, 100 removed or private, 101/150 owner turned off embedding
          onError: (ev: { data: number }) => fail(s, ev.data === 101 || ev.data === 150 ? 'embedding turned off by its owner' : ev.data === 100 ? 'removed or private' : `player error ${ev.data}`, ev.data === 5),
        },
      })
    }
    /** a spare that waited until its end goes back to the start, past the title card */
    const rest = (s: Slot) => {
      s.ready = false
      s.clean = CHROME_S + RESUME_S
      rate(s, 1)
      ;(s.yt as unknown as { seekTo?: (t: number, ahead: boolean) => void } | null)?.seekTo?.(CHROME_S, true)
      play(s)
    }

    /** no captions (auto-captions like "[Music]", or speech) over the edit */
    const capsOff = (p: YTPlayer) => {
      const t = p as unknown as { unloadModule?: (m: string) => void; setOption?: (m: string, k: string, v: object) => void }
      for (const m of ['captions', 'cc']) {
        try {
          t.setOption?.(m, 'track', {})
          t.unloadModule?.(m)
        } catch {
          /* this player has no such module */
        }
      }
    }

    const remaining = () => (on < 0 ? 0 : lengthOf(slots[on]) - timeOf(slots[on]))
    /** start the spare when it is nearly wanted: a second player is heavy on memory */
    const keep = () => {
      const s = slots[spare]
      if (!running || dead || s.edit) return
      if (on < 0 || (lengthOf(slots[on]) > 0 && remaining() < LEAD_S)) load(s)
    }
    /** put the spare on screen and make room for the next one */
    const swap = (quick: boolean) => {
      const s = slots[spare]
      const old = on < 0 ? null : slots[on]
      for (const x of slots) x.host.classList.toggle('quick', quick)
      on = spare
      spare = 1 - on
      rate(s, 1)
      if (playingRef.current) play(s)
      else pause(s)
      s.host.classList.add('on')
      cbs.current.onNow(s.edit!)
      if (old) retire(old)
    }
    /** fade a slot out; it is emptied once it can't be seen, and then takes the edit after the next */
    const retire = (s: Slot) => {
      s.host.classList.remove('on')
      s.ready = false
      const was = s.edit
      window.setTimeout(() => {
        if (dead || s.edit !== was || s === slots[on]) return
        clear(s)
        keep()
      }, 700)
    }
    /** another edit, now: true when one was ready. Otherwise a photo holds the screen until it is. */
    const change = (quick = false) => {
      if (slots[spare].ready && performance.now() - clicked > (on < 0 ? HOLD_MS : 0)) {
        swap(quick)
        return true
      }
      if (on >= 0) {
        for (const x of slots) x.host.classList.toggle('quick', true)
        const old = slots[on]
        on = -1
        retire(old)
        // the spare is the other slot and may be empty on a weak machine
        keep()
      }
      cbs.current.onHold()
      return false
    }

    const tick = window.setInterval(() => {
      const s = slots[spare]
      const music = playingRef.current
      if (s.yt && s.edit && s.live) {
        const t = timeOf(s)
        if (!s.ready && (music || on < 0) && t >= s.clean) {
          s.ready = true
          rate(s, 0.25) // it only has to stay alive: a quarter of the frames to decode
        } else if (s.ready && lengthOf(s) > 0 && lengthOf(s) - t < LEAD_S) rest(s)
      } else if (s.yt && s.edit && performance.now() - s.since > 25000) fail(s, 'did not start', true)
      if (on < 0) {
        if (s.ready && performance.now() - clicked > HOLD_MS) swap(false)
        else if (s.yt && s.live && !s.ready && !music) play(s)
      } else if (music) {
        const left = remaining()
        if (slots[on].yt && lengthOf(slots[on]) > 0 && left < LEAVE_S && s.ready) swap(false)
      }
      keep()
    }, 100)

    api.current = {
      setPlaying: (p) => {
        if (on >= 0) (p ? play : pause)(slots[on])
        const s = slots[spare]
        if (!s.yt || !s.live || on < 0) return
        if (p) {
          // it shows its controls for a moment after the pause
          s.clean = timeOf(s) + RESUME_S
          s.ready = false
          rate(s, 1)
          play(s)
        } else {
          s.ready = false
          pause(s)
        }
      },
      setLocal: () => {
        pool = byId()
        deck.setIds([...pool.keys()])
      },
    }
    const ask = () => {
      const done = change(true)
      clicked = performance.now()
      return done
    }
    next.current = ask
    ;(window as unknown as { __hibiqEdits?: unknown }).__hibiqEdits = {
      skip: ask,
      fail: (code: number) => fail(slots[on < 0 ? spare : on], `player error ${code}`, code === 5),
      now: () => {
        const s = slots[on < 0 ? spare : on]
        let q: string[] = []
        let pq = ''
        try {
          q = s.yt?.getAvailableQualityLevels?.() ?? []
          pq = s.yt?.getPlaybackQuality?.() ?? ''
        } catch {
          /* not ready */
        }
        const f = s.host.querySelector('iframe, video')?.getBoundingClientRect()
        return { id: s.edit?.id, started: on >= 0, levels: q, quality: pq, box: f && { w: f.width, h: f.height }, bad: [...bad], cur: on, held: on < 0, switching: on < 0 || !slots[spare].ready, slots: slots.map((x) => ({ id: x.edit?.id, ready: x.ready, started: x.live, on: x.host.classList.contains('on'), t: timeOf(x) })) }
      },
    }

    const go = () => {
      if (dead) return
      running = true
      keep()
    }
    if (EDITS.length) {
      loadYouTubeApi().then(() => {
        YT = window.YT!
        go()
      }, () => {
        // offline: only local clips can play
        if (localRef.current.length) go()
        else cbs.current.onSkip({ id: '', creator: '', event: '', car: '', aspect: 16 / 9 }, 'offline')
      })
    } else go()

    return () => {
      dead = true
      clearInterval(tick)
      slots.forEach(clear)
      api.current = null
      next.current = null
      delete (window as unknown as { __hibiqEdits?: unknown }).__hibiqEdits
    }
  }, [next])

  useEffect(() => api.current?.setPlaying(playing), [playing])
  useEffect(() => api.current?.setLocal(local), [local])

  return (
    <div className="ed-stage" aria-hidden="true">
      <div ref={a} className="ed-slot" />
      <div ref={b} className="ed-slot" />
    </div>
  )
}
