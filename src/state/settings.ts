import { useMemo } from 'react'
import { create } from 'zustand'
import { HARMONIES, HIBIQ_LOOKS, type GlowLook, type Harmony } from '@/core/palette'
import { createJSONStorage, persist } from 'zustand/middleware'
import { save } from './save'
import type { LyricLang } from '@/core/lyrics/english'
import { DEFAULT_LYRIC_ORDER, normalizeOrder, setLyricOrder, type LyricSource } from '@/core/lyrics/order'
import { START_MOVES, movesOf, type Move } from '@/core/djplan'
import { retirePreset, retireStyles } from './retired'

export const STYLE_IDS = [
  'reel', 'notify', 'lock', 'drive', 'pass', 'ladder',
  'karaoke', 'editorial', 'kinetic', 'neon', 'aurora', 'constellation', 'branches', 'typegarden', 'code', 'ascii', 'paint', 'particles',
  'depth', 'vinyl', 'koi', 'caredit', 'ipod', 'scrawl', 'stretch',
  'classic-reel', 'classic-kinetic', 'classic-depth', 'punch',
] as const
export type StyleId = (typeof STYLE_IDS)[number]

// stacks are the tokens in src/fonts.css (see docs/fonts.md); ids stay stable so saved settings keep working
export const FONTS = {
  system: { label: 'System (SF / Segoe)', token: '--font-system', stack: 'var(--font-system)' },
  geist: { label: 'Geist', token: '--font-sans', stack: 'var(--font-sans)' },
  instrumentsans: { label: 'Instrument Sans', token: '--font-text', stack: 'var(--font-text)' },
  bricolage: { label: 'Bricolage Grotesque', token: '--font-display', stack: 'var(--font-display)' },
  playfair: { label: 'Playfair Display', token: '--font-serif-classic', stack: 'var(--font-serif-classic)' },
  fraunces: { label: 'Fraunces', token: '--font-serif', stack: 'var(--font-serif)' },
  instrument: { label: 'Instrument Serif', token: '--font-serif-editorial', stack: 'var(--font-serif-editorial)' },
  marker: { label: 'Permanent Marker', token: '--font-marker', stack: 'var(--font-marker)' },
  archivo: { label: 'Archivo (wide/narrow)', token: '--font-wide', stack: 'var(--font-wide)' },
  unbounded: { label: 'Unbounded', token: '--font-round', stack: 'var(--font-round)' },
  mono: { label: 'JetBrains Mono', token: '--font-mono', stack: 'var(--font-mono)' },
} as const
export type FontId = keyof typeof FONTS

/**
 * Family list for canvas (ctx.font cannot read var()): resolves the font's token from :root at runtime.
 * Use this wherever canvas code builds a font string from FONTS[id].stack.
 */
export function canvasFamily(id: FontId): string {
  const resolved = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(FONTS[id].token).trim()
  return resolved || 'system-ui, sans-serif'
}

export type BorderShape = 'auto' | 'square' | 'window' | 'laptop' | 'phone' | 'custom'
export interface BorderSettings {
  enabled: boolean
  shape: BorderShape
  radius: number // px, used when shape = custom
  notch: boolean
  /** glow around the webcam: auto = notch or built-in bezel only, on = also external screens */
  camera: 'auto' | 'on' | 'off'
  camPos: 'left' | 'center' | 'right'
  camOffset: number // px, nudge along the top edge
  camSize: number // 0.5..2
  camIntensity: number // 0..1
  camBeat: boolean
  thickness: number // px
  colorSource: 'album' | 'custom' | 'rainbow'
  colorA: string
  colorB: string
  animation: 'none' | 'breathe' | 'chase' | 'beat' | 'marquee'
  speed: number // 0.25..3
  opacity: number // 0..1
}

