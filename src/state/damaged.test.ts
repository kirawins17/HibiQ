import { beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'hibiq.settings'
const boot = async (state: unknown) => {
  localStorage.setItem(KEY, JSON.stringify({ state, version: 7 }))
  vi.resetModules()
  return import('./settings')
}
beforeEach(() => localStorage.clear())

describe('damaged saved settings never stop a start', () => {
  it('wrong kinds give way to the defaults, one by one', async () => {
    const m = await boot({ style: 'karaoke', overrides: null, favourites: null, saved: null, offsets: null, introShifts: 'x', player: 4, lyricSources: null, autoHide: false })
    const st = m.useSettings.getState()
    expect(st).toMatchObject({ style: 'karaoke', overrides: {}, favourites: [], saved: [], offsets: {}, introShifts: {}, player: 'bar', autoHide: false })
    expect(st.lyricSources.length).toBeGreaterThan(0)
  })
  it('bad entries inside go and good ones stay', async () => {
    const m = await boot({ style: 'karaoke', saved: [{ name: 'half' }, null, { name: 'ok', preset: { style: 'karaoke', settings: {} } }], favourites: ['karaoke', 'nope', 3], offsets: { a: 5, b: 'x' }, overrides: { karaoke: { size: 1.4, glowLook: 'from-the-future', font: 'nope', border: { shape: 'blob', thickness: 900, radius: 20 } }, reel: null } })
    const st = m.useSettings.getState()
    expect(st.saved.map((x) => x.name)).toEqual(['ok'])
    expect(st.favourites).toEqual(['karaoke'])
    expect(st.offsets).toEqual({ a: 5 })
    expect(st.overrides).toEqual({ karaoke: { size: 1.4, border: { thickness: 12, radius: 20 } } })
  })
  it('every look HibiQ can make comes through a save unchanged', async () => {
    const m = await boot({ style: 'karaoke' })
    for (const id of m.STYLE_IDS) { const look = m.effective(id, {}); expect(m.sanitize(look)).toEqual(look) }
  })
  it('a full storage is said once and nothing throws', async () => {
    const m = await boot({ style: 'karaoke' })
    const { useToast } = await import('./toast')
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    expect(() => m.useSettings.getState().setStyle('reel')).not.toThrow()
    full.mockRestore()
    expect(m.useSettings.getState().style).toBe('reel')
    expect(useToast.getState().toast?.text).toContain('no room left')
  })
  it('the backup file holds every setting the store saves', async () => {
    const m = await boot({ style: 'karaoke', djMix: false, introShifts: { s: 1200 }, mixMoves: ['fade'] })
    const { buildBackup, parseBackup } = await import('./backup')
    const st = m.useSettings.getState()
    const saved = Object.keys((m.useSettings.persist.getOptions().partialize!(st)) as object).sort()
    const file = buildBackup(st)
    expect(Object.keys(file.settings).sort()).toEqual(saved)
    expect(parseBackup(JSON.stringify(file)).settings).toEqual(JSON.parse(JSON.stringify(file.settings)))
  })
})
