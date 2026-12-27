import { RestCover } from '@/ui/RestCover'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Ambient from '@/ui/Ambient'
import EdgeLight from '@/ui/EdgeLight'
import ActionFx from '@/ui/ActionFx'
import Menu from '@/ui/Menu'
import MenuDial from '@/ui/MenuDial'
import Connect from '@/ui/Connect'
import StartupIntro from '@/ui/StartupIntro'
import Welcome from '@/ui/Welcome'
import { watchRecords } from '@/state/records'
import Status from '@/ui/Status'
import Shortcuts from '@/ui/Shortcuts'
import Transport from '@/ui/Transport'
import { DockNav, usePressRipple, type DockProps } from '@/ui/Dock'
import Reactions from '@/ui/Reactions'
import Mini from '@/ui/Mini'
import Lens from '@/ui/Lens'
import RainGlass from '@/ui/RainGlass'
import Romanised, { OWN_ENGLISH } from '@/ui/Romanised'
import { useShownLyrics } from '@/state/english'
import GameWindow from '@/game/GameWindow'
import ArtBackdrop from '@/ui/ArtBackdrop'
import StyleLoader, { LOADER_IN } from '@/ui/StyleLoader'
import World from '@/ui/World'
import Circle from '@/ui/Circle'
import RetroDeck from '@/ui/RetroDeck'
import '@/state/history'
import '@/state/switch'
import '@/core/desktopMix'
import RadioIsland from '@/ui/RadioIsland'
import LyricsPill from '@/ui/LyricsPill'
import SnowFront from '@/ui/SnowFront'
import SourceNote from '@/ui/SourceNote'
import RoomBanner from '@/ui/RoomBanner'
import GroupIcon from '@/ui/GroupIcon'
import MixDeck from '@/ui/MixDeck'
import SearchApp from '@/ui/search/SearchApp'
import { attachAudio } from '@/core/room'
import Topo from '@/ui/Topo'
import AlbumView from '@/ui/AlbumView'
import GlassSwap from '@/ui/GlassSwap'
import Toast from '@/ui/Toast'
import EggStage from '@/ui/EggStage'
import { isFilm, matchEgg, useEggStage } from '@/core/eggs'
const Kulosa = lazy(() => import('@/ui/egg/Kulosa'))
import MashupAsk from '@/ui/MashupAsk'
import CastPanel from '@/ui/CastPanel'
import StyleWheel from '@/ui/StyleWheel'
import Notices from '@/ui/Notices'
import { hideAll, useBare } from '@/state/bare'
import MixPill from '@/ui/MixPill'
import { showToast } from '@/state/toast'
import { useGame } from '@/game/GameWindow'
import { requestMenuSection, setQueueOpen, useIntents } from '@/state/intents'
import { startLoyal } from '@/core/loyal'
import Weather from '@/ui/Weather'
import { AnimatePresence, motion } from 'motion/react'
import { inShell } from '@/core/bridge'
import { STYLES, styleById } from '@/styles'
import { getPack, havePack, refreshPacks, usePacks } from '@/state/packs'
import { checkGranted } from '@/core/pest'
import { useActiveIndex } from '@/styles/shared'
import { HOME_BORDER, STYLE_IDS, consumeUrlPreset, effective, useSettings, useStyleSettings, type StyleId } from '@/state/settings'
import { forceTier, setActiveStyle, sweepGpu } from '@/core/gpu'
import { limitFrames } from '@/core/frames'
import { useFocused } from '@/core/visible'
import { useBattery } from '@/core/power'
import { calm, calmFor, useCalm } from '@/core/calm'
import '@/ui/low-power.css'
import '@/ui/glass.css'
import { followLight } from '@/ui/glass'
import ErrorBoundary from '@/ui/ErrorBoundary'
import { nudgeOffset, playPause, recheck, skip, toggleFullscreen } from '@/ui/commands'
import CommandPalette from '@/ui/CommandPalette'
import { usePlayback } from '@/state/playback'
import { recheckSong, startDesktop, startLocal, togglePause } from '@/core/session'
import { playerVolume } from '@/ui/playerShared'
import { shareWithMini } from '@/core/miniLink'
import { audioKind, levels, startAudio, stopAudio } from '@/core/audio'
import { useBassSpaceEngine } from '@/state/bassSpace'
import { useReducedMotion } from '@/state/reducedMotion'
import { createFeed, feedWanted } from '@/core/loops'
import { analyze } from '@/core/lyrics/analysis'
import { detectLowPower } from '@/core/screen'
import type { Lyrics } from '@/core/lyrics/types'
import { stylize } from '@/core/palette'
import { setAmbience } from '@/core/ambience'
import { watchTaste } from '@/core/taste'
import { syncLikes } from '@/core/ytAccount'
import { fullScript, tallScript } from '@/styles/textWidth'
import { clock } from '@/core/clock'
import { trackCredits } from '@/core/meta'

