import { COMPUTER } from '@/core/platform'
import { useIntents } from '@/state/intents'
import { useMix } from '@/core/mixer'
import { Tabs } from 'radix-ui'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { useDrop } from '@/ui/Liquid'
import { inShell } from '@/core/bridge'
import Credits from './CreditCards'
import './menu.css'
import {
  ArrowUpLeft, Bug, DownloadSimple, GearSix, Palette, Play, Sun, TextAa, Trophy, UsersThree, X,
} from '@phosphor-icons/react'
import { Button } from '@/components/ui/controls'
import KineticStripNav from '@/components/ui/kinetic-strip-nav'
import StylePicker from '@/ui/MenuStyles'
import { STYLES } from '@/styles'
import { useSettings, type StyleId } from '@/state/settings'
import { usePlayback } from '@/state/playback'
import { levels } from '@/core/audio'
import { coverFallback } from '@/core/palette'
import { useFrame } from '@/styles/shared'
import { MENU_GROUPS, MENU_SECTIONS, groupOfPart } from '@/ui/paletteItems'
import { BassSpaceBlock } from '@/ui/SoundFx'
import PestControl from '@/ui/PestControl'
import UninstallBox from './Uninstall'
import Achievements from '@/ui/Achievements'
import StyleStore from '@/ui/StyleStore'
import { usePacks } from '@/state/packs'
import { useAdded } from '@/state/added'
import { useAchievements } from '@/core/achievements'
import { openGame, TITLE, useGame } from '@/game/GameWindow'
import {
  AppBlock, AtmosphereBlock, EdgeBlock, LanguageBlock, LightBlock, PresetBlock, RoomPanel, ShellBlock, SourceMixBlock, StyleScope, SyncBlock, TextBlock,
} from '@/ui/MenuSections'
import { save } from '@/state/save'

type Icon = ComponentType<{ size?: number; weight?: 'regular' | 'bold' | 'fill' }>
const GROUP_ICONS: Record<string, Icon> = { style: Palette, light: Sun, text: TextAa, together: UsersThree, app: GearSix }
/**
 * The menu's five numbered rows (3.12, MENU_GROUPS): id, word, the small italic note beside it, the
 * icon used in compact tabs. Ids are stored (gl.menuTab); an old stored part id maps to its group.
 */
const SECTIONS: [string, string, string, Icon][] = MENU_GROUPS.map((x) => [x.id, x.label, x.note, GROUP_ICONS[x.id]])
/** a part's heading inside its group, from the palette's list of parts */
const PART = Object.fromEntries(MENU_SECTIONS.map((x) => [x.id, x]))
const PART_NOTES: Record<string, string> = { light: 'colour and brightness', sync: 'when the words land, and where from', style: `${STYLES.length} looks`, air: 'rain, snow, dust, grain', game: `${TITLE}, for ad breaks` }
/** the two panels opened from the header buttons; they are not rows in the sections list */
const EXTRA: Record<string, [string, string]> = { store: ['Get styles', 'more looks, downloaded when you want them'], pest: ['Pest control', 'bugs and ideas'], achievements: ['Achievements', 'earned so far'] }
/** the short word for each part: on the strip's panel, on the jump bar and over the part itself */
const JUMP: Record<string, string> = {
  style: 'Styles', presets: 'Saved looks', light: 'Glow', edge: 'Edge', air: 'Weather', text: 'Type', sync: 'Timing', language: 'Language',
  source: 'Source', together: 'Together', sound: 'Sound', app: 'Player', desktop: 'Desktop', game: 'Game', credits: 'Credits',
}
/** the parts this window shows for a group: the desktop part only in the app */
const partsOf = (tab: string) => (MENU_GROUPS.find((g) => g.id === tab)?.parts ?? []).filter((p) => p !== 'desktop' || inShell())
const strip = () => MENU_GROUPS.map((g) => ({ id: g.id, label: g.label, parts: partsOf(g.id).map((p) => ({ id: p, label: JUMP[p] ?? PART[p]?.label ?? p })) }))
/** the pages are opened from the strip, not from a row of tabs: each says its own name */
const named = (name: string) => ({ 'aria-labelledby': undefined, 'aria-label': name })
const read = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? d
  } catch {
    return d
  }
}

