/*
 * Command palette. Built on cmdk (MIT, Paco Coursey) with the shadcn/ui Command structure
 * (MIT, shadcn) as the pattern: dialog, input, grouped list, shortcut hints.
 */
import { calm, useCalm } from '@/core/calm'
import { mark } from '@/state/actionFx'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Command } from 'cmdk'
import { Dialog } from 'radix-ui'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowsOut, Check, DownloadSimple, FileArrowDown, UploadSimple, ClockCounterClockwise, FrameCorners, Keyboard, MagnifyingGlass, Minus, PictureInPicture, Play,
  Plus, MusicNotes, SkipBack, SkipForward, Palette as PaletteIcon, GearSix, ArrowCounterClockwise, BatteryLow, Disc,
  EyeSlash, ListBullets, Screencast } from '@phosphor-icons/react'
import { inShell } from '@/core/bridge'
import { STYLES } from '@/styles'
import { STYLE_IDS, useSettings } from '@/state/settings'
import { usePlayback } from '@/state/playback'
import { useHistory } from '@/state/history'
import { requestMenuSection, setCastOpen, setQueueOpen, setWheelOpen, useIntents } from '@/state/intents'
import { canSaveLrc, exportSettings, importSettings, saveCurrentLrc } from '@/core/fileActions'
import { nudgeOffset, openSongSearch, playPause, recheck, skip, toggleFullscreen } from '@/ui/commands'
import { KEYS } from '@/ui/Shortcuts'
import { MENU_SECTIONS, rankAll, songEntries, styleEntries } from './paletteItems'
import './command-palette.css'

interface Props {
  open: boolean
  onOpenChange: (o: boolean) => void
  reduced: boolean
  audioEl: HTMLAudioElement | null
  notify: (m: string) => void
  openMenu: () => void
  toggleAlbum: () => void
  showHelp: () => void
  hideControls: () => void
}

type Icon = React.ComponentType<{ size?: number; weight?: 'regular' | 'bold' | 'fill'; 'aria-hidden'?: boolean }>
interface Action { id: string; label: string; icon: Icon; keys?: string; words?: string; run: () => void; later?: boolean; show?: boolean }

const thumb = (id: string) => `/thumbs/${id}.webp`

/** Put the menu on a section: open it and ask it for the section (src/state/intents.ts). */
function openSection(openMenu: () => void, id: string) {
  openMenu()
  requestMenuSection(id)
}