const IDLE_MS = 3000
/** a dialog that is really open: not the menu, and not a closed one that waits in the page (F-67 Sim's window) */
const DIALOG = ':is([role="dialog"], [role="alertdialog"]):not(#hibiq-menu, [inert])'
/** how long the old style takes to ease out (the style-wrap exit transition below) */
const STYLE_EXIT_MS = 420
/** how long a new style stands behind the loader before it is shown */
const LOADER_HOLD = 420
/** every loading screen stays this long at least, so they all feel the same (also in Drive, Vespera and F-67 Sim) */
const LOADER_MIN = 2500
/** control surfaces that stay awake while the pointer rests on them */
const AWAKE_HOVER = '.transport:hover, .dock-nav:hover, .retro-deck:hover, .circle-player:hover, #menu-btn:hover, .qdial:hover, .qdial[data-open], .sp-queue:hover, .yt-win:hover, .room-chip:hover, .drive-chip:hover, .lq:hover, .lm:hover, .fan[data-state="open"]'


/** Screen-reader mirror of the sung line (the visual styles are decorative/animated). */
function LiveLine({ lyrics }: { lyrics: Lyrics }) {
  const i = useActiveIndex(lyrics.lines)
  return <p className="sr-only" aria-live="polite">{lyrics.lines[i]?.text ?? ''}</p>
}

/** the next style along that is on this PC: the arrow keys never start a download */
const besideStyle = (from: number, by: 1 | -1): StyleId => {
  const n = STYLE_IDS.length
  for (let i = 1; i <= n; i++) {
    const id = STYLE_IDS[(((from + by * i) % n) + n) % n]
    if (havePack(id)) return id
  }
  return STYLE_IDS[from]
}

