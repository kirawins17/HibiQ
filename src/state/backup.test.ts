import { beforeEach, describe, expect, it } from 'vitest'
import { BACKUP_SCHEMA, buildBackup, importBackup, mergeBackup, parseBackup } from './backup'
import { exportPreset, useSettings } from './settings'

const initial = useSettings.getState()
beforeEach(() => useSettings.setState(initial, true))

describe('settings backup', () => {
  it('round-trips settings, presets and shell prefs, with a version', () => {
    const st = useSettings.getState()
    st.setStyle('neon')
    st.update({ glow: 0.7 })
    st.savePreset('Night')
    st.setOffset('t1', 250)
    st.setLyricSources(['title', 'match', 'edit'])
    const b = buildBackup(useSettings.getState(), { hotkeys: false, mini: { size: 'large', opacity: 0.6, snap: false } })
    expect(b.schema).toBe(BACKUP_SCHEMA)
    const p = parseBackup(JSON.stringify(b))
    expect(p.settings.style).toBe('neon')
    expect(p.settings.overrides?.neon?.glow).toBe(0.7)
    expect(p.settings.saved?.[0].name).toBe('Night')
    expect(p.settings.offsets).toEqual({ t1: 250 })
    expect(p.settings.lyricSources).toEqual(['title', 'match', 'edit'])
    expect(p.shell).toEqual({ hotkeys: false, mini: { size: 'large', opacity: 0.6, snap: false } })
  })

  it('never writes or reads secrets and unknown fields', () => {
    const b = buildBackup()
    expect(JSON.stringify(b)).not.toMatch(/key|token|secret/i)
    const evil = { ...b, settings: { ...b.settings, youtubeKey: 'AIza-secret', spotifyTokens: { a: 1 }, overrides: { neon: { glow: 9, evil: 'x', accent: 'javascript:x' } } } }
    const p = parseBackup(JSON.stringify(evil))
    expect(JSON.stringify(p)).not.toMatch(/AIza|spotifyTokens|evil|javascript/)
    expect(p.settings.overrides?.neon?.glow).toBe(1) // clamped
  })

  it('rejects bad files with clear messages', () => {
    expect(() => parseBackup('{oops')).toThrow('not valid JSON')
    expect(() => parseBackup('{"app":"other"}')).toThrow('not a HibiQ settings file')
    expect(() => parseBackup(JSON.stringify(exportPreset()))).toThrow('one preset')
    expect(() => parseBackup('{"app":"glow-lyrics","kind":"settings","schema":99,"settings":{}}')).toThrow('newer HibiQ')
    expect(() => parseBackup('{"app":"glow-lyrics","kind":"settings","settings":{}}')).toThrow('no version')
    expect(() => parseBackup('{"app":"glow-lyrics","kind":"settings","schema":1,"settings":{"style":"nope","player":7}}')).toThrow('nothing HibiQ can use')
  })

  it('drops invalid values but keeps the valid ones', () => {
    const p = parseBackup(JSON.stringify({ app: 'glow-lyrics', kind: 'settings', schema: 1, settings: {
      style: 'koi', player: 'triangle', favourites: ['koi', 'nope', 'koi'], offsets: { a: 99999, b: 'x', c: 0 },
      saved: [{ name: 'ok', preset: { app: 'glow-lyrics', v: 1, style: 'koi', settings: {} } }, { name: 'bad', preset: { style: 'x' } }],
      lyricSources: ['title', 'bogus'],
    } }))
    expect(p.settings).toMatchObject({ style: 'koi', favourites: ['koi'], offsets: { a: 2000 }, lyricSources: ['title', 'match', 'edit'] })
    expect(p.settings.player).toBeUndefined()
    expect(p.settings.saved?.map((x) => x.name)).toEqual(['ok'])
  })

  it('merges: imported wins, local-only entries stay', () => {
    const st = useSettings.getState()
    st.setOffset('local', 100)
    st.setOffset('both', 100)
    st.savePreset('Mine')
    st.toggleFavourite('reel')
    const next = mergeBackup(useSettings.getState(), { offsets: { both: -300, fresh: 40 }, favourites: ['koi'], saved: [{ name: 'Theirs', preset: exportPreset() }] })
    expect(next.offsets).toEqual({ local: 100, both: -300, fresh: 40 })
    expect(next.favourites).toEqual(['reel', 'koi'])
    expect(next.saved?.map((x) => x.name)).toEqual(['Mine', 'Theirs'])
    const r = importBackup(JSON.stringify(buildBackup({ ...useSettings.getState(), style: 'vinyl' })))
    expect(r.summary).toMatch(/Settings imported/)
    expect(useSettings.getState().style).toBe('vinyl')
  })
})
