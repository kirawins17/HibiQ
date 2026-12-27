import type { ComponentType } from 'react'
import { Bug, Car, FilmSlate, Hand, Lock, MoonStars, MusicNotes, PhoneCall, Repeat } from '@phosphor-icons/react'
import { ACHIEVEMENTS, useAchievements } from '@/core/achievements'
import './achievements.css'

type Icon = ComponentType<{ size?: number; weight?: 'regular' | 'bold' | 'fill' }>
const ICONS: Record<string, Icon> = {
  'pest-control': Bug, 'run-it-back': Repeat, 'ku-lo-sa': MusicNotes, 'still-dre': FilmSlate, 'beat-it': Hand, 'tokyo-drift': Car, 'do-i-wanna-know': PhoneCall, 'dooron-dooron': MoonStars,
}
/** what a locked one says: enough to nudge, never the secret itself */
export { ICONS as ACHIEVEMENT_ICONS }
const HINTS: Record<string, string> = {
  'pest-control': 'Report something that helps.',
  'run-it-back': 'Stay a while.',
  'ku-lo-sa': 'A song unlocks this.',
  'still-dre': 'A song unlocks this.',
  'beat-it': 'A song unlocks this.',
  'tokyo-drift': 'A song unlocks this.',
  'do-i-wanna-know': 'A song unlocks this.',
  'dooron-dooron': 'A song unlocks this.',
}
const when = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** every achievement: earned ones lit with their date, locked ones dimmed with a hint */
export default function Achievements() {
  const unlocked = useAchievements((s) => s.unlocked)
  const have = ACHIEVEMENTS.filter((a) => unlocked[a.id]).length
  return (
    <section className="ach">
      <p className="panel-note">{have} of {ACHIEVEMENTS.length} earned. Some find you while you listen.</p>
      <ul className="ach-list">
        {ACHIEVEMENTS.map((a) => {
          const at = unlocked[a.id]
          const Ic = at ? (ICONS[a.id] ?? MusicNotes) : Lock
          return (
            <li key={a.id} className={`ach-item ${at ? 'on' : 'off'}`}>
              <span className="ach-ic" aria-hidden="true"><Ic size={20} weight={at ? 'fill' : 'bold'} /></span>
              <span className="ach-tx">
                <b>{at ? a.name : 'Locked'}</b>
                <i>{at ? (a.blurb || 'Earned.') : (HINTS[a.id] ?? 'Keep listening.')}</i>
              </span>
              <span className="ach-when">{at ? `Earned ${when(at)}` : ''}</span>
              <span className="ach-sr">{at ? '' : 'Not earned yet'}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