export interface StyleSettings {
  font: FontId
  size: number // 0.5..2 multiplier
  weight: number // 300..900
  align: 'left' | 'center' | 'right'
  lines: number // context lines around the active one
  glow: number // 0..1
  blur: number // 0..1 inactive-line blur
  textColor: string // 'auto' or hex
  accentSource: 'album' | 'custom'
  accent: string
  motion: number // speed multiplier 0.25..2
  ambient: number // background intensity 0..1
  leaks: number // light leaks 0..1
  artBackdrop: boolean
  border: BorderSettings
  /** karaoke only: 'tilted' lays the sheet on tilted glass (the former Scroll style) */
  layout: 'flat' | 'tilted'
  /** fisheye lens over any style, 0..1 */
  fisheye: number
  /** glow look: sets text glow, edge light and accent together */
  glowLook: GlowLook
  harmony: Harmony
  glowA: string
  glowB: string
  /** atmosphere layer, 0..1 each (rain refracts the ambient light like a wet window) */
  rain: number
  snow: number
  dust: number
  grain: number
  vignette: number
  ambienceSound: boolean
  /** Code only: the editor zooms in on the line being typed and the camera follows the cursor */
  codeZoom: boolean
}

export const BASE_BORDER: BorderSettings = {
  enabled: true,
  shape: 'auto',
  radius: 12,
  notch: false,
  camera: 'auto',
  camPos: 'center',
  camOffset: 0,
  camSize: 1,
  camIntensity: 0.8,
  camBeat: true,
  thickness: 3,
  colorSource: 'album',
  colorA: '#ff1d9e',
  colorB: '#6b3bff',
  animation: 'chase',
  speed: 1,
  opacity: 0.9,
}

/** the start page's own light, whatever the style says: lit all the way round, with a brighter stretch running through it */
export const HOME_BORDER: BorderSettings = { ...BASE_BORDER, thickness: 4, animation: 'chase', speed: 1.6, opacity: 1 }

const base: StyleSettings = {
  font: 'geist',
  size: 1,
  weight: 650,
  align: 'center',
  lines: 3,
  glow: 0.5,
  blur: 0.5,
  textColor: 'auto',
  accentSource: 'album',
  accent: '#ff1d9e',
  motion: 1,
  ambient: 0.6,
  leaks: 0.35,
  artBackdrop: false,
  border: BASE_BORDER,
  layout: 'flat',
  fisheye: 0,
  glowLook: 'album',
  harmony: 'source',
  glowA: '#ff7a4f',
  glowB: '#ff3d7a',
  rain: 0,
  snow: 0,
  dust: 0,
  grain: 0.12,
  vignette: 0.5,
  ambienceSound: false,
  codeZoom: false,
}

type StyleDefaults = Omit<Partial<StyleSettings>, 'border'> & { border?: Partial<BorderSettings> }
const d = (o: StyleDefaults): StyleSettings => ({ ...base, ...o, border: { ...BASE_BORDER, ...o.border } })