/**
 * HibiQ's one menu. The dock's More button (its lines turn into bars that bounce to the music
 * while a song plays) opens a red composition that grows out of the click as a circle: what's playing
 * and Close on top, the sections tucked into a strip down the left edge that opens over the whole window
 * (KineticStripNav), the chosen section's controls set straight on the red, key hints along the bottom.
 */
export default function Menu({ open, closing, wrapRef, audioEl, notify, onClose }: {
  open: boolean
  closing: boolean
  wrapRef: React.RefObject<HTMLDivElement | null>
  audioEl: HTMLAudioElement | null
  notify: (m: string) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<string>(() => {
    const t = groupOfPart(read('hibiq.menuTab', 'style'))
    return SECTIONS.some(([v]) => v === t) ? t : 'style'
  })
  useEffect(() => save('hibiq.menuTab', JSON.stringify(tab)), [tab])
  // the ordinary page an extra one was opened from, and how far down it was: the extra's button leads back there
  const [back, setBack] = useState({ tab: EXTRA[tab] ? 'style' : tab, top: 0 })
  // how the page now on show came in: up for an extra, down on the way back (menu.css, --mn-go)
  const [move, setMove] = useState<[string, 'up' | 'down'] | null>(null)
  useEffect(() => { if (move && move[0] !== tab) setMove(null) }, [tab, move])
  const active = () => document.querySelector<HTMLElement>('#hibiq-menu .mn-card[data-state="active"]')
  const extra = (id: string) => {
    if (tab === id) {
      setMove([back.tab, 'down'])
      return setTab(back.tab)
    }
    if (!EXTRA[tab]) setBack({ tab, top: active()?.scrollTop ?? 0 })
    setMove([id, 'up'])
    setTab(id)
  }
  // the page left behind stays mounted under an extra one, so it comes back as it was
  const keep = (v: string) => (EXTRA[tab] && back.tab === v ? { forceMount: true as const } : {})
  useLayoutEffect(() => {
    const c = active()
    if (c && move?.[0] === tab && move[1] === 'down') c.scrollTop = back.top
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])
  const backName = SECTIONS.find(([v]) => v === back.tab)?.[1] ?? 'Look'
  const tool = (id: string, name: string) => (tab === id ? { 'aria-label': `${name}, press again to go back to ${backName}`, title: `Back to ${backName}` } : { 'aria-label': name, title: EXTRA[id][0] })
  // a soft shadow at the page's top edge once it is scrolled, and at its bottom while there is more below
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const s = stage.current, c = active()
    if (!open || !s || !c) return
    let raf = 0
    const set = () => {
      raf = 0
      // under the style picker's search bar while that is stuck to the top
      const bar = c.querySelector('.sp-top')?.getBoundingClientRect().bottom
      s.style.setProperty('--mn-shade', `${bar ? Math.max(0, bar - c.getBoundingClientRect().top) : 0}px`)
      s.toggleAttribute('data-up', c.scrollTop > 1)
      s.toggleAttribute('data-down', c.scrollTop + c.clientHeight < c.scrollHeight - 1)
    }
    const on = () => { raf ||= requestAnimationFrame(set) }
    const ro = new ResizeObserver(on)
    for (const n of [c, ...c.children]) ro.observe(n)
    c.addEventListener('scroll', on, { passive: true })
    set()
    return () => { cancelAnimationFrame(raf); ro.disconnect(); c.removeEventListener('scroll', on) }
  }, [open, tab])
  // the dock lights the button for the open section (a task later, so it never delays the menu's first frame)
  useEffect(() => {
    const t = setTimeout(() => useIntents.setState({ menuTab: open && !EXTRA[tab] ? tab : null }), 0)
    return () => clearTimeout(t)
  }, [open, tab])
  // the command palette can ask for a section
  // the command palette, the dock and the fan ask for a part or a group: open its group and bring the part into view
  const wanted = useIntents((x) => x.menuSection)
  useEffect(() => {
    if (!wanted) return
    const g = groupOfPart(wanted.id)
    if (!SECTIONS.some(([v]) => v === g)) return
    setTab(g)
    setNames(false)
    if (MENU_GROUPS.some((x) => x.parts[0] === wanted.id)) return // already at the top
    // only the page scrolls: scrollIntoView would also scroll the clipped menu itself and push the header off the window
    const t = window.setTimeout(() => {
      const c = active(), n = c?.querySelector<HTMLElement>(`[data-part="${wanted.id}"]`)
      if (c && n) c.scrollTop += n.getBoundingClientRect().top - c.getBoundingClientRect().top - 6
    }, 60)
    return () => clearTimeout(t)
  }, [wanted])
  const earned = useAchievements((s) => Object.keys(s.unlocked).length)
  // styles not on this PC yet, for the badge on Get styles; a finished download waiting for a restart marks it too
  const shelf = usePacks((s) => Object.keys(s.all).length > 0) // a build with every style inside has nothing to get
  const toGet = usePacks((s) => STYLES.filter((d) => s.all[d.id] && !s.all[d.id].have).length)
  const ready = useAdded((s) => s.pending.length)
  // the section names, out of their strip or tucked into it; the menu always opens with them tucked
  const [names, setNames] = useState(false)
  useEffect(() => { if (!open) setNames(false) }, [open])
  const search = useRef<HTMLInputElement>(null)

  // recently used styles, newest first
  const style = useSettings((x) => x.style)
  const [recent, setRecent] = useState<StyleId[]>(() => { const r = read<unknown>('hibiq.recent', []); return Array.isArray(r) ? r.filter((x) => STYLES.some((y) => y.id === x)) : [] })
  useEffect(() => setRecent((r) => {
    const n = [style, ...r.filter((x) => x !== style)].slice(0, 6)
    save('hibiq.recent', JSON.stringify(n))
    return n
  }), [style])

  const recentOthers = useMemo(() => recent.filter((x) => x !== style).slice(0, 4), [recent, style])

  // with the menu open, "/" jumps to the style search (captured, so the global search sheet stays shut);
  // with it closed "/" belongs to the global search
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== '/' || (e.target as HTMLElement).closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return
      e.preventDefault()
      e.stopPropagation()
      setTab('style')
      setNames(false)
      window.setTimeout(() => search.current?.focus({ preventScroll: true }), 60)
    }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  }, [open])

  // keep Tab inside the open menu (the rest of the app is behind it), and hand focus back to whatever opened it
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const tab = (e: KeyboardEvent) => {
      const wrap = wrapRef.current
      if (e.key !== 'Tab' || !wrap || e.ctrlKey || e.altKey || e.metaKey) return
      const t = e.target as HTMLElement
      // pop-ups the menu opens (selects, menus) live outside it and manage their own Tab
      if (t.closest('[data-radix-popper-content-wrapper], [role="listbox"], [role="menu"]')) return
      const stops = [...wrap.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((n) => !n.hasAttribute('disabled') && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden')
      if (!stops.length) return
      const i = wrap.contains(t) ? stops.indexOf(t) : -1
      const next = i < 0 ? stops[e.shiftKey ? stops.length - 1 : 0] : !e.shiftKey && i === stops.length - 1 ? stops[0] : e.shiftKey && i === 0 ? stops[stops.length - 1] : null
      if (!next) return
      e.preventDefault()
      next.focus()
    }
    addEventListener('keydown', tab, true)
    return () => {
      removeEventListener('keydown', tab, true)
      // the menu button gets focus back from the app itself; anything else that opened the menu does here
      if (opener && opener.isConnected && opener.id !== 'menu-btn' && opener !== document.body) window.setTimeout(() => opener.focus({ preventScroll: true }), 60)
    }
  }, [open])

  /** a part picked on the strip's panel: its page, scrolled to it, with the panel tucked away */
  const goPart = (group: string, part: string) => {
    setTab(group)
    setNames(false)
    window.setTimeout(() => {
      const c = document.querySelector<HTMLElement>('#hibiq-menu .mn-card[data-state="active"]')
      const n = c?.querySelector<HTMLElement>(`[data-part="${part}"]`)
      if (!c || !n) return
      c.scrollTo({ top: part === partsOf(group)[0] ? 0 : c.scrollTop + n.getBoundingClientRect().top - c.getBoundingClientRect().top - 6 })
      // side by side nothing scrolls: the heading says which one was asked for
      n.querySelector('.mn-part-h b')?.animate({ color: ['#fbf6f1', '#fbf6f1', '#0a0909'] }, { duration: 1600, delay: 300, fill: 'backwards' })
    }, 80)
  }

  const pickGame = () => {
    onClose()
    openGame()
  }

  return (
    <>
      <div ref={wrapRef} id="hibiq-menu" className={`menu-reveal ${open ? 'open' : ''} ${closing ? 'closing' : ''}`} role="dialog" aria-modal={open} aria-label="Menu" inert={!open}>
        <span className="menu-disc" aria-hidden="true" />
        <div
          className="mn"
          data-move={move?.[0] === tab ? move[1] : undefined}
          onKeyDown={(e) => {
            // Esc inside the menu: open lists and popovers close themselves first (they mark the event
            // handled), the style search clears itself, then the menu closes. Stopped here so the app's
            // own Esc (which opens the menu) never sees it.
            if (e.key !== 'Escape' || e.nativeEvent.defaultPrevented) return
            e.stopPropagation()
            if (names) return setNames(false)
            onClose()
          }}
          onPointerMove={glassLight}
          onPointerDown={(e) => {
            const t = e.target as HTMLElement
            if (t === e.currentTarget || t.matches('.mn-main, .mn-head, .mn-tools')) return onClose()
            glassLight(e)
            const b = t.closest<HTMLElement>(GLASS)
            if (b && !(b as HTMLButtonElement).disabled && !b.closest('.reduced') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
              b.animate({ scale: ['1 1', '1.06 .9', '.97 1.04', '1.01 .99', '1 1'] }, { duration: 440, easing: 'cubic-bezier(.3, .7, .3, 1)' })
            }
          }}
        >
          <header className="mn-head" inert={names}>
            <StageTitle tab={tab} />
            <div className="mn-tools">
              <NowPlaying onBack={onClose} />
              {shelf && <button className={`mn-tool ${tab === 'store' ? 'on' : ''}`} onClick={() => extra('store')} {...tool('store', `Get styles${ready ? `, ${ready} ready after a restart` : toGet ? `, ${toGet} to download` : ''}`)} aria-pressed={tab === 'store'}>
                <DownloadSimple size={18} weight="bold" />
                {ready > 0 && <span className="mn-tool-badge" aria-hidden="true">{ready}</span>}
              </button>}
              <button className={`mn-tool ${tab === 'pest' ? 'on' : ''}`} onClick={() => extra('pest')} {...tool('pest', 'Pest control')} aria-pressed={tab === 'pest'}>
                <Bug size={18} weight="bold" />
              </button>
              <button className={`mn-tool ${tab === 'achievements' ? 'on' : ''}`} onClick={() => extra('achievements')} {...tool('achievements', `Achievements, ${earned} earned`)} aria-pressed={tab === 'achievements'}>
                <Trophy size={18} weight="bold" />
                {earned > 0 && <span className="mn-tool-badge" aria-hidden="true">{earned}</span>}
              </button>
              <button className="mn-close" onClick={onClose} aria-label="Close menu (Esc)">
                <X size={14} weight="bold" />
                <span>Close</span>
              </button>
            </div>
          </header>

          <Tabs.Root value={tab} onValueChange={setTab} orientation="vertical" className="mn-main" data-tab={tab}>
            <KineticStripNav sections={strip()} value={tab} open={names} onOpen={setNames} onPick={setTab} onPart={goPart} />

            <div ref={stage} className="mn-stage" inert={names}>
            <div className="mn-top">
              <JumpBar key={tab} tab={tab} />
            </div>
            {/* the five groups; a group with several parts stacks them under small headings */}
            <Tabs.Content value="style" {...keep('style')} {...named('Look')} className="panel-body mn-card">
              <Part id="style" bare><StylePicker search={search} recent={recentOthers} /></Part>
              <Part id="presets"><PresetBlock notify={notify} /></Part>
            </Tabs.Content>
            <Tabs.Content value="light" {...keep('light')} {...named('Light')} className="panel-body mn-card" data-cols>
              <StyleScope />
              <Part id="light"><LightBlock audioEl={audioEl} notify={notify} /></Part>
              <Part id="edge"><EdgeBlock /></Part>
              <Part id="air"><AtmosphereBlock /></Part>
            </Tabs.Content>
            <Tabs.Content value="text" {...keep('text')} {...named('Words')} className="panel-body mn-card" data-cols>
              <StyleScope />
              <Part id="text"><TextBlock /></Part>
              <Part id="sync"><SyncBlock audioEl={audioEl} /></Part>
              <Part id="language"><LanguageBlock /></Part>
            </Tabs.Content>
            <Tabs.Content value="together" {...keep('together')} {...named('Listen')} className="panel-body mn-card" data-cols>
              <Part id="source"><SourceMixBlock /></Part>
              <Part id="together"><RoomPanel notify={notify} /></Part>
              <Part id="sound"><BassSpaceBlock /></Part>
            </Tabs.Content>
            <Tabs.Content value="app" {...keep('app')} {...named('App')} className="panel-body mn-card" data-cols>
              <Part id="app"><AppBlock /></Part>
              {inShell() && <Part id="desktop"><ShellBlock /></Part>}
              <Part id="game"><GameBlock onPlay={pickGame} /></Part>
              <Part id="credits"><Credits /></Part>
              <UninstallBox />
            </Tabs.Content>
            <Tabs.Content value="store" className="panel-body mn-card"><StyleStore /></Tabs.Content>
            <Tabs.Content value="pest" className="panel-body mn-card"><PestControl active={open && tab === 'pest'} /></Tabs.Content>
            <Tabs.Content value="achievements" className="panel-body mn-card"><Achievements /></Tabs.Content>
            </div>
          </Tabs.Root>
          <footer className="mn-keys" aria-label="Keyboard shortcuts">
            <span><kbd>Esc</kbd> close</span><span><kbd>/</kbd> search styles</span><span><kbd>← ↑ → ↓</kbd> move</span><span><kbd>Enter</kbd> pick</span><span><kbd>F</kbd> star</span><span><kbd>G</kbd> game</span><span><kbd>?</kbd> all keys</span>
          </footer>
        </div>
      </div>
    </>
  )
}

