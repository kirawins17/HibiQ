import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { X } from '@phosphor-icons/react'
import { chooseEggFolder, eggFolderSupported } from '@/core/eggMedia'
import { EGGS, LOOP_SHOW_MS, POPUP_69, RIP_LINE, closeEgg, dismiss69, dismissBadge, isFilm, runItBack, startEggWatch, useEggStage } from '@/core/eggs'
import { ACHIEVEMENTS, type AchievementId } from '@/core/achievements'
import { playPing } from '@/core/chime'
import { ACHIEVEMENT_ICONS } from '@/ui/Achievements'
import { usePlayback } from '@/state/playback'
import './eggstage.css'

const Film = lazy(() => import('@/ui/egg/Film'))
const Confetti = lazy(() => import('@/styles/msgfx').then((m) => ({ default: m.ScreenEffect })))

const pop = (reduced: boolean) => ({
  initial: reduced ? { opacity: 0 } : { opacity: 0, y: 26, scale: 0.86 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: reduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.94, transition: { duration: 0.18, ease: 'easeIn' as const } },
  transition: reduced ? { duration: 0.15 } : { type: 'spring' as const, stiffness: 460, damping: 30, mass: 0.8 },
})

/** the owner's edit or GIF: it loops, then steps away */
// `m` comes in as a prop, not from the store: while it eases out, AnimatePresence keeps rendering this
// component after the store's media is already null, so reading the store here would crash the app
type Media = NonNullable<ReturnType<typeof useEggStage.getState>['media']>
function EggMedia({ m, reduced }: { m: Media; reduced: boolean }) {
  const [i, setI] = useState(0)
  const v = useRef<HTMLVideoElement>(null)
  const def = EGGS[m.egg]
  const file = m.files[i % m.files.length]

  useEffect(() => {
    const t = window.setTimeout(closeEgg, LOOP_SHOW_MS)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    if (v.current && m.egg === 'tokyo-drift') v.current.playbackRate = 0.6
  }, [m.egg, i])

  return (
    <motion.figure className="egg-media" aria-label={def.name} {...pop(reduced)}>
      {file.kind === 'video' ? (
        <video
          key={file.url}
          ref={v}
          src={file.url}
          muted
          playsInline
          autoPlay
          loop={m.files.length === 1}
          onEnded={() => setI((n) => n + 1)}
          onLoadedMetadata={(e) => { if (m.egg === 'tokyo-drift') e.currentTarget.playbackRate = 0.6 }}
        />
      ) : (
        <img key={file.url} src={file.url} alt="" />
      )}
      <figcaption>
        <span>Edit: {file.credit}</span>
        {def.rip && <span className="egg-rip">{RIP_LINE}</span>}
      </figcaption>
      <button className="egg-x" onClick={closeEgg} aria-label="Close"><X size={14} weight="bold" /></button>
    </motion.figure>
  )
}

/** no file for this egg: the chime and the achievement still happened, so say where the edit goes */
function MissingCard({ egg, reduced }: { egg: keyof typeof EGGS; reduced: boolean }) {
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    if (asked) return
    const t = window.setTimeout(closeEgg, 8000)
    return () => clearTimeout(t)
  }, [asked])
  return (
    <motion.div className="egg-note" role="status" {...pop(reduced)}>
      <b>{EGGS[egg].name}</b>
      {EGGS[egg].rip && <span className="egg-rip">{RIP_LINE}</span>}
      <span>Your edit is not in the egg folder yet.</span>
      {eggFolderSupported() && (
        <button onClick={() => { setAsked(true); void chooseEggFolder().finally(closeEgg) }}>Choose folder</button>
      )}
    </motion.div>
  )
}

function Popup69({ reduced }: { reduced: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && dismiss69()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])
  return (
    <motion.div className="egg-69" role="dialog" aria-label="69 tracks" {...pop(reduced)}>
      <p>{POPUP_69}</p>
      <button className="egg-go" onClick={runItBack} autoFocus>Run It Back</button>
      <button className="egg-x" onClick={dismiss69} aria-label="Close"><X size={14} weight="bold" /></button>
    </motion.div>
  )
}

/** Mounted once in App: the 69 popup, the owner's edits, the missing card and the confetti. */
export default function EggStage({ reduced, lite, onPlayPause }: { reduced: boolean; lite: boolean; onPlayPause: () => void }) {
  const { popup69, media, card, fx } = useEggStage()
  const palette = usePlayback((s) => s.palette)
  useEffect(() => startEggWatch(), [])
  // the album art steps aside while an edit plays
  useEffect(() => {
    if (!media) return
    document.body.dataset.eggMedia = '1'
    return () => void delete document.body.dataset.eggMedia
  }, [media])
  const badge = useEggStage((e) => e.badge)
  const takeover = useEggStage((e) => e.takeover)
  return (
    <>
      <div className="egg-slot">
        <AnimatePresence mode="popLayout">
          {popup69 && <Popup69 key="69" reduced={reduced} />}
          {media && <EggMedia key={`m-${media.egg}`} m={media} reduced={reduced} />}
          {card && <MissingCard key={`c-${card.egg}`} egg={card.egg} reduced={reduced} />}
        </AnimatePresence>
      </div>
      <Suspense fallback={null}><AnimatePresence>{isFilm(takeover) && <Film key={takeover} egg={takeover} reduced={reduced} lite={lite} onPlayPause={onPlayPause} />}</AnimatePresence></Suspense>
      <AnimatePresence>{badge && <Badge key={badge} id={badge} reduced={reduced} />}</AnimatePresence>
      {fx > 0 && !reduced && (
        <div className="egg-fx" aria-hidden="true">
          <Suspense fallback={null}>
            <Confetti fx="confetti" id={fx} variant={fx} reduced={reduced} album={[palette.vivid, palette.vivid2]} />
          </Suspense>
        </div>
      )}
    </>
  )
}

/**
 * A badge just won, shown big: it drops in on a spring, a light sweeps across its metal, the ping rings as
 * it lands, then it settles into a small line and steps away. A click or Escape sends it off at once.
 */
const BADGE_MS = 4600
function Badge({ id, reduced }: { id: AchievementId; reduced: boolean }) {
  const a = ACHIEVEMENTS.find((x) => x.id === id)
  const Icon = ACHIEVEMENT_ICONS[id]
  useEffect(() => {
    const ping = window.setTimeout(playPing, reduced ? 0 : 260)
    const away = window.setTimeout(dismissBadge, BADGE_MS)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && dismissBadge()
    window.addEventListener('keydown', key)
    return () => { clearTimeout(ping); clearTimeout(away); window.removeEventListener('keydown', key) }
  }, [reduced])
  if (!a) return null
  return (
    <motion.button
      type="button"
      className="ach-badge"
      role="status"
      aria-label={`Achievement unlocked: ${a.name}. ${a.blurb}`}
      onClick={dismissBadge}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -140, scale: 0.6, rotate: -8 }}
      animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 30, scale: 0.9, transition: { duration: 0.22 } }}
      transition={reduced ? { duration: 0.15 } : { type: 'spring', stiffness: 380, damping: 17, mass: 0.9 }}
    >
      <span className="ach-badge-medal" aria-hidden="true">
        {Icon && <Icon size={44} weight="fill" />}
        {!reduced && <span className="ach-badge-sweep" />}
        {!reduced && <span className="ach-badge-ring" />}
      </span>
      <span className="ach-badge-text">
        <span className="ach-badge-kicker">Achievement unlocked</span>
        <span className="ach-badge-name">{a.name}</span>
        <span className="ach-badge-blurb">{a.blurb}</span>
      </span>
    </motion.button>
  )
}