/** Tuned defaults per style. Every value is user-overridable and the override is kept per style. */
export const STYLE_DEFAULTS: Record<StyleId, StyleSettings> = {
  // phone UI
  reel: d({ font: 'instrumentsans', weight: 620, lines: 4, glow: 0.25, ambient: 0.12, leaks: 0, border: { colorSource: 'album', thickness: 3, animation: 'chase', speed: 0.8 } }),
  notify: d({ font: 'instrumentsans', weight: 600, lines: 3, glow: 0.2, ambient: 0.55, leaks: 0.2, artBackdrop: true, border: { animation: 'breathe', thickness: 2, opacity: 0.6 } }),
  lock: d({ font: 'instrumentsans', weight: 600, lines: 2, glow: 0.3, ambient: 0.5, leaks: 0.15, artBackdrop: true, rain: 0.3, border: { enabled: false } }),
  caredit: d({ font: 'instrumentsans', weight: 700, lines: 1, glow: 0, ambient: 0, leaks: 0, border: { animation: 'beat', thickness: 2, opacity: 0.6 } }),
  // paints its own duotone photo and grain, so the shell's ambient glow and leaks stay off
  scrawl: d({ font: 'marker', weight: 400, lines: 1, glow: 0, blur: 0, ambient: 0, leaks: 0, grain: 0, vignette: 0, border: { enabled: false } }),
  // its own graded cover and red frame: the shell's glow, leaks and border would fight it
  stretch: d({ font: 'archivo', weight: 800, lines: 1, glow: 0, blur: 0, ambient: 0, leaks: 0, grain: 0, vignette: 0, border: { enabled: false } }),
  drive: d({ font: 'instrumentsans', weight: 700, lines: 3, glow: 0.2, ambient: 0.3, leaks: 0, border: { animation: 'breathe', thickness: 2, opacity: 0.5 } }),
  pass: d({ font: 'instrumentsans', weight: 650, lines: 1, glow: 0.2, ambient: 0.55, leaks: 0.25, border: { animation: 'chase', thickness: 2, opacity: 0.6, speed: 0.6 } }),
  ladder: d({ font: 'archivo', weight: 800, lines: 1, glow: 0.35, blur: 0, ambient: 0, leaks: 0, border: { animation: 'chase', thickness: 3 } }),
  // art and layout
  karaoke: d({ font: 'bricolage', weight: 760, align: 'left', lines: 4, glow: 0.55, blur: 0.6, ambient: 0.75, leaks: 0.25, artBackdrop: true, border: { animation: 'breathe', thickness: 2, opacity: 0.6 } }),
  editorial: d({ font: 'fraunces', weight: 500, align: 'left', lines: 1, glow: 0, blur: 0, ambient: 0.35, leaks: 0.15, grain: 0.2, border: { enabled: false } }),
  kinetic: d({ font: 'archivo', weight: 850, lines: 1, glow: 0.35, ambient: 0.55, leaks: 0.5, motion: 1.1, grain: 0.25, border: { animation: 'beat', thickness: 4 } }),
  // the tubes are the only light: nothing else in the window may glow, the edge included
  neon: d({ font: 'unbounded', weight: 380, lines: 2, glow: 1, ambient: 0, leaks: 0, grain: 0, vignette: 0, border: { enabled: false, colorSource: 'album', animation: 'breathe', thickness: 3, opacity: 1 } }),
  aurora: d({ font: 'bricolage', weight: 500, lines: 2, glow: 0.45, ambient: 0.2, leaks: 0, vignette: 0.7, border: { animation: 'breathe', thickness: 2, opacity: 0.5 } }),
  constellation: d({ font: 'fraunces', weight: 500, lines: 8, glow: 0.6, ambient: 0.15, leaks: 0, artBackdrop: true, dust: 0.3, border: { enabled: false } }),
  branches: d({ font: 'fraunces', weight: 500, lines: 6, glow: 0.2, ambient: 0.4, leaks: 0.2, border: { animation: 'breathe', thickness: 3, opacity: 0.8 } }),
  typegarden: d({ font: 'playfair', weight: 520, lines: 1, glow: 0, ambient: 0, leaks: 0, grain: 0.06, vignette: 0.3, border: { enabled: false } }),
  code: d({ font: 'mono', weight: 450, align: 'left', lines: 12, glow: 0.15, ambient: 0.25, leaks: 0, grain: 0.05, border: { animation: 'none', thickness: 2, opacity: 0.4 } }),
  ascii: d({ font: 'geist', weight: 800, align: 'left', lines: 2, glow: 0, ambient: 0.25, leaks: 0, grain: 0.06, vignette: 0.5, border: { animation: 'none', thickness: 2, opacity: 0.4 } }),
  paint: d({ font: 'instrument', weight: 400, lines: 1, glow: 0, ambient: 0.4, leaks: 0.2, grain: 0.3, border: { enabled: false } }),
  particles: d({ font: 'archivo', weight: 800, lines: 1, glow: 0.5, ambient: 0.3, leaks: 0.15, border: { animation: 'beat', thickness: 2 } }),
  // 3D scenes
  depth: d({ font: 'bricolage', weight: 700, lines: 3, glow: 0.8, ambient: 0.4, leaks: 0.2, border: { animation: 'chase', thickness: 2, opacity: 0.7 } }),
  vinyl: d({ font: 'playfair', weight: 600, lines: 2, glow: 0.5, ambient: 0.2, leaks: 0.3, dust: 0.25, border: { enabled: false } }),
  // classics: the original web styles, kept as they were
  'classic-reel': d({ font: 'geist', weight: 620, lines: 4, glow: 0.25, ambient: 0.12, leaks: 0, border: { colorSource: 'custom', thickness: 3, animation: 'chase', speed: 0.8 } }),
  'classic-kinetic': d({ font: 'archivo', weight: 850, lines: 1, glow: 0.35, ambient: 0.55, leaks: 0.5, motion: 1.1, border: { animation: 'beat', thickness: 4 } }),
  'classic-depth': d({ font: 'bricolage', weight: 700, lines: 3, glow: 0.8, ambient: 0.4, leaks: 0.2, border: { animation: 'chase', thickness: 2, opacity: 0.7 } }),
  punch: d({ font: 'archivo', weight: 900, lines: 1, glow: 0.4, blur: 0, ambient: 0.5, leaks: 0.45, motion: 1.2, border: { animation: 'beat', thickness: 5 } }),
  // music players
  ipod: d({ font: 'instrumentsans', weight: 700, lines: 2, glow: 0, ambient: 0, leaks: 0, grain: 0.04, vignette: 0.15, border: { enabled: false } }),
  koi: d({ font: 'bricolage', weight: 600, lines: 2, glow: 0.4, ambient: 0.1, leaks: 0, border: { animation: 'breathe', thickness: 2, opacity: 0.45 } }),
}

