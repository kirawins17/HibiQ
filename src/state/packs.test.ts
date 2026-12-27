import { beforeEach, describe, expect, it, vi } from 'vitest'

const pack = (have: boolean, want = have) => ({ size: 2_500_000, left: have ? 0 : 1000, want, have })
type Glow = { packs?: unknown }
const load = async (packs?: object) => {
  vi.resetModules()
  ;(window as unknown as { hibiq?: Glow }).hibiq = packs ? { packs } : undefined
  return import('./packs')
}
describe('style packages', () => {
  beforeEach(() => void delete (window as unknown as { hibiq?: Glow }).hibiq)
  it('a build that carries every style has them all', async () => {
    const p = await load()
    expect(p.havePack('koi')).toBe(true)
    await expect(p.getPack('koi')).resolves.toBeUndefined()
  })
  it('downloads once however often it is asked, shows how far it is, then has it', async () => {
    let finish = () => {}
    let tell = (_: number) => {}
    const get = vi.fn((_: string, cb: (n: number) => void) => { tell = cb; return new Promise<void>((r) => { finish = r }) })
    const p = await load({ all: { koi: pack(false) }, get, drop: vi.fn(), on: () => () => {} })
    const a = p.getPack('koi'), b = p.getPack('koi')
    tell(250)
    expect(p.usePacks.getState().busy.koi).toBe(0.25)
    finish()
    await Promise.all([a, b])
    expect(get).toHaveBeenCalledTimes(1)
    expect(p.havePack('koi')).toBe(true)
    expect(p.usePacks.getState().busy).toEqual({})
  })
  it('a failed download says why and can be tried again', async () => {
    const get = vi.fn().mockRejectedValueOnce('the download arrived damaged').mockResolvedValueOnce(undefined)
    const p = await load({ all: { koi: pack(false) }, get, drop: vi.fn(), on: () => () => {} })
    await expect(p.getPack('koi')).rejects.toThrow('arrived damaged')
    expect(p.havePack('koi')).toBe(false)
    await p.getPack('koi')
    expect(p.havePack('koi')).toBe(true)
  })
  it('after an update fetches what was wanted, and nothing else', async () => {
    const get = vi.fn().mockResolvedValue(undefined)
    const p = await load({ all: { koi: pack(false, true), drive: pack(false), lock: pack(true) }, get, drop: vi.fn(), on: () => () => {} })
    await p.refreshPacks()
    expect(get.mock.calls.map((c) => c[0])).toEqual(['koi'])
  })
  it('sizes read plainly', async () => {
    const p = await load()
    expect([400, 12_000, 2_690_000, 30_530_000].map(p.megabytes)).toEqual(['1 KB', '12 KB', '2.7 MB', '31 MB'])
  })
})
