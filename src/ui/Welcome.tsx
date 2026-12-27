import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight } from '@phosphor-icons/react'
import { BACKDROPS, HAMSTERS, defaultHamster, type Backdrop } from '@/core/avatars'
import { setMyAvatar, setMyName } from '@/core/identity'
import { FIRST_RUN } from '@/state/settings'
import { Avatar, BackdropTile } from '@/ui/Avatar'
import './welcome.css'
import { save } from '@/state/save'

/**
 * The first-run welcome, for someone new to HibiQ only (nothing of theirs was saved on this PC). Three
 * short steps: your name, your pet's face, its background. The pet stays on the right the whole time and
 * changes as you pick, and the last step sends it off into the app. Each step can be skipped; nothing
 * here is needed to play music. It waits for the opening film to finish.
 */
const DONE = 'hibiq.welcomed'
const wanted = () => FIRST_RUN && location.hash !== '#mini' && !localStorage.getItem(DONE) && (!navigator.webdriver || localStorage.getItem('hibiq.force-welcome') === '1')

export default function Welcome({ reduced }: { reduced: boolean }) {
  const [on, setOn] = useState(wanted)
  const [ready, setReady] = useState(false)
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [pet, setPet] = useState(() => defaultHamster(String(Date.now())))
  const [bg, setBg] = useState<Backdrop>('sunny')
  const [leaving, setLeaving] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)

  // after the opening film: it is a portal of its own, gone when it ends
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => {
      if (document.querySelector('.startup-intro')) return
      clearInterval(t)
      // looked at again: a test harness may have marked it done after the page opened
      if (localStorage.getItem(DONE)) setOn(false)
      else setReady(true)
    }, 200)
    return () => clearInterval(t)
  }, [on])
  useEffect(() => {
    if (!ready) return
    const h = requestAnimationFrame(() => (step === 0 ? field.current : box.current?.querySelector<HTMLElement>('[aria-checked="true"]'))?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(h)
  }, [ready, step])

  if (!on || !ready) return null
  const finish = () => {
    if (name.trim()) setMyName(name.trim())
    setMyAvatar({ hamster: pet, backdrop: bg })
    save(DONE, '1')
    if (reduced) return setOn(false)
    setLeaving(true)
    setTimeout(() => setOn(false), 1300)
  }
  const skip = () => { save(DONE, '1'); setOn(false) }
  const next = () => (step < 2 ? setStep(step + 1) : finish())
  const petName = HAMSTERS.find((h) => h.id === pet)?.name ?? ''
  const who = name.trim() || 'there'
  const steps = [
    { title: 'What should we call you?', note: 'Friends see it when you listen together. You can change it later in the menu.' },
    { title: 'Pick a face', note: 'Your pet stands for you in rooms, and waves when you join.' },
    { title: 'And somewhere to sit', note: 'A background behind your pet. Each one moves a little.' },
  ]

  return createPortal(
    <div ref={box} className={`welcome ${leaving ? 'leaving' : ''} ${reduced ? 'calm' : ''}`} role="dialog" aria-modal="true" aria-labelledby="welcome-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.preventDefault(); skip() }
        e.stopPropagation()
      }}>
      <div className="welcome-in">
        <header className="welcome-top">
          <ol className="welcome-steps" aria-label={`Step ${step + 1} of 3`}>
            {[0, 1, 2].map((i) => <li key={i} data-on={i <= step || undefined} />)}
          </ol>
          <button type="button" className="welcome-skip" onClick={skip}>Skip for now</button>
        </header>

        <div className="welcome-body">
          <section className="welcome-text" key={step}>
            <p className="welcome-kicker">{step === 0 ? 'Welcome to HibiQ' : `Hi, ${who}`}</p>
            <h2 id="welcome-title">{steps[step].title}</h2>
            <p className="welcome-note">{steps[step].note}</p>

            {step === 0 && (
              <form className="welcome-name" onSubmit={(e) => { e.preventDefault(); next() }}>
                <label htmlFor="welcome-name" className="sr-only">Your name</label>
                <input ref={field} id="welcome-name" value={name} maxLength={24} autoComplete="nickname" spellCheck={false} placeholder="Your name" onChange={(e) => setName(e.target.value)} />
              </form>
            )}
            {step === 1 && (
              <div className="welcome-grid" role="radiogroup" aria-label="Pet faces">
                {HAMSTERS.map((h) => (
                  <button key={h.id} type="button" role="radio" aria-checked={pet === h.id} aria-label={h.name} title={h.name} tabIndex={pet === h.id ? 0 : -1} onClick={() => setPet(h.id)}
                    onKeyDown={(e) => {
                      const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 8, ArrowUp: -8 }[e.key]
                      if (!d) return
                      e.preventDefault()
                      const i = (HAMSTERS.findIndex((x) => x.id === pet) + d + HAMSTERS.length) % HAMSTERS.length
                      setPet(HAMSTERS[i].id)
                      requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('.welcome-grid [aria-checked="true"]')?.focus())
                    }}>
                    <Avatar hamster={h.id} backdrop="none" size={44} />
                  </button>
                ))}
              </div>
            )}
            {step === 2 && (
              <div className="welcome-bgs" role="radiogroup" aria-label="Backgrounds">
                {BACKDROPS.map((b) => (
                  <button key={b.id} type="button" role="radio" aria-checked={bg === b.id} tabIndex={bg === b.id ? 0 : -1} onClick={() => setBg(b.id)}
                    onKeyDown={(e) => {
                      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
                      if (!d) return
                      e.preventDefault()
                      const i = (BACKDROPS.findIndex((x) => x.id === bg) + d + BACKDROPS.length) % BACKDROPS.length
                      setBg(BACKDROPS[i].id)
                      requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('.welcome-bgs [aria-checked="true"]')?.focus())
                    }}>
                    <BackdropTile id={b.id} size={56} live />
                    <span>{b.name}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="welcome-actions">
              {step > 0 && (
                <button type="button" className="welcome-back" onClick={() => setStep(step - 1)} aria-label="Back">
                  <ArrowLeft size={16} weight="bold" />
                </button>
              )}
              <button type="button" className="welcome-next" onClick={next}>
                {step === 0 ? (name.trim() ? 'That is me' : 'Stay anonymous') : step === 1 ? `Go with ${petName}` : 'Start listening'}
                <ArrowRight size={16} weight="bold" />
              </button>
            </div>
          </section>

          <figure className="welcome-pet" aria-hidden="true">
            <div className="welcome-stage" key={`${pet}-${bg}`}>
              <Avatar hamster={pet} backdrop={step === 0 ? 'none' : bg} size={220} className="av-live" />
            </div>
            <figcaption>
              <b>{name.trim() || 'You'}</b>
              <span>{step === 0 ? 'say hello' : petName}</span>
            </figcaption>
          </figure>
        </div>
      </div>
    </div>,
    document.body,
  )
}