export type ReducedMotionPref = 'system' | 'on' | 'off'

interface SettingsState {
  style: StyleId
  overrides: Partial<Record<StyleId, Partial<StyleSettings>>>
  reducedMotion: ReducedMotionPref
  autoHide: boolean
  /** the HibiQ logo animation when the app starts */
  startupIntro: boolean
  /** the startup film's own sound */
  introSound: boolean
  /** play a well-known transition or mashup between two mix songs when one exists (off by default) */
  autoTransitions: boolean
  /** blend each in-app song into the next like a DJ: leave after the last chorus, match speeds, crossfade */
  djMix: boolean
  /** how DJMIZ may change songs (core/djplan, MOVES) */
  mixMoves: Move[]
  /** time the change between songs in the Spotify or Apple Music app, by their volume and next button */
  djDesktop: boolean
  offsets: Record<string, number>
  /** per video: how far its intro pushes the lyrics (ms); 0 means the owner undid the shift */
  introShifts: Record<string, number>
  saved: { name: string; preset: Preset }[]
  favourites: StyleId[]
  picker: 'manual' | 'shuffle' | 'auto'
  lowPower: 'auto' | 'on' | 'off'
  /** show how lyrics in other scripts sound, in English letters (pronunciation, not a translation) */
  romanize: boolean
  /** songs in another language: the original, the original with its English meaning, or English alone */
  lyricLang: LyricLang
  /** bottom player: the slim bar, the circular porthole with the queue fanned around it, or the retro hi-fi deck */
  player: 'bar' | 'circle' | 'retro'
  /** optional city for the circle player's weather chip ('' = off) */
  weatherCity: string
  /** order the lyric lookups are tried in (see core/lyrics/order) */
  lyricSources: LyricSource[]
  setLyricSources: (o: LyricSource[]) => void
  toggleFavourite: (id: StyleId) => void
  savePreset: (name: string) => void
  deletePreset: (name: string) => void
  setStyle: (s: StyleId) => void
  update: (patch: Partial<StyleSettings>) => void
  updateBorder: (patch: Partial<BorderSettings>) => void
  resetStyle: () => void
  setGlobal: (p: Partial<Pick<SettingsState, 'reducedMotion' | 'autoHide' | 'startupIntro' | 'introSound' | 'autoTransitions' | 'djMix' | 'mixMoves' | 'djDesktop' | 'picker' | 'lowPower' | 'romanize' | 'lyricLang' | 'player' | 'weatherCity'>>) => void
  setOffset: (trackId: string, ms: number) => void
  setIntroShift: (trackId: string, ms: number) => void
  applyPreset: (p: Preset) => void
}