export default function App() {
  const style = useSettings((s) => s.style)
  const autoHide = useSettings((s) => s.autoHide)
  const lyricLang = useSettings((s) => s.lyricLang)
  const player = useSettings((s) => s.player)
  useEffect(followLight, [])
  useEffect(() => startLoyal(), [])
  // the start leaves a lot behind that is never used again
  useEffect(() => {
    const t = window.setTimeout(() => location.hash !== '#mini' && window.hibiq?.tidy?.(), 9000)
    return () => clearTimeout(t)
  }, [])
  // is a report of this listener fixed? Then the Pest control badge comes up
  useEffect(() => void (location.hash !== '#mini' && checkGranted()), [])
  useEffect(() => {
    const t = window.setTimeout(() => void refreshPacks(), 8000)
    return () => clearTimeout(t)
  }, [])
  const realSettings = useStyleSettings()
  const overrides = useSettings((x) => x.overrides)
  // One style at a time. On a switch the loader comes up (the Q in the middle), the new style's code comes in, the old
  // style goes with everything it held on the graphics card, and only then the new one is built. Picked quickly one
  // after the other, only the last is. A style whose package is not on this PC is downloaded first.
  const [view, setView] = useState<StyleId>(() => (havePack(style) ? style : 'karaoke'))
  const viewRef = useRef(view)
  viewRef.current = view
  const [pending, setPending] = useState<StyleId | null>(null)
  /** no style stands: the old one is gone, the new one not there yet */
  const [empty, setEmpty] = useState(false)
  /** when the loader came up; picking again while it is up does not start its time over */
  const loaderAt = useRef(0)
  const got = usePacks((s) => (pending ? s.busy[pending] : undefined))
  useEffect(() => {
    if (style === viewRef.current) {
      loaderAt.current = 0
      return void (setPending(null), setEmpty(false))
    }
    loaderAt.current ||= performance.now()
    const d = styleById(style)
    let live = true
    const nap = (ms: number) => new Promise((r) => setTimeout(r, ms))
    setPending(style)
    void (async () => {
      try {
        await Promise.all([getPack(style).then(() => d.preload?.()), nap(LOADER_IN)])
        if (!live) return
        setEmpty(true)
        await nap(60)
        sweepGpu()
        window.hibiq?.tidy?.() // behind the loader nobody sees it work
        // the new style is built last: some play an opening, which must not run behind the loader
        await nap(LOADER_MIN - LOADER_HOLD - (performance.now() - loaderAt.current))
        if (!live) return
        setView(style)
        setEmpty(false)
        await nap(LOADER_HOLD) // it builds its first picture behind the loader
        if (!live) return
        loaderAt.current = 0
        setPending(null)
        await nap(5000)
        if (live) window.hibiq?.tidy?.() // it stands: what building it left behind can go
      } catch (e) {
        if (!live) return
        loaderAt.current = 0
        setPending(null)
        setEmpty(false)
        showToast(`${d.name} could not start: ${(e as Error)?.message ?? 'unknown'}.`)
        useSettings.getState().setStyle(viewRef.current)
      }
    })()
    return () => { live = false }
  }, [style])
  // the style on screen was removed from this PC
  const gone = usePacks((s) => s.all[view]?.have === false)
  useEffect(() => { if (gone && useSettings.getState().style === view) useSettings.getState().setStyle('karaoke') }, [gone, view])
  const s = useMemo(() => (view !== style ? effective(view, overrides) : realSettings), [view, style, overrides, realSettings])
  const pb = usePlayback()
  const reduced = useReducedMotion()
  const audioRef = useRef<HTMLAudioElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  // the control menu grows out of the point that opened it as a red circle, and shrinks back there
  const [menuClosing, setMenuClosing] = useState(false)
  const openMenuAt = useCallback((e?: { clientX: number; clientY: number }) => {
    const w = panelRef.current
    if (w) {
      const t = document.getElementById('menu-btn')?.getBoundingClientRect()
      const x = e && (e.clientX || e.clientY) ? e.clientX : t ? t.left + t.width / 2 : 40
      const y = e && (e.clientX || e.clientY) ? e.clientY : t ? t.top + t.height / 2 : innerHeight - 40
      w.style.setProperty('--mx', `${x}px`)
      w.style.setProperty('--my', `${y}px`)
      // the disc's radius reaches the farthest corner
      w.style.setProperty('--r', `${Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)))}px`)
    }
    setPanelOpen(true)
  }, [])
  // the mini window shows what plays here, and asks us to play or pause
  useEffect(() => {
    if (location.hash === '#mini') return
    return shareWithMini(() => togglePause(audioRef.current ?? undefined))
  }, [])
  // the listener's own records (songs heard, with their covers), kept by the main window only
  useEffect(() => (location.hash === '#mini' ? undefined : watchRecords()), [])
  // the owner's taste (plays, skips) is logged by the main window only
  useEffect(() => {
    if (location.hash === '#mini') return
    void syncLikes().catch(() => 0) // once a day, only when the owner linked YouTube
    return watchTaste(
      (cb) => usePlayback.subscribe((st, prev) => { if (st.track?.id !== prev.track?.id) cb(st.track ? { id: st.track.id, title: st.track.title, artist: trackCredits(st.track), durationMs: st.track.durationMs } : null, st.mode) }),
      () => clock.position(),
    )
  }, [])
  const closeMenu = useCallback(() => setPanelOpen(false), [])
  // G opens the game from anywhere, and the menu would lie on top of it
  useEffect(() => useGame.subscribe((g) => g.open && setPanelOpen(false)), [])
  const panelOpenRef = useRef(false)
  panelOpenRef.current = panelOpen
  const wasOpen = useRef(false)
  // what opened the menu gets the focus back: More, or the tab on the edge
  const opener = useRef('menu-btn')
  const openFromDial = useCallback((id: string, at: { clientX: number; clientY: number }) => {
    opener.current = 'qtab'
    setQueueOpen(false)
    requestMenuSection(id)
    openMenuAt(at)
  }, [openMenuAt])
  useEffect(() => {
    if (panelOpen) {
      wasOpen.current = true
      setMenuClosing(false)
      // focus the section names' strip, unless something inside the menu (the style search) already has it
      const t = window.setTimeout(() => {
        if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.querySelector<HTMLElement>('.ks-strip')?.focus({ preventScroll: true })
      }, 300)
      return () => clearTimeout(t)
    }
    if (!wasOpen.current) return
    setMenuClosing(true)
    const f = window.setTimeout(() => {
      document.getElementById(opener.current)?.focus({ preventScroll: true })
      opener.current = 'menu-btn'
    }, 30)
    const t = window.setTimeout(() => setMenuClosing(false), 800)
    return () => { clearTimeout(t); clearTimeout(f) }
  }, [panelOpen])
  const [albumOpen, setAlbumOpen] = useState(false)
  const bare = useBare()
  const albumOpenRef = useRef(false)
  albumOpenRef.current = albumOpen
  usePressRipple()
  const closeAlbum = useCallback(() => setAlbumOpen(false), [])
  const toggleAlbum = useCallback(() => setAlbumOpen((o) => !o), [])
  // stable while the menu opens, so the dock re-renders after the menu's first frame, not with it
  const nav: DockProps = useMemo(() => ({ albumOpen, openMenu: openMenuAt, closeMenu, closeAlbum }), [albumOpen, openMenuAt, closeMenu, closeAlbum])
  useEffect(() => {
    attachAudio(audioRef.current)
  }, [])
  const [idle, setIdle] = useState(false)
  const [help, setHelp] = useState(false)
  const [palette, setPalette] = useState(false)
  const [dragging, setDragging] = useState(false)

  const notify = useCallback((m: string) => showToast(m), [])

  // boot: shared preset in URL, and following this PC again when that was the choice
  useEffect(() => {
    if (consumeUrlPreset()) notify('Shared look applied')
    // the mini has nothing to choose a source with: it always follows, and the main window's own song still comes first
    if (location.hash === '#mini' || localStorage.getItem('hibiq.lastSource') === 'desktop') startDesktop()
  }, [notify])

  // idle: after 3 s without input the cursor hides, and (with "Hide controls when idle" on) so do the
  // controls and the menu. A pointer resting on the controls, or holding a slider, keeps them awake.
  useEffect(() => {
    let t = 0
    let lastKeyboard = false
    let held = false
    const wake = (e?: Event) => {
      if (e) lastKeyboard = e.type === 'keydown'
      if (e?.type === 'pointerdown') held = true
      // dragging the window by its top strip never gives the button's release back to the page
      else if (e?.type === 'pointermove' && !(e as PointerEvent).buttons) held = false
      setIdle(false)
      clearTimeout(t)
      t = window.setTimeout(() => {
        // a keyboard user working inside the panel keeps it; a mouse user who wandered off does not
        const focusInPanel = lastKeyboard && panelRef.current?.contains(document.activeElement)
        const hovering = panelRef.current?.matches(':hover') || !!document.querySelector(AWAKE_HOVER)
        if (held || focusInPanel || hovering || document.querySelector(`[data-radix-popper-content-wrapper], ${DIALOG}`)) return wake()
        if (panelRef.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
        setIdle(true)
        if (useSettings.getState().autoHide) setPanelOpen(false)
      }, IDLE_MS)
    }
    const release = () => void (held = false)
    wake()
    const evs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    evs.forEach((e) => window.addEventListener(e, wake, { passive: true }))
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      clearTimeout(t)
      evs.forEach((e) => window.removeEventListener(e, wake))
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [autoHide])

  const openFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files)
      const audio = list.find((f) => f.type.startsWith('audio/') || /\.(mp3|m4a|aac|flac|wav|ogg|opus)$/i.test(f.name))
      const lrc = list.find((f) => /\.(lrc|txt)$/i.test(f.name))
      const art = list.find((f) => f.type.startsWith('image/'))
      if (!audio && !lrc) return notify('Drop an audio file, an .lrc file, or both')
      await startLocal({ audio, lrc, art }, audioRef.current!)
    },
    [notify],
  )

  useBassSpaceEngine(() => audioRef.current)

  // desktop shell: tray style list and commands, system audio for the beat
  useEffect(() => {
    if (!window.hibiq) return
    const shell = window.hibiq
    // Electron captures in-process, so it starts at once. Tauri pushes every chunk over IPC (about 25 a
    // second), so there the shell's call only marks the feed as available: the effect below starts it
    // while something plays, and stops it when nothing does (src/core/loops.ts).
    const tauri = '__TAURI__' in window
    const begin = () => startAudio('tab').catch((e) => window.hibiq?.log?.(`audio capture: ${(e as Error)?.message ?? e}`))
    const feed = createFeed({ kind: audioKind, start: begin, stop: stopAudio })
    let ready = !tauri
    const decide = () => {
      if (!tauri) return
      const p = usePlayback.getState()
      feed.set(ready && feedWanted({ mode: p.mode, playing: p.playing, hidden: document.hidden }))
    }
    ;(window as unknown as { __hibiqStartSystemAudio: () => void }).__hibiqStartSystemAudio = () => {
      if (!tauri) return void begin()
      ready = true
      decide()
    }
    const unsubPlay = usePlayback.subscribe((st, prev) => (st.playing !== prev.playing || st.mode !== prev.mode) && decide())
    document.addEventListener('visibilitychange', decide)
    const release = () => feed.dispose() // a reload must not leave the shell's capture running
    window.addEventListener('pagehide', release)
    const publish = () => shell.publishStyles(STYLES.map((x) => ({ id: x.id, name: x.name })), useSettings.getState().style)
    publish()
    const unsubStyle = useSettings.subscribe((st, prev) => st.style !== prev.style && publish())
    const off = shell.onShell((m) => {
      const st = useSettings.getState()
      if (m.type === 'style' && m.id && (STYLE_IDS as readonly string[]).includes(m.id)) st.setStyle(m.id as (typeof STYLE_IDS)[number])
      if (m.type === 'offset') {
        const id = usePlayback.getState().track?.id
        if (id) st.setOffset(id, m.delta ? (st.offsets[id] ?? 0) + m.delta : 0)
      }
      if (m.type === 'open') void (m.what === 'keys' ? setHelp(true) : openMenuAt()) // from a Mac's app menu
      if (m.type === 'recheck') recheck(notify) // Ctrl Alt L, from anywhere
    })
    return () => {
      off()
      unsubStyle()
      unsubPlay()
      document.removeEventListener('visibilitychange', decide)
      window.removeEventListener('pagehide', release)
      feed.dispose()
    }
  },[notify])

  // style picking per song: shuffle among favourites, or auto by mood
  const trackId = pb.track?.id
  // a new song leaves the last one's sound and pictures behind: they go once it is under way
  useEffect(() => {
    if (!trackId) return
    const tidy = () => window.hibiq?.tidy?.()
    const t = window.setTimeout(tidy, 12000)
    // what a style or a video used once piles up while it plays, whichever way the song comes in
    const again = window.setInterval(tidy, 45000)
    return () => { clearTimeout(t); clearInterval(again) }
  }, [trackId])
  useEffect(() => {
    const st = useSettings.getState()
    if (!trackId || st.picker === 'manual' || location.hash === '#mini') return // the mini shows no style, and its copy of the settings may be old
    const low = calm()
    let pool = STYLES.filter((d) => havePack(d.id) && !(low && d.tier === 'heavy'))
    if (st.picker === 'shuffle') {
      if (st.favourites.length) pool = pool.filter((d) => st.favourites.includes(d.id))
      const pick = pool.filter((d) => d.id !== st.style)
      if (pick.length) st.setStyle(pick[Math.floor(Math.random() * pick.length)].id)
      return
    }
    // auto: wait for lyrics, then match the song's energy (lyric density + live beat) and cover warmth
    const t = window.setTimeout(() => {
      const p = usePlayback.getState()
      const cues = p.lyrics.status === 'ready' ? analyze(p.lyrics.lyrics) : []
      const lyricEnergy = cues.length ? cues.reduce((a, c) => a + c.energy, 0) / cues.length : 0.4
      const mood = Math.min(1, lyricEnergy * 0.7 + levels.energy * 0.6)
      const ranked = [...pool].sort((a, b) => Math.abs(a.energy - mood) - Math.abs(b.energy - mood)).slice(0, 4)
      const pick = ranked.filter((d) => d.id !== useSettings.getState().style)
      if (pick.length) useSettings.getState().setStyle(pick[Math.floor(Math.random() * pick.length)].id)
    }, 2500)
    return () => clearTimeout(t)
  }, [trackId])


  // low power mode (core/calm.ts): set by hand, or by itself on a low battery or a weak computer. It pins the lowest quality
  // tier; "off" pins full; in between the frame-rate governor decides per style
  const lowPref = useSettings((x) => x.lowPower)
  const { onBattery, level } = useBattery()
  const lite = useCalm((c) => c.on)
  useLayoutEffect(() => {
    const was = useCalm.getState().why
    const why = calmFor({ pref: lowPref, weak: lowPref === 'auto' && detectLowPower(), onBattery, level, was })
    if (why !== was) useCalm.setState({ on: !!why, why })
    document.documentElement.toggleAttribute('data-lite', !!why)
    if (why === 'battery' && was !== 'battery') showToast('Battery is low, so HibiQ turned its effects down. Change it in Menu, App')
  }, [lowPref, onBattery, level])
  useEffect(() => forceTier(lite ? 2 : lowPref === 'off' ? 0 : null), [lite, lowPref])

  // 60 fps is plenty for lyrics, so a 120 or 144 Hz screen doesn't cost double; 30 on battery, when
  // the user picks low power, or while they work in another window; 'off' runs at whatever the screen does
  const focused = useFocused()
  useEffect(() => limitFrames(lowPref === 'off' ? 0 : lite || (lowPref === 'auto' && onBattery) || !focused ? 30 : 60), [lowPref, lite, onBattery, focused])

  // tests and the perf profile switch styles through the store, like the menu does
  useEffect(() => { setActiveStyle(view) }, [view])
  // tests: the edge light's settings for the style on screen
  useEffect(() => void ((window as unknown as { __hibiqEdge?: unknown }).__hibiqEdge = (b: Parameters<ReturnType<typeof useSettings.getState>['updateBorder']>[0]) => useSettings.getState().updateBorder(b)), [])
  useEffect(() => void ((window as unknown as { __hibiqSetStyle?: (id: StyleId) => void }).__hibiqSetStyle = (id) => useSettings.getState().setStyle(id)), [])

  // Ctrl/Cmd+K toggles the command palette ('/' is song search). Captured so nothing underneath also
  // reacts, but a text field elsewhere keeps its Ctrl+K (the palette's own input does not count as one).
  useEffect(() => {
    if (location.hash === '#mini') return
    const onPalette = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      const tgt = e.target as HTMLElement
      if (tgt.closest('input, textarea, [contenteditable="true"]') && !tgt.closest('.cp')) return
      if (usePlayback.getState().mode === 'none') return // no palette on the connect screen: nothing to act on yet
      e.preventDefault()
      e.stopImmediatePropagation()
      setPalette((o) => !o)
    }
    window.addEventListener('keydown', onPalette, true)
    return () => window.removeEventListener('keydown', onPalette, true)
  }, [])

  // H, the player's + menu and the palette: hide everything but the song (src/state/bare.ts)
  const hideControls = useCallback(() => {
    if (usePlayback.getState().mode === 'none' || document.querySelector(DIALOG)) return
    setPanelOpen(false)
    hideAll()
  }, [])

  // keyboard
  useEffect(() => {
    // whether the control in focus was reached with Tab, or just clicked (:focus-visible says yes to both once a key is down)
    let byTab = false
    const tab = (e: KeyboardEvent) => { if (e.key === 'Tab') byTab = true }
    const click = () => { byTab = false }
    window.addEventListener('keydown', tab, true)
    window.addEventListener('pointerdown', click, true)
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement
      // the mini has one key: Space, for its own play button. The rest would change a window nobody is looking at
      if (location.hash === '#mini') {
        if (e.key !== ' ' || (byTab && tgt.closest('button'))) return
        e.preventDefault()
        if (!e.repeat) document.querySelector<HTMLButtonElement>('.mini-controls .main')?.click()
        return
      }
      // Esc: closes the album view or the menu (the menu closes its own sub-panels first and stops the
      // event), otherwise opens the menu. Anything else that owns Esc goes first: radix layers mark the
      // event handled, the game and the search sheet stop it, and Drive's city picker, Messages'
      // reaction picker and other dialogs are still in the DOM when this runs, so they are left alone.
      if (e.key === 'Escape') {
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
        if (panelOpenRef.current) return setPanelOpen(false)
        if (albumOpenRef.current) return setAlbumOpen(false)
        if (e.repeat || tgt.closest('input, textarea, select, [contenteditable="true"]')) return
        if (document.querySelector(`[data-radix-popper-content-wrapper], ${DIALOG}, [role="menu"], .drive-picker, .imsg-picker`)) return
        if (usePlayback.getState().mode !== 'none') openMenuAt()
        return
      }
      if (tgt.closest('input, textarea, select, [role="slider"], [role="listbox"]') || e.metaKey || e.ctrlKey || e.altKey) return
      const st = useSettings.getState()
      const idx = STYLE_IDS.indexOf(st.style)
      const k = e.key
      if (/^[1-9]$/.test(k)) st.setStyle(STYLE_IDS[Number(k) - 1])
      else if ((k === 'ArrowRight' || k === 'ArrowLeft') && e.shiftKey) {
        skip(k === 'ArrowRight' ? 1 : -1, audioRef.current, notify)
      } else if ((k === 'ArrowUp' || k === 'ArrowDown') && !tgt.closest('[role="tablist"],[role="radiogroup"],[role="group"]')) {
        e.preventDefault()
        const v = playerVolume(audioRef.current)
        if (v.volume !== null) v.setVolume(Math.max(0, Math.min(1, v.volume + (k === 'ArrowUp' ? 0.05 : -0.05))))
      } else if (k === 'm' || k === 'M') {
        const v = playerVolume(audioRef.current)
        v.setMuted(!v.muted)
      } else if (k === 'ArrowRight' && !tgt.closest('[role="tablist"],[role="radiogroup"],[role="group"]')) st.setStyle(besideStyle(idx, 1))
      else if (k === 'ArrowLeft' && !tgt.closest('[role="tablist"],[role="radiogroup"],[role="group"]')) st.setStyle(besideStyle(idx, -1))
      else if (k === 'p' || k === 'P') (panelOpenRef.current ? setPanelOpen(false) : openMenuAt())
      else if (k === 'q' || k === 'Q') { setPanelOpen(false); setQueueOpen(!useIntents.getState().queueOpen) }
      else if (k === 'f' || k === 'F') toggleFullscreen(notify)
      else if (k === '?') setHelp(true)
      else if (k === '[' || k === ']') {
        nudgeOffset(k === ']' ? 50 : -50)
      } else if (k === 'r' || k === 'R') {
        const on = !(st.reducedMotion === 'on' || (st.reducedMotion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches))
        st.setGlobal({ reducedMotion: on ? 'on' : 'off' })
        notify(on ? 'Reduced motion on' : 'Reduced motion off')
      } else if (k === 'b' || k === 'B') st.updateBorder({ enabled: !effective(st.style, st.overrides).border.enabled })
      else if (k === 'a' || k === 'A') {
        const order = ['off', 'tab', 'mic'] as const
        const next = order[(order.indexOf(audioKind() as (typeof order)[number]) + 1) % order.length]
        ;(next === 'off' ? Promise.resolve(stopAudio()) : startAudio(next, audioRef.current ?? undefined))
          .then(() => notify(next === 'off' ? 'Audio reaction off' : `Reacting to ${next === 'tab' ? 'shared tab audio' : 'microphone'}`))
          .catch((err: Error) => notify(err.name === 'NotAllowedError' ? 'Audio permission was declined' : err.message))
      } else if (k === ' ') {
        // on a control reached with the keyboard, Space presses that control
        if (tgt.closest('button, a[href], summary, [role="button"], [role="switch"], [role="tab"], [role="radio"], [role="option"]') && byTab) return
        e.preventDefault()
        if (!e.repeat) playPause(audioRef.current, notify)
      } else if (k === 'v' || k === 'V') setAlbumOpen((o) => !o)
      else if (k === 'l' || k === 'L') recheck(notify)
      else if ((k === 'h' || k === 'H') && !e.repeat) hideControls()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keydown', tab, true)
      window.removeEventListener('pointerdown', click, true)
    }
  }, [notify]) // eslint-disable-line react-hooks/exhaustive-deps

  // lyrics that failed for want of a network are looked up when it is back
  useEffect(() => {
    const back = () => { if (usePlayback.getState().lyrics.status === 'error') void recheckSong('lyrics') }
    window.addEventListener('online', back)
    return () => window.removeEventListener('online', back)
  }, [])

  // drag & drop local files anywhere
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false)
    }
    const drop = (e: DragEvent) => {
      e.preventDefault()
      setDragging(false)
      if (e.dataTransfer?.files.length) void openFiles(e.dataTransfer.files)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [openFiles])

  const def = styleById(view)
  const Comp = def.Component
  const ready = pb.lyrics.status === 'ready' && pb.track
  const words = useShownLyrics(pb.lyrics.status === 'ready' ? pb.lyrics.lyrics : null, lyricLang, OWN_ENGLISH.has(view), notify)
  const tall = useMemo(() => !!words?.shown.lines.some((l) => tallScript(l.text)), [words?.shown])
  const full = useMemo(() => !!words?.shown.lines.some((l) => fullScript(l.text)), [words?.shown])
  useEffect(() => setAmbience(s.ambienceSound && pb.mode !== 'none' ? s.rain : 0), [s.ambienceSound, s.rain, pb.mode])
  // the edit goes with its song at once: the watcher that ends it looks only now and then
  const up = useEggStage((e) => e.takeover)
  const takeover = up && pb.track && matchEgg(pb.track.title, pb.track.artist, pb.track.artists) !== up ? null : up
  const look = useMemo(() => stylize(pb.palette, s.glowLook, s.harmony, { a: s.glowA, b: s.glowB }), [pb.palette, s.glowLook, s.harmony, s.glowA, s.glowB])
  const showConnect = pb.mode === 'none'
  // HibiQ's own page: before a source is chosen, and whenever none of them has a song. The bars stay while a source is followed
  const home = showConnect || (!pb.track && !pb.ad)
  const isMini = location.hash === '#mini'

  if (isMini) {
    return (
      <div className={`mini-root ${reduced ? 'reduced' : ''}`}>
        <Mini reduced={reduced} audioEl={audioRef.current} />
        <audio ref={audioRef} preload="auto" />
      </div>
    )
  }

  return (
    <div className={`app player-${player} ${showConnect ? '' : 'has-nav'} ${bare.on ? 'idle rest bare' : idle ? (autoHide ? 'idle rest' : 'rest') : ''} ${reduced ? 'reduced' : ''} ${inShell() ? 'shell' : ''}`} data-style={style} data-pending={pending ?? undefined} style={{ '--accent': look.vivid, '--pal-text': look.text } as React.CSSProperties}>
      <div id="safe-probe" aria-hidden="true" />
      {inShell() && <div className="drag-strip" aria-hidden="true" />}
      <Ambient idle={home || !pb.track} palette={look} intensity={home ? 0.55 : s.ambient} leaks={home ? 0.3 : s.leaks} speed={s.motion} reduced={reduced || lite} atmosphere={home ? undefined : { rain: s.rain, snow: s.snow, dust: s.dust, grain: s.grain, vignette: s.vignette }} />
      {s.artBackdrop && pb.track?.artUrl && !showConnect && view !== 'constellation' && ( // Constellation has its cover under water
        <ArtBackdrop url={pb.track.artUrl} still={reduced || lite} />
      )}

      <StyleLoader on={!!pending && !showConnect} name={styleById(pending ?? view).name} got={got} still={reduced || lite} />

      <Topo seed={home ? 'start' : pb.track?.id ?? 'start'} palette={look} album={albumOpen && !home} home={home} still={reduced || lite} off={view === 'constellation' && !home && !albumOpen} />

      {s.fisheye > 0.01 && !lite && <Lens strength={s.fisheye} />}
      <div className={`stage ${tall ? 'tall ' : ''}${full ? 'full ' : ''}${s.fisheye > 0.01 && !reduced && !lite ? 'fisheye ss' : ''}`}>
        {home ? (
          <Connect onPickFiles={() => fileRef.current?.click()} following={pb.mode === 'desktop'} notice={pb.notice} />
        ) : (
          // lyrics and album swap through frosted glass; both views live together for the switch
          <GlassSwap mode={albumOpen && pb.track ? 'album' : 'main'} art={pb.track?.artUrl} tint={look.vivid} reduced={reduced || lite}>
          {albumOpen && pb.track ? (
            <AlbumView track={pb.track} lyrics={words?.shown ?? null} palette={look} reduced={reduced} onClose={() => setAlbumOpen(false)} />
          ) : (ready && words) || (takeover === 'ku-lo-sa' && pb.track) ? (
          <Suspense fallback={null}>
            {/* styles cross-fade: the new one eases in while the old one eases out */}
            <AnimatePresence initial={false}>
              {!isFilm(takeover) && (takeover || !empty) && <motion.div
                key={takeover ?? view}
                data-id={takeover ?? view}
                className="style-wrap"
                initial={{ opacity: 0, scale: reduced ? 1 : 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={pending ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: reduced ? 1 : 1.012 }}
                transition={{ duration: reduced ? 0.15 : STYLE_EXIT_MS / 1000, ease: [0.22, 1, 0.36, 1] }}
              >
                <ErrorBoundary what={`${styleById(view).name} stopped working`} {...(view === 'karaoke' ? { action: 'Switch to Messages', onAction: () => useSettings.getState().setStyle('reel') } : { action: 'Switch to Karaoke', onAction: () => useSettings.getState().setStyle('karaoke') })}>
                  {takeover === 'ku-lo-sa' ? <Kulosa lyrics={words?.shown ?? null} reduced={reduced} lite={lite} /> : words && <Comp lyrics={words.shown} track={pb.track!} settings={s} palette={look} reduced={reduced} />}
                </ErrorBoundary>
              </motion.div>}
            </AnimatePresence>
            {words && <LiveLine lyrics={words.shown} />}
            {words && takeover !== 'ku-lo-sa' && <Romanised lyrics={words.shown} english={words.english} reduced={reduced} />}
          </Suspense>
          ) : (
            <Status state={pb.lyrics} track={pb.track} notice={pb.notice} />
          )}
          </GlassSwap>
        )}
      </div>

      {/* the album's weather fades with the glass switch instead of popping */}
      <AnimatePresence initial={false}>
        {albumOpen && !showConnect && (
          <motion.div key="weather" className="weather-fade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0.2 : 1.25 }}>
            <Weather snow={s.snow} dust={Math.max(s.dust, 0.2)} stars={0.7} reduced={reduced} />
          </motion.div>
        )}
      </AnimatePresence>
      {!home && <RainGlass intensity={s.rain} reduced={reduced || lite} />}
      {!home && s.snow > 0.01 && <SnowFront amount={s.snow} reduced={reduced || lite} />}
      <EdgeLight b={home ? HOME_BORDER : s.border} ring={home} palette={look} reduced={reduced || lite} />

      {!showConnect && (
        <Menu open={panelOpen} closing={menuClosing} wrapRef={panelRef} audioEl={audioRef.current} notify={notify} onClose={closeMenu} />
      )}

      {!showConnect && <MenuDial hidden={panelOpen || bare.on} reduced={reduced || lite} onPick={openFromDial} />}
      <GameWindow reduced={reduced} />
      <World style={style} track={pb.track} lyrics={words?.shown ?? null} palette={look} audioEl={audioRef.current} reduced={reduced} />
      <RoomBanner />
      <GroupIcon />
      <Reactions reduced={reduced} />
      <MixDeck />
      <SearchApp reduced={reduced} />
      <StartupIntro reduced={reduced} />
      <RestCover reduced={reduced} />
      <Welcome reduced={reduced} />
      {player === 'circle' ? (
        <Circle audioEl={audioRef.current} onArt={() => setAlbumOpen((o) => !o)} reduced={reduced} />
      ) : player === 'retro' ? (
        <RetroDeck audioEl={audioRef.current} onArt={() => setAlbumOpen((o) => !o)} albumOpen={albumOpen} reduced={reduced} />
      ) : (
        <Transport audioEl={audioRef.current} onArt={toggleAlbum} albumOpen={albumOpen} nav={nav} reduced={reduced} onHide={hideControls} />
      )}
      {!showConnect && <DockNav {...nav} />}
      {!showConnect && <StyleWheel reduced={reduced} still={reduced || lite} palette={look} />}
      {!showConnect && <CastPanel pickFile={() => fileRef.current?.click()} />}
      <Shortcuts open={help} onOpenChange={setHelp} />
      {!showConnect && (
        <CommandPalette open={palette} onOpenChange={setPalette} reduced={reduced} audioEl={audioRef.current} notify={notify} openMenu={openMenuAt} toggleAlbum={() => setAlbumOpen((o) => !o)} showHelp={() => setHelp(true)} hideControls={hideControls} />
      )}
      <Notices hinting={bare.on && bare.hint}>
        <RadioIsland reduced={reduced} />
        <SourceNote text={pb.track ? pb.notice : null} reduced={reduced} />
        {!showConnect && <LyricsPill reduced={reduced} />}
        {!showConnect && <MixPill reduced={reduced} />}
        {!showConnect && <MashupAsk reduced={reduced} />}
        <Toast reduced={reduced} />
      </Notices>
      {dragging && <div className="dropzone" aria-hidden="true"><p>Drop audio, .lrc and cover image</p></div>}
      <input ref={fileRef} type="file" multiple hidden accept="audio/*,.lrc,.txt,image/*" onChange={(e) => {
        if (e.target.files) void openFiles([...e.target.files])
        e.target.value = '' // the same file can be picked again
      }} />
      <EggStage reduced={reduced} lite={lite} onPlayPause={() => playPause(audioRef.current, notify)} />
      <ActionFx reduced={reduced} />
      <audio ref={audioRef} preload="auto" />
    </div>
  )
}