/** the menu's glass buttons (menu.css): the light on them follows the pointer, and the paper fill grows from it */
const GLASS = '.mn-now, .mn-tool, .mn-close, .gl-btn'
function glassLight(e: React.PointerEvent) {
  const b = (e.target as Element).closest<HTMLElement>(GLASS)
  if (!b) return
  const r = b.getBoundingClientRect()
  b.style.setProperty('--gx', `${(e.clientX - r.left).toFixed(0)}px`)
  b.style.setProperty('--gy', `${(e.clientY - r.top).toFixed(0)}px`)
}

/** one part of a group: a heading with its note, over a column of its own where the window has the room */
function Part({ id, bare, children }: { id: string; bare?: boolean; children: React.ReactNode }) {
  const p = PART[id]
  return (
    <section className="mn-part" data-part={id} aria-label={p?.label}>
      {!bare && p && <h2 className="mn-part-h"><b>{JUMP[id]}</b><em>{PART_NOTES[id] ?? p.note}</em></h2>}
      {children}
    </section>
  )
}

/** the chosen section's name, big, with its number and note: the pane's headline */
function StageTitle({ tab }: { tab: string }) {
  const extra = EXTRA[tab]
  const i = Math.max(0, SECTIONS.findIndex(([v]) => v === tab))
  const [, word, note] = extra ? [0, extra[0], extra[1]] : SECTIONS[i]
  return (
    <div className="mn-title" key={tab} aria-hidden="true">
      <span className="mn-title-n">{extra ? 'Extras' : `${String(i + 1).padStart(2, '0')} / ${String(SECTIONS.length).padStart(2, '0')}`}</span>
      <span className="mn-title-w">{word}</span>
      <span className="mn-title-note">{note}</span>
    </div>
  )
}