export interface Preset {
  app: 'hibiq'
  v: 1
  style: StyleId
  settings: Partial<StyleSettings>
}

export function effective(style: StyleId, overrides: SettingsState['overrides']): StyleSettings {
  const def = STYLE_DEFAULTS[style]
  const o = overrides[style] ?? {}
  return { ...def, ...o, border: { ...def.border, ...o.border } }
}

const LIMITS: Record<string, [number, number]> = { size: [0.5, 2], weight: [300, 900], lines: [1, 12], motion: [0.25, 2] }
const BORDER_LIMITS: Record<string, [number, number]> = { radius: [0, 80], camOffset: [-300, 300], camSize: [0.5, 2], thickness: [1, 12], speed: [0.25, 3] }
/** the choices a shared or saved look may name; anything else is dropped */
const CHOICES: Record<string, readonly string[]> = {
  align: ['left', 'center', 'right'], layout: ['flat', 'tilted'], font: Object.keys(FONTS),
  glowLook: [...Object.keys(HIBIQ_LOOKS), 'custom'], harmony: HARMONIES, accentSource: ['album', 'custom'],
  shape: ['auto', 'square', 'window', 'laptop', 'phone', 'custom'], camera: ['auto', 'on', 'off'], camPos: ['left', 'center', 'right'], colorSource: ['album', 'custom', 'rainbow'],
  animation: ['none', 'breathe', 'chase', 'beat', 'marquee'],
}
const HEX = /^#[0-9a-f]{3,8}$/i
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const numbers = (x: Record<string, unknown>) => Object.fromEntries(Object.entries(x).filter(([, v]) => Number.isFinite(v))) as Record<string, number>

const clampOffset = (ms: number) => Math.max(-2000, Math.min(2000, Math.round(ms)))

/** Each extra display window (?display=<id>) keeps its own look, so two screens can run two styles. */
function displaySuffix() {
  if (typeof location === 'undefined') return ''
  const d = new URLSearchParams(location.search).get('display')
  return d && /^\d+$/.test(d) ? `.display-${d}` : ''
}

/**
 * Nothing of HibiQ's was on this PC when the page opened: no saved look at all. Read before the store
 * below writes its first copy. The first-run welcome (src/ui/Welcome.tsx) is for these listeners only.
 */
