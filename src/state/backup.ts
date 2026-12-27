import { LYRIC_LANGS } from '@/core/lyrics/english'
import { normalizeOrder } from '@/core/lyrics/order'
import { movesOf } from '@/core/djplan'
import type { MiniPrefs } from '@/core/shellPrefs'
import { retireStyles } from './retired'
import { OURS, STYLE_IDS, parsePreset, sanitize, useSettings, type Preset, type StyleId, type StyleSettings } from './settings'

/**
 * One-file backup of every setting and saved preset ("Export settings"). Versioned; the reader
 * accepts this version and older ones and keeps only fields it knows and can check, so nothing
 * else (API keys, tokens, junk) can come in. Keys and sign-ins are never written: they are not
 * in the settings store, and only the fields below are copied out.
 */
export const BACKUP_SCHEMA = 1

type Settings = ReturnType<typeof useSettings.getState>
const FLAGS = ['autoHide', 'romanize', 'startupIntro', 'introSound', 'autoTransitions', 'djMix', 'djDesktop'] as const
const GLOBALS = [...FLAGS, 'mixMoves', 'style', 'reducedMotion', 'picker', 'lowPower', 'lyricLang', 'player', 'weatherCity'] as const
type GlobalKey = (typeof GLOBALS)[number]

export interface BackupSettings extends Partial<Pick<Settings, GlobalKey>> {
  overrides?: Partial<Record<StyleId, Partial<StyleSettings>>>
  offsets?: Record<string, number>
  introShifts?: Record<string, number>
  saved?: { name: string; preset: Preset }[]
  favourites?: StyleId[]
  lyricSources?: Settings['lyricSources']
}
export interface ShellBackup { hotkeys?: boolean; mini?: Partial<MiniPrefs> }
export interface Backup {
  app: 'hibiq'
  kind: 'settings'
  schema: number
  exported: string
  settings: BackupSettings
  shell?: ShellBackup
}

export function buildBackup(st: Settings = useSettings.getState(), shell?: ShellBackup | null, now = new Date()): Backup {
  const settings: BackupSettings = {
    ...(Object.fromEntries(GLOBALS.map((k) => [k, st[k]])) as Pick<Settings, GlobalKey>),
    overrides: st.overrides, offsets: st.offsets, introShifts: st.introShifts, saved: st.saved, favourites: st.favourites, lyricSources: st.lyricSources,
  }
  const out: Backup = { app: 'hibiq', kind: 'settings', schema: BACKUP_SCHEMA, exported: now.toISOString(), settings }
  if (shell) out.shell = { hotkeys: shell.hotkeys, mini: shell.mini }
  return out
}

const isStyle = (x: unknown): x is StyleId => typeof x === 'string' && (STYLE_IDS as readonly string[]).includes(x)
const oneOf = <T extends string>(x: unknown, opts: readonly T[]): T | undefined => (typeof x === 'string' && (opts as readonly string[]).includes(x) ? (x as T) : undefined)
const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null)

export class BackupError extends Error {}