/**
 * The group's parts as a row of glass chips under the title. A press glides the pane to that part; as the
 * pane scrolls, the drop follows whichever part is at the top. One part, no bar.
 */
function JumpBar({ tab }: { tab: string }) {
  const parts = partsOf(tab)
  const [on, setOn] = useState(parts[0])
  const bar = useRef<HTMLDivElement>(null)
  const drop = useRef<HTMLElement>(null)
  const hold = useRef(0)
  useDrop(bar, drop)
  const card = () => document.querySelector<HTMLElement>('#hibiq-menu .mn-card[data-state="active"]')
  useEffect(() => {
    const c = card()
    if (!c || parts.length < 2) return
    let raf = 0
    const spy = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        if (performance.now() < hold.current) return
        const top = c.getBoundingClientRect().top + 56
        let cur = parts[0], at = -Infinity
        for (const id of parts) {
          const y = c.querySelector(`[data-part="${id}"]`)?.getBoundingClientRect().top ?? Infinity
          if (y <= top && y > at + 4) { cur = id; at = y } // of parts side by side, the first
        }
        // a short last part never reaches the top: at the very end it is the one in view
        if (c.scrollTop > 0 && c.scrollTop + c.clientHeight >= c.scrollHeight - 4) cur = parts[parts.length - 1]
        setOn(cur)
      })
    }
    c.addEventListener('scroll', spy, { passive: true })
    spy()
    return () => { c.removeEventListener('scroll', spy); cancelAnimationFrame(raf) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])
  if (parts.length < 2) return null
  const go = (id: string) => {
    setOn(id)
    const c = card(), n = c?.querySelector<HTMLElement>(`[data-part="${id}"]`)
    if (!c || !n) return
    const calm = !!c.closest('.reduced') || matchMedia('(prefers-reduced-motion: reduce)').matches
    hold.current = performance.now() + (calm ? 0 : 700)
    c.scrollTo({ top: id === parts[0] ? 0 : c.scrollTop + n.getBoundingClientRect().top - c.getBoundingClientRect().top - 6, behavior: calm ? 'auto' : 'smooth' })
  }
  return (
    <div ref={bar} className="mn-jump" role="group" aria-label="Jump to">
      <i ref={drop} className="lq-drop" aria-hidden="true" />
      {parts.map((id) => (
        <button key={id} type="button" aria-pressed={on === id} onClick={() => go(id)}>{JUMP[id] ?? PART[id]?.label ?? id}</button>
      ))}
    </div>
  )
}