export const FIRST_RUN = typeof localStorage !== 'undefined' && !displaySuffix() && localStorage.getItem('hibiq.settings') === null

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      style: 'reel',
      overrides: {},
      reducedMotion: 'system',
      autoHide: true,
      startupIntro: true,
      introSound: true,
      autoTransitions: false,
      djMix: true,
      mixMoves: START_MOVES,
      djDesktop: false,
      offsets: {},
      introShifts: {},
      saved: [],
      favourites: [],
      picker: 'manual',
      lowPower: 'auto',
      romanize: true,
      // the other two may send lines to a translation service, so nobody gets them without asking
      lyricLang: 'original',
      player: 'bar',
      weatherCity: '',
      lyricSources: [...DEFAULT_LYRIC_ORDER],
      setLyricSources: (o) => set({ lyricSources: normalizeOrder(o) }),
      toggleFavourite: (id) => {
        const f = get().favourites
        set({ favourites: f.includes(id) ? f.filter((x) => x !== id) : [...f, id] })
      },
      savePreset: (name) => {
        const n = name.trim().slice(0, 40) || `Preset ${get().saved.length + 1}`
        set({ saved: [...get().saved.filter((x) => x.name !== n), { name: n, preset: exportPreset() }] })
      },
      deletePreset: (name) => set({ saved: get().saved.filter((x) => x.name !== name) }),
      setStyle: (style) => { if (STYLE_IDS.includes(style)) set({ style }) },
      update: (patch) => {
        const { style, overrides } = get()
        set({ overrides: { ...overrides, [style]: { ...overrides[style], ...patch } } })
      },
      updateBorder: (patch) => {
        const { style, overrides } = get()
        const cur = effective(style, overrides).border
        set({ overrides: { ...overrides, [style]: { ...overrides[style], border: { ...cur, ...patch } } } })
      },
      resetStyle: () => {
        const { style, overrides } = get()
        const next = { ...overrides }
        delete next[style]
        set({ overrides: next })
      },
      setGlobal: (p) => set(p),
      setIntroShift: (trackId, ms) => set({ introShifts: { ...get().introShifts, [trackId]: Math.max(0, Math.min(150_000, Math.round(ms))) } }),
      setOffset: (trackId, ms) => {
        const offsets = { ...get().offsets }
        const v = clampOffset(ms)
        if (v === 0) delete offsets[trackId]
        else offsets[trackId] = v
        set({ offsets })
      },
      applyPreset: (preset) => {
        const p = retirePreset(preset)
        if (!STYLE_IDS.includes(p.style)) throw new Error('Unknown style in preset')
        set({ style: p.style, overrides: { ...get().overrides, [p.style]: sanitize(p.settings) } })
      },
    }),
    {
      name: `hibiq.settings${displaySuffix()}`,
      version: 7,
      storage: createJSONStorage(() => ({ getItem: (k) => localStorage.getItem(k), setItem: save, removeItem: (k) => localStorage.removeItem(k) })),
      // a style this version does not know (damaged settings, or a newer HibiQ's) gives way to the one you start with
      merge: (saved, now) => {
        // a value of the wrong kind (a damaged file) gives way to the one HibiQ starts with
        const kind = (x: unknown) => (Array.isArray(x) ? 'array' : x === null ? 'null' : typeof x)
        const fits = Object.entries(record(saved) ? saved : {}).filter(([k, v]) => kind(v) === kind(now[k as keyof SettingsState]))
        const st: SettingsState = { ...now, ...Object.fromEntries(fits) }
        return {
          ...st,
          style: STYLE_IDS.includes(st.style) ? st.style : now.style,
          overrides: Object.fromEntries(Object.entries(st.overrides).filter(([, v]) => record(v)).map(([k, v]) => [k, sanitize(v)])),
          offsets: numbers(st.offsets),
          introShifts: numbers(st.introShifts),
          saved: st.saved.filter((x) => typeof x?.name === 'string' && record(x.preset)),
          favourites: st.favourites.filter((x) => STYLE_IDS.includes(x)),
        }
      },
      migrate: (state, from) => {
        const st = state as Partial<SettingsState>
        if (from < 2 && st) {
          const o = { ...(st.overrides ?? {}) } as Record<string, Partial<StyleSettings>>
          for (const v of Object.values(o)) if (v && ['fraunces', 'instrument'].includes(v.font as string)) delete v.font
          st.overrides = o as SettingsState['overrides']
        }
        // 0.2.7: "only soft fades" became one of the moves to choose from; scratches and the like start off for everyone
        if (from < 7 && st) st.mixMoves = (st as { mixFeel?: string }).mixFeel === 'soft' ? ['fade'] : START_MOVES
        else if (st) st.mixMoves = movesOf(st.mixMoves)
        // 3.12: Boombox is gone; this also carries every older retirement
        return (from < 6 && st ? retireStyles(st) : st) as SettingsState
      }, partialize: ({ style, overrides, reducedMotion, autoHide, startupIntro, introSound, autoTransitions, djMix, mixMoves, djDesktop, offsets, introShifts, saved, favourites, picker, lowPower, romanize, lyricLang, player, weatherCity, lyricSources }) => ({ style, overrides, reducedMotion, autoHide, startupIntro, introSound, autoTransitions, djMix, mixMoves, djDesktop, offsets, introShifts, saved, favourites, picker, lowPower, romanize, lyricLang, player, weatherCity, lyricSources }) },
  ),
)

