import { beforeEach, describe, expect, it } from 'vitest'
import { STYLES, styleById } from '@/styles'
import { buildBackup, importBackup } from './backup'
import { RETIRED } from './retired'
import { STYLE_IDS, consumeUrlPreset, effective, parsePreset, useSettings } from './settings'

const KEY = 'hibiq.settings'
const initial = useSettings.getState()
beforeEach(() => {
  localStorage.clear()
  useSettings.setState(initial, true)
})
const preset = { app: 'glow-lyrics', v: 1, style: 'boombox', settings: { font: 'mono', glow: 0.9 } }

describe('a saved choice of a removed style', () => {
  it('points every retired id at a style that exists', () => {
    for (const [old, now] of Object.entries(RETIRED)) {
      expect(STYLE_IDS as readonly string[]).not.toContain(old)
      expect(STYLES.some((s) => s.id === now), `${old} -> ${now}`).toBe(true)
    }
  })
  it('Boombox in the settings on this PC becomes Click Wheel, with its own look', async () => {
    localStorage.setItem(KEY, JSON.stringify({ version: 5, state: {
      style: 'boombox', favourites: ['koi', 'boombox', 'ipod'], overrides: { boombox: { glow: 0.9 }, neon: { glow: 0.4 } },
      saved: [{ name: 'Tape', preset }, { name: 'Pond', preset: { ...preset, style: 'koi' } }],
    } }))
    await useSettings.persist.rehydrate()
    const st = useSettings.getState()
    expect(st.style).toBe('ipod')
    expect(styleById(st.style).name).toBe('Click Wheel')
    expect(st.favourites).toEqual(['koi', 'ipod'])
    expect(st.overrides).toEqual({ neon: { glow: 0.4 } })
    expect(st.saved.map((x) => [x.name, x.preset.style])).toEqual([['Tape', 'ipod'], ['Pond', 'koi']])
    expect(st.saved[1].preset.settings.glow).toBe(0.9)
    expect(effective(st.style, st.overrides).font).toBe('instrumentsans')
  })
  it('older retirements still land where they did', async () => {
    for (const [old, now] of [['ship', 'koi'], ['scroll', 'karaoke'], ['classic-editorial', 'editorial'], ['maps', 'drive']]) {
      localStorage.setItem(KEY, JSON.stringify({ version: 2, state: { style: old } }))
      await useSettings.persist.rehydrate()
      expect(useSettings.getState().style).toBe(now)
    }
  })
  it('a style nobody knows does not stop the app: the current one stays', async () => {
    useSettings.setState({ style: 'karaoke' })
    localStorage.setItem(KEY, JSON.stringify({ version: 7, state: { style: 'from-the-future', reducedMotion: 'on' } }))
    await useSettings.persist.rehydrate()
    expect(useSettings.getState()).toMatchObject({ style: 'karaoke', reducedMotion: 'on' })
  })
  it('a shared preset and a share link open the successor', () => {
    expect(parsePreset(JSON.stringify(preset))).toMatchObject({ style: 'ipod', settings: {} })
    history.replaceState(null, '', '/#s=' + btoa(JSON.stringify(preset)).replace(/=+$/, ''))
    expect(consumeUrlPreset()).toBe(true)
    expect(useSettings.getState().style).toBe('ipod')
    useSettings.getState().applyPreset({ ...preset } as never)
    expect(useSettings.getState().style).toBe('ipod')
  })
  it('a backup keeps its presets and stars', () => {
    const b = buildBackup()
    importBackup(JSON.stringify({ ...b, settings: { style: 'boombox', favourites: ['boombox', 'koi'], overrides: { boombox: { glow: 1 } }, saved: [{ name: 'Tape', preset }] } }))
    const st = useSettings.getState()
    expect([st.style, st.favourites, st.overrides, st.saved[0].preset.style]).toEqual(['ipod', ['ipod', 'koi'], {}, 'ipod'])
  })
})