/** the menu button ("More" in the dock); while music plays its lines stand up and bounce as an equaliser */
export function MenuButton({ open, onOpen, onClose }: { open: boolean; onOpen: (e?: { clientX: number; clientY: number }) => void; onClose: () => void }) {
  const playing = usePlayback((x) => x.playing)
  const [hover, setHover] = useState(false)
  const icon = useRef<HTMLSpanElement>(null)
  useFrame(() => {
    const live = levels.energy > 0.02
    const t = performance.now() / 1000
    const vals = live ? [levels.bass, levels.mid, levels.high] : [0, 1, 2].map((i) => (playing ? 0.45 + 0.4 * Math.sin(t * (3.1 + i * 1.3) + i * 2) : 0.2))
    icon.current?.querySelectorAll<HTMLElement>('.hb-in').forEach((n, i) => n.style.setProperty('--lv', Math.max(0.18, Math.min(1, vals[i] * (live ? 1.5 : 1))).toFixed(3)))
  })
  const eq = playing && !hover && !open
  return (
    <button
      id="menu-btn"
      className="menu-btn dock-btn press"
      onClick={(e) => (open ? onClose() : onOpen(e))}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      aria-expanded={open}
      aria-controls="hibiq-menu"
      aria-label="More (Esc)"
    >
      <span ref={icon} className={`hb ${eq ? 'eq' : ''}`} aria-hidden="true">
        <i><b className="hb-in" /></i>
        <i><b className="hb-in" /></i>
        <i><b className="hb-in" /></i>
      </span>
      <span className="dock-lbl" aria-hidden="true">More</span>
    </button>
  )
}