// lyric lookups read the order from core (no store import there); keep it in step
setLyricOrder(useSettings.getState().lyricSources)
useSettings.subscribe((st, prev) => st.lyricSources !== prev.lyricSources && setLyricOrder(st.lyricSources))

/** Effective settings for the active style; stable identity until style or overrides change. */
export function useStyleSettings() {
  const style = useSettings((s) => s.style)
  const overrides = useSettings((s) => s.overrides)
  return useMemo(() => effective(style, overrides), [style, overrides])
}


/** Keep only known keys with the right primitive types, so imported JSON can't inject junk. */
export function sanitize(input: unknown): Partial<StyleSettings> {
  if (!input || typeof input !== 'object') return {}
  const src = input as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(base)) {
    if (k === 'border') continue
    if (k in src && typeof src[k] === typeof v) out[k] = src[k]
  }
  if (record(src.border)) {
    const b: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(BASE_BORDER)) if (typeof src.border[k] === typeof v) b[k] = src.border[k]
    out.border = checked(b, BORDER_LIMITS)
  }
  return checked(out, LIMITS)
}

/** a shared look can't push a slider past its ends, put anything but a colour in a colour, or name a choice there is none of */
function checked(o: Record<string, unknown>, limits: Record<string, [number, number]>) {
  for (const [k, v] of Object.entries(o)) {
    const [lo, hi] = limits[k] ?? [0, 1]
    if (typeof v === 'number') { if (Number.isFinite(v)) o[k] = Math.max(lo, Math.min(hi, v)); else delete o[k] }
    else if (['textColor', 'accent', 'glowA', 'glowB', 'colorA', 'colorB'].includes(k)) { if (!(v === 'auto' && k === 'textColor') && !HEX.test(String(v))) delete o[k] }
    else if (CHOICES[k] && !CHOICES[k].includes(String(v))) delete o[k]
  }
  return o
}

export function exportPreset(): Preset {
  const { style, overrides } = useSettings.getState()
  return { app: 'hibiq', v: 1, style, settings: effective(style, overrides) }
}

/** the app's name in saved files and links; 'glow-lyrics' was its name before 3.19, and those still open */
export const OURS = new Set(['hibiq', 'glow-lyrics'])

export function parsePreset(json: string): Preset {
  const raw = JSON.parse(json)
  const p = raw && typeof raw === 'object' ? retirePreset(raw) : raw
  if (!OURS.has(p?.app as string) || !STYLE_IDS.includes(p.style)) throw new Error('Not a HibiQ preset')
  return { app: 'hibiq', v: 1, style: p.style, settings: sanitize(p.settings) }
}

const toB64Url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64Url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))

export function presetToUrl(p: Preset = exportPreset()) {
  return `${location.origin}/#s=${toB64Url(JSON.stringify(p))}`
}

/** Apply `#s=` from the URL once at boot, then clean the hash. */
export function consumeUrlPreset() {
  const m = /#s=([\w-]+)/.exec(location.hash)
  if (!m) return false
  try {
    useSettings.getState().applyPreset(parsePreset(fromB64Url(m[1])))
    return true
  } catch {
    return false
  } finally {
    history.replaceState(null, '', location.pathname)
  }
}

if (import.meta.env.DEV) (window as unknown as { __settings: typeof useSettings }).__settings = useSettings
