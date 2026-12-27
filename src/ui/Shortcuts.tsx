import { keys } from '@/core/platform'
import { useFocusBack } from './focusBack'
import { memo } from 'react'
import { Dialog } from 'radix-ui'
import { inShell } from '@/core/bridge'

/** Key labels the command palette shows beside its actions (same keys as the list below). */
export const KEYS = {
  playPause: 'Space',
  next: 'Shift →',
  prev: 'Shift ←',
  album: 'V',
  recheck: 'L',
  fullscreen: 'F',
  menu: 'P',
  queue: 'Q',
  search: '/',
  help: '?',
  hide: 'H',
  later: ']',
  earlier: '[',
  palette: keys('Ctrl K'),
} as const

/** The keys, grouped by what they are for. The last group only exists in the desktop app. */
const SHORTCUT_GROUPS: { title: string; desktop?: boolean; keys: [string, string][] }[] = [
  { title: 'Playback', keys: [
    ['Space', 'Play or pause'],
    ['Shift ← →', 'Previous or next song (10 s back or ahead when HibiQ cannot skip songs)'],
    ['↑ ↓', 'Volume'],
    ['M', 'Mute'],
  ] },
  { title: 'Find and open', keys: [
    ['Esc', 'Open or close the menu (in a dialog, search or the game it closes just that)'],
    [keys('Ctrl K'), 'Command palette: styles, settings, actions, recent songs'],
    ['/', 'Search songs (in the menu: search styles)'],
    ['Q', 'Up next: the queue'],
    ['G', 'F-67 Sim, the fighter jet game'],
    ['?', 'This list'],
  ] },
  { title: 'Look', keys: [
    ['1 to 9', 'Pick one of the first nine styles'],
    ['← →', 'Previous or next style'],
    ['V', 'Album view'],
    ['F', 'Fullscreen'],
    ['H', 'Hide everything but the song. H, Esc or a double click brings it back'],
    ['B', 'Edge light on or off'],
    ['R', 'Reduced motion on or off'],
    ['A', 'Lights react to: off, tab audio, microphone'],
  ] },
  { title: 'Lyrics', keys: [
    ['[  ]', '50 ms earlier or later'],
    ['L', 'Re-check cover and lyrics'],
  ] },
  { title: 'From any app', desktop: true, keys: [
    [keys('Ctrl Alt G'), 'Show or hide HibiQ'],
    [keys('Ctrl Alt M'), 'Mini player'],
    [keys('Ctrl Alt [  ]'), 'Lyrics earlier or later'],
    [keys('Ctrl Alt L'), 'Re-check cover and lyrics'],
  ] },
]
export const SHORTCUTS: [string, string][] = SHORTCUT_GROUPS.flatMap((g) => g.keys)

const FocusBack = () => (useFocusBack(), null)

function Shortcuts({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const groups = SHORTCUT_GROUPS.filter((g) => !g.desktop || inShell())
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dlg-overlay" />
        <Dialog.Content className="dlg dlg-keys">
          <FocusBack />
          <Dialog.Title className="dlg-title">Keyboard</Dialog.Title>
          <Dialog.Description className="dlg-desc">Everything works without a mouse. Tab moves through the controls. P also opens the menu.</Dialog.Description>
          <div className="keys-groups">
            {groups.map((g) => (
              <section key={g.title} className="keys-group" aria-label={g.title}>
                <h3>{g.title}</h3>
                <dl className="keys">
                  {g.keys.map(([k, v]) => (
                    <div key={k}>
                      <dt><kbd>{k}</kbd></dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
          <Dialog.Close className="gl-btn gl-btn-solid dlg-close">Done</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export default memo(Shortcuts)
