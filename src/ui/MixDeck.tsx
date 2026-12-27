import { useEffect, useRef } from 'react'
import { registerDecks, useMix, type Deck } from '@/core/mixer'
import { loadYouTubeApi as loadApi } from '@/core/youtube'

function makeDeck(host: HTMLElement): Promise<Deck> {
  return loadApi().then(
    () =>
      new Promise((resolve) => {
        let current = ''
        let failed = false
        const p = new window.YT!.Player(host, {
          width: '100%',
          height: '100%',
          playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0, modestbranding: 1, origin: location.origin },
          events: {
            // 100: removed/private, 101/150: the owner blocks embedding
            onError: () => (failed = true),
            onReady: () =>
              resolve({
                // cue at the entry point, then wait until YouTube reports the video is ready
                load: (id, start) =>
                  new Promise((done, fail) => {
                    failed = false
                    if (id && id !== current) {
                      current = id
                      p.loadVideoById({ videoId: id, startSeconds: start })
                    } else p.seekTo(start, true)
                    const t0 = performance.now()
                    const wait = () => {
                      if (failed) {
                        current = '' // forget the broken video so the next load starts fresh
                        return fail(new Error('YouTube will not play this version here'))
                      }
                      if (p.getDuration() > 0) return done()
                      if (performance.now() - t0 > 9000) {
                        current = ''
                        return fail(new Error('The version did not load in time'))
                      }
                      setTimeout(wait, 150)
                    }
                    setTimeout(wait, 300)
                  }),
                play: () => p.playVideo(),
                pause: () => p.pauseVideo(),
                setVolume: (v) => p.setVolume(Math.max(0, Math.min(100, v))),
                time: () => p.getCurrentTime() || 0,
                duration: () => p.getDuration() || 0,
                playing: () => p.getPlayerState() === window.YT!.PlayerState.PLAYING,
                seek: (s) => p.seekTo(s, true),
              }),
          },
        })
      }),
  )
}

/**
 * The automix decks: two YouTube players. The one playing is shown as a small picture-in-picture
 * (YouTube's player must stay visible); the other waits, hidden, with the next version cued.
 */
export default function MixDeck() {
  const a = useRef<HTMLDivElement>(null)
  const b = useRef<HTMLDivElement>(null)
  const { on, active, status } = useMix()
  useEffect(() => {
    if (!on) return
    let alive = true
    void Promise.all([makeDeck(a.current!), makeDeck(b.current!)]).then(([da, db]) => alive && registerDecks(da, db))
    return () => {
      alive = false
    }
  }, [on])
  if (!on) return null
  return (
    <div className="mixdeck glass" aria-label="Automix player">
      <div className={`mixdeck-slot ${active === 0 ? 'on' : ''}`}><div ref={a} /></div>
      <div className={`mixdeck-slot ${active === 1 ? 'on' : ''}`}><div ref={b} /></div>
      <p className="mixdeck-status">{status}</p>
    </div>
  )
}