/** Parse and check a backup file. Throws BackupError with a message fit to show the user. */
export function parseBackup(text: string): Backup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError('That file is not valid JSON.')
  }
  const r = obj(raw)
  if (!r || !OURS.has(r.app as string)) throw new BackupError('That is not a HibiQ settings file.')
  // a single shared look (Export JSON in Presets) is not a full backup
  if (r.kind !== 'settings' && 'style' in r && 'settings' in r && !('schema' in r)) throw new BackupError('That file is one preset. Use Import preset instead.')
  if (r.kind !== 'settings') throw new BackupError('That is not a HibiQ settings file.')
  if (typeof r.schema !== 'number' || !Number.isInteger(r.schema) || r.schema < 1) throw new BackupError('That settings file has no version.')
  if (r.schema > BACKUP_SCHEMA) throw new BackupError('That file is from a newer HibiQ. Update HibiQ, then import it.')
  const read = obj(r.settings)
  const s = read && obj(retireStyles(read))
  if (!s) throw new BackupError('That settings file is empty.')

  const out: BackupSettings = {}
  if (isStyle(s.style)) out.style = s.style
  const rm = oneOf(s.reducedMotion, ['system', 'on', 'off'] as const)
  if (rm) out.reducedMotion = rm
  const pk = oneOf(s.picker, ['manual', 'shuffle', 'auto'] as const)
  if (pk) out.picker = pk
  const lp = oneOf(s.lowPower, ['auto', 'on', 'off'] as const)
  if (lp) out.lowPower = lp
  const pl = oneOf(s.player, ['bar', 'circle', 'retro'] as const)
  if (pl) out.player = pl
  const ll = oneOf(s.lyricLang, LYRIC_LANGS)
  if (ll) out.lyricLang = ll
  if (Array.isArray(s.mixMoves)) out.mixMoves = movesOf(s.mixMoves)
  for (const k of FLAGS) if (typeof s[k] === 'boolean') out[k] = s[k] as boolean
  if (typeof s.weatherCity === 'string') out.weatherCity = s.weatherCity.trim().slice(0, 60)

  const ov = obj(s.overrides)
  if (ov) {
    out.overrides = {}
    for (const [id, v] of Object.entries(ov)) if (isStyle(id) && obj(v)) out.overrides[id] = sanitize(v)
  }
  const shifts = obj(s.introShifts)
  if (shifts) out.introShifts = Object.fromEntries(Object.entries(shifts).slice(0, 20_000).filter((x): x is [string, number] => x[0].length <= 300 && Number.isFinite(x[1])).map(([id, v]) => [id, Math.max(0, Math.min(150_000, Math.round(v)))]))
  const off = obj(s.offsets)
  if (off) {
    out.offsets = {}
    for (const [id, v] of Object.entries(off).slice(0, 20_000)) {
      if (id.length <= 300 && typeof v === 'number' && Number.isFinite(v) && v !== 0) out.offsets[id] = Math.max(-2000, Math.min(2000, Math.round(v)))
    }
  }
  if (Array.isArray(s.saved)) {
    out.saved = []
    for (const p of s.saved.slice(0, 200)) {
      const o = obj(p)
      if (!o || typeof o.name !== 'string' || !o.name.trim()) continue
      try {
        out.saved.push({ name: o.name.trim().slice(0, 40), preset: parsePreset(JSON.stringify(o.preset)) })
      } catch {
        /* a broken preset is skipped, the rest still come in */
      }
    }
  }
  if (Array.isArray(s.favourites)) out.favourites = [...new Set(s.favourites.filter(isStyle))]
  if (Array.isArray(s.lyricSources)) out.lyricSources = normalizeOrder(s.lyricSources)

  const backup: Backup = { app: 'hibiq', kind: 'settings', schema: r.schema, exported: typeof r.exported === 'string' ? r.exported : '', settings: out }
  const sh = obj(r.shell)
  if (sh) {
    const shell: ShellBackup = {}
    if (typeof sh.hotkeys === 'boolean') shell.hotkeys = sh.hotkeys
    const m = obj(sh.mini)
    if (m) {
      const mini: Partial<MiniPrefs> = {}
      const size = oneOf(m.size, ['small', 'medium', 'large'] as const)
      if (size) mini.size = size
      if (typeof m.opacity === 'number' && Number.isFinite(m.opacity)) mini.opacity = Math.max(0.3, Math.min(1, m.opacity))
      if (typeof m.snap === 'boolean') mini.snap = m.snap
      shell.mini = mini
    }
    backup.shell = shell
  }
  if (!Object.keys(out).length && !backup.shell) throw new BackupError('That settings file has nothing HibiQ can use.')
  return backup
}

/**
 * Merge a checked backup into the current settings: imported values win; per-style looks, offsets
 * and saved presets are merged by key, so anything only on this PC stays.
 */
export function mergeBackup(cur: Settings, b: BackupSettings): Partial<Settings> {
  const next: Partial<Settings> = {}
  for (const k of GLOBALS) if (b[k] !== undefined) (next as Record<string, unknown>)[k] = b[k]
  if (b.overrides) next.overrides = { ...cur.overrides, ...b.overrides }
  if (b.offsets) next.offsets = { ...cur.offsets, ...b.offsets }
  if (b.introShifts) next.introShifts = { ...cur.introShifts, ...b.introShifts }
  if (b.saved) {
    const names = new Set(b.saved.map((p) => p.name))
    next.saved = [...cur.saved.filter((p) => !names.has(p.name)), ...b.saved]
  }
  if (b.favourites) next.favourites = [...new Set([...cur.favourites, ...b.favourites])]
  if (b.lyricSources) next.lyricSources = b.lyricSources
  return next
}

/** Apply a backup file's text; returns a short summary. Throws BackupError on a bad file. */
export function importBackup(text: string): { backup: Backup; summary: string } {
  const backup = parseBackup(text)
  const st = useSettings.getState()
  useSettings.setState(mergeBackup(st, backup.settings))
  const n = backup.settings.saved?.length ?? 0
  return { backup, summary: n ? `Settings imported with ${n} preset${n === 1 ? '' : 's'}` : 'Settings imported' }
}

/** "hibiq-settings-2026-12-11.json" */
export const backupFileName = (now = new Date()) => `hibiq-settings-${now.toISOString().slice(0, 10)}.json`