/** what's playing, top left; pressing it closes the menu, back to the player */
function NowPlaying({ onBack }: { onBack: () => void }) {
  const { mode, media, lyrics, track, palette } = usePlayback()
  // the in-app player and Old Automix share this mode: the new name only while that switch is on
  const oldMix = useMix((m) => m.on)
  const from = mode === 'desktop' ? (media?.appName ?? `This ${COMPUTER}`) : mode === 'local' ? 'Local file' : mode === 'mix' ? (oldMix ? 'Old Automix' : 'YouTube') : mode === 'demo' ? 'Demo' : 'Nothing connected'
  const sync = lyrics.status === 'loading' ? 'Finding lyrics' : lyrics.status !== 'ready' ? 'No lyrics' : lyrics.lyrics.timing === 'estimated' ? 'Timing estimated' : lyrics.lyrics.timing === 'word' ? 'Word synced' : 'Line synced'
  return (
    <button type="button" className="mn-now gl-glass" onClick={onBack} aria-label={`Back to the player${track ? `: ${track.title} by ${track.artist}` : ''}`} title="Back to the player">
      <span className="mn-now-cover" aria-hidden="true">
        {track ? <img src={track.artUrl ?? coverFallback(palette, track.id)} alt="" /> : <span className="mn-now-art" />}
        <ArrowUpLeft className="mn-now-back" size={18} weight="bold" />
      </span>
      <span className="mn-now-text">
        <b>{track?.title ?? 'Nothing playing'}</b>
        {track && <i>{track.artist}</i>}
        <small>{from} · {sync}</small>
      </span>
    </button>
  )
}

function GameBlock({ onPlay }: { onPlay: () => void }) {
  const played = useGame((s) => s.played)
  return (
    <section className="mn-game">
      <img className="mn-game-art" src="./dusk/cover.webp" alt="" width={800} height={240} loading="lazy" draggable={false} />
      <h3>{TITLE}</h3>
      <p className="panel-note">Fly a fighter jet over lake country at sunset. You cannot crash, so go low, roll, and light the burner. It offers itself during ad breaks and tucks back in here when the ad ends, with your flight kept.</p>
      <Button variant="solid" className="mn-game-play" onClick={onPlay}>
        <Play size={14} weight="fill" /> {played ? 'Resume' : 'Play'}
      </Button>
      <p className="panel-note">The mouse steers. Click rolls, hold for the afterburner, right click or <kbd>F</kbd> fires, <kbd>Space</kbd> changes the view, <kbd>M</kbd> turns its sound on, <kbd>Esc</kbd> puts it away. <kbd>G</kbd> opens it any time.</p>
    </section>
  )
}