export default function CommandPalette({ open, onOpenChange, reduced, audioEl, notify, openMenu, toggleAlbum, showHelp, hideControls }: Props) {
  const style = useSettings((s) => s.style)
  const setStyle = useSettings((s) => s.setStyle)
  const track = usePlayback((s) => s.track)
  // only the desktop player skips songs; everywhere else the same keys jump 10 seconds (commands.skip)
  const songs$ = usePlayback((s) => s.mode === 'desktop' || (s.mode === 'mix' && s.track?.id.startsWith('yt:') === true))
  const history = useHistory((h) => h.list)
  const styles = useMemo(() => styleEntries(STYLES, STYLE_IDS), [])
  const songs = useMemo(() => songEntries(history, track?.id), [history, track?.id])

  const [q, setQ] = useState('')
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => { if (!open) setQ('') }, [open])
  // remember who had focus before the palette took it (runs before the input mounts and grabs it)
  useLayoutEffect(() => { if (open) opener.current = document.activeElement as HTMLElement | null }, [open])
  const allActions: Action[] = [
    { id: 'play', label: 'Play / pause', icon: Play, keys: KEYS.playPause, words: 'toggle resume stop', run: () => playPause(audioEl, notify) },
    { id: 'next', label: songs$ ? 'Next track' : 'Ahead 10 seconds', icon: SkipForward, keys: KEYS.next, words: 'skip forward', run: () => skip(1, audioEl, notify) },
    { id: 'prev', label: songs$ ? 'Previous track' : 'Back 10 seconds', icon: SkipBack, keys: KEYS.prev, words: 'back rewind', run: () => skip(-1, audioEl, notify) },
    { id: 'recheck', label: 'Re-check cover and lyrics', icon: ClockCounterClockwise, keys: KEYS.recheck, words: 'refresh reload fix wrong lyrics art', run: () => recheck(notify) },
    { id: 'album', label: 'Album view', icon: Disc, keys: KEYS.album, words: 'cover art weather', run: toggleAlbum },
    { id: 'full', label: 'Fullscreen', icon: ArrowsOut, keys: KEYS.fullscreen, words: 'tv mode', run: () => toggleFullscreen(notify) },
    { id: 'cast', label: 'Cast to a speaker', icon: Screencast, words: 'google home chromecast airplay bluetooth wireless', later: true, run: () => setCastOpen(true) },
    { id: 'queue', label: 'Up next', icon: ListBullets, keys: KEYS.queue, words: 'queue next songs list order', later: true, run: () => setQueueOpen(!useIntents.getState().queueOpen) },
    { id: 'wheel', label: 'Change style', icon: PaletteIcon, words: 'look theme wheel try browse', later: true, run: () => setWheelOpen(true) },
    { id: 'hide', label: 'Hide everything', icon: EyeSlash, keys: KEYS.hide, words: 'clean zen focus controls bar', later: true, run: hideControls },
    { id: 'lite', label: calm() ? 'Turn low power mode off' : 'Turn low power mode on', icon: BatteryLow, words: 'battery saver performance slow lag laptop light glass effects off', run: () => { const on = !calm(); useSettings.getState().setGlobal({ lowPower: on ? 'on' : useCalm.getState().why === 'set' ? 'auto' : 'off' }); mark(on ? 'Low power on' : 'Low power off') } },
    { id: 'export', label: 'Export settings to a file', icon: UploadSimple, words: 'backup save presets json', show: inShell(), run: () => void exportSettings().then((m) => m && notify(m)) },
    { id: 'import', label: 'Import settings from a file', icon: DownloadSimple, words: 'restore load presets json', show: inShell(), run: () => void importSettings().then((m) => m && notify(m)) },
    { id: 'lrc', label: 'Save lyrics as .lrc', icon: FileArrowDown, words: 'export download lyrics file', show: inShell() && canSaveLrc(), run: () => void saveCurrentLrc().then((m) => m && notify(m)) },
    { id: 'mini', label: 'Mini window', icon: PictureInPicture, words: 'capsule small floating', show: inShell(), run: () => window.hibiq?.toggleMini() },
    { id: 'search', label: 'Search songs', icon: MagnifyingGlass, keys: KEYS.search, words: 'find play lookup', later: true, run: () => openSongSearch() },
    { id: 'keys', label: 'Keyboard shortcuts', icon: Keyboard, keys: KEYS.help, words: 'help keys list', later: true, run: showHelp },
    { id: 'later', label: 'Lyrics later (+50 ms)', icon: Plus, keys: KEYS.later, words: 'offset sync delay', run: () => nudgeOffset(50) },
    { id: 'early', label: 'Lyrics earlier (-50 ms)', icon: Minus, keys: KEYS.earlier, words: 'offset sync advance', run: () => nudgeOffset(-50) },
    { id: 'reset', label: 'Reset lyric offset', icon: ArrowCounterClockwise, words: 'offset sync zero', run: () => nudgeOffset(null) },
  ].filter((a) => a.show !== false)
  const actions = rankAll(q, allActions, (a) => ({ name: a.label, words: a.words?.split(' ') }))
  const shownStyles = rankAll(q, styles, (x) => ({ name: x.name, words: x.keywords }))
  const sections = rankAll(q, MENU_SECTIONS, (m) => ({ name: m.label, words: [m.note, 'settings menu open options'] }))
  const shownSongs = rankAll(q, songs, (x) => ({ name: x.title, words: [x.artist] }))
  const none = !actions.length && !shownStyles.length && !sections.length && !shownSongs.length

  // the menu and dialogs take focus, so those actions wait for the palette to finish closing
  const pick = (run: () => void, later = false) => () => {
    onOpenChange(false)
    if (later) window.setTimeout(run, 190)
    else run()
  }

  const fade = reduced ? { duration: 0.1 } : { duration: 0.14, ease: [0.22, 1, 0.36, 1] as const }
  const sectionIcon: Record<string, Icon> = { style: PaletteIcon, edge: FrameCorners, app: GearSix }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div className="cp-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} />
            </Dialog.Overlay>
            <Dialog.Content
              asChild
              forceMount
              aria-describedby={undefined}
              onCloseAutoFocus={(e) => {
                // hand focus back to whatever had it, unless an action already moved it (the menu, a dialog)
                e.preventDefault()
                const el = opener.current
                if (el && el.isConnected && (!document.activeElement || document.activeElement === document.body)) el.focus({ preventScroll: true })
              }}
            >
              <motion.div
                className="cp"
                initial={{ opacity: 0, scale: reduced ? 1 : 0.97, y: reduced ? 0 : -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: reduced ? 1 : 0.985, y: 0 }}
                transition={fade}
              >
                <Dialog.Title className="sr-only">Command palette</Dialog.Title>
                <Command label="Command palette" loop shouldFilter={false}>
                  <div className="cp-field">
                    <MagnifyingGlass size={18} weight="bold" aria-hidden />
                    <Command.Input value={q} onValueChange={setQ} placeholder="Search styles, settings and actions" spellCheck={false} />
                    <kbd aria-hidden="true">Esc</kbd>
                  </div>
                  <Command.List>
                    {none && <Command.Empty>Nothing matches. Try a style name, a setting or an action.</Command.Empty>}
                    {actions.length > 0 && <Command.Group heading="Actions">
                      {actions.map((a) => (
                        <Command.Item key={a.id} value={a.label} onSelect={pick(a.run, a.later)}>
                          <span className="cp-ic"><a.icon size={16} weight="bold" aria-hidden /></span>
                          <span className="cp-name">{a.label}</span>
                          {a.keys && <kbd>{a.keys}</kbd>}
                        </Command.Item>
                      ))}
                    </Command.Group>}
                    {shownStyles.length > 0 && <Command.Group heading="Styles">
                      {shownStyles.map((s) => (
                        <Command.Item key={s.id} value={s.name} onSelect={pick(() => setStyle(s.id))}>
                          <span className="cp-thumb"><img src={thumb(s.id)} alt="" width={48} height={27} loading="lazy" decoding="async" draggable={false} onError={(e) => (e.currentTarget.hidden = true)} /></span>
                          <span className="cp-name">{s.name}</span>
                          <span className="cp-fam">{s.family}</span>
                          {s.id === style ? <Check size={14} weight="bold" className="cp-on" aria-label="Current style" /> : s.key ? <kbd>{s.key}</kbd> : null}
                        </Command.Item>
                      ))}
                    </Command.Group>}
                    {sections.length > 0 && <Command.Group heading="Settings">
                      {sections.map((m) => {
                        const Ic = sectionIcon[m.id] ?? GearSix
                        return (
                          <Command.Item key={m.id} value={`${m.label} settings`} onSelect={pick(() => openSection(openMenu, m.id), true)}>
                            <span className="cp-ic"><Ic size={16} weight="bold" aria-hidden /></span>
                            <span className="cp-name">{m.label}</span>
                            <span className="cp-fam">{m.note}</span>
                            <kbd>{KEYS.menu}</kbd>
                          </Command.Item>
                        )
                      })}
                    </Command.Group>}
                    {shownSongs.length > 0 && (
                      <Command.Group heading="Recent songs">
                        {shownSongs.map((s) => (
                          <Command.Item key={s.id} value={s.value} onSelect={pick(() => openSongSearch(s.query), true)}>
                            <span className="cp-ic"><MusicNotes size={16} weight="bold" aria-hidden /></span>
                            <span className="cp-name">{s.title}</span>
                            <span className="cp-fam">{s.artist}</span>
                          </Command.Item>
                        ))}
                      </Command.Group>
                    )}
                  </Command.List>
                  <div className="cp-foot" aria-hidden="true">
                    <span><kbd>↑</kbd><kbd>↓</kbd> move</span>
                    <span><kbd>Enter</kbd> run</span>
                    <span><kbd>Esc</kbd> close</span>
                  </div>
                </Command>
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  )
}
