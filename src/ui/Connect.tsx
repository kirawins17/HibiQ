import { COMPUTER } from '@/core/platform'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { CaretDown, FileAudio, MagnifyingGlass } from '@phosphor-icons/react'
import { startDesktop } from '@/core/session'
import { requestSearch } from '@/state/intents'
import MetalButton from './MetalButton'
import './connect.css'
import { save } from '@/state/save'

const CreditsDialog = lazy(() => import('./CreditsDialog'))

/**
 * HibiQ's own page: the start, and wherever no song plays. The wordmark is the hero; one clear action (follow this
 * PC, no login). Your own files and YouTube search sit behind "More ways to connect", which opens in place, so the
 * page fits a 1366 x 768 window without scrolling.
 */
export default function Connect({ onPickFiles, following, notice }: { onPickFiles: () => void; /** this PC's players are followed already */ following: boolean; notice: string | null }) {
  const [more, setMore] = useState(false)
  const [credits, setCredits] = useState<boolean | null>(null) // null: never opened, so its code is not loaded
  const [said, setSaid] = useState(0)
  const creditsBtn = useRef<HTMLButtonElement>(null)
  const base = import.meta.env.BASE_URL
  useEffect(() => {
    if (!said) return
    const t = window.setTimeout(() => setSaid(0), 5000)
    return () => clearTimeout(t)
  }, [said])

  return (
    <main className={`start ${more ? 'more' : ''}`}>
      <h1 className="connect-mark start-mark">
        <img src={`${base}brand/hibiq-logo-640.webp`} srcSet={`${base}brand/hibiq-logo-320.webp 320w, ${base}brand/hibiq-logo-640.webp 640w`} sizes="(max-width: 600px) 86vw, 560px" alt="HibiQ" width={640} height={199} />
      </h1>
      <p className="start-lede">Live lyrics for whatever this {COMPUTER} is playing.</p>
      <div className="start-actions">
        <MetalButton
          onClick={() => {
            save('hibiq.lastSource', 'desktop')
            startDesktop()
            setSaid((n) => n + 1)
          }}
        >
          Follow this {COMPUTER}
        </MetalButton>
      </div>
      {/* one line of its own height: a fault, then the answer to the button, then what it can follow */}
      {notice
        ? <p className="start-note start-error" role="alert">{notice}</p>
        : <p className="start-note" role={said ? 'status' : undefined}>{said && following ? `Following this ${COMPUTER}. The lyrics open here with the next song.` : 'Spotify, YouTube, a browser tab, anything. No login required.'}</p>}

      <button type="button" className="start-more" aria-expanded={more} aria-controls="start-ways" onClick={() => setMore((m) => !m)}>
        More ways to connect <CaretDown size={14} weight="bold" aria-hidden="true" />
      </button>
      {more && (
        <section id="start-ways" className="start-ways" aria-label="More ways to connect">
          <div className="start-way">
            <FileAudio size={22} weight="fill" aria-hidden="true" />
            <div>
              <h2>Your own files</h2>
              <p>An audio file and its .lrc. You can also drop them anywhere on this page.</p>
              <button type="button" className="start-small" onClick={onPickFiles}>Choose files</button>
            </div>
          </div>
          <div className="start-way">
            <MagnifyingGlass size={22} weight="bold" aria-hidden="true" />
            <div>
              <h2>Search and play</h2>
              <p>Find songs and play them here, in the YouTube player.</p>
              <button type="button" className="start-small" onClick={() => requestSearch('')}>Open search</button>
            </div>
          </div>
        </section>
      )}
      <button ref={creditsBtn} type="button" className="start-credits" aria-haspopup="dialog" aria-expanded={!!credits} onClick={() => setCredits(true)}>Credits</button>
      {credits !== null && <Suspense><CreditsDialog open={credits} from={() => creditsBtn.current} onClose={() => setCredits(false)} /></Suspense>}
    </main>
  )
}
