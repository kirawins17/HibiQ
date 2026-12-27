import { create } from 'zustand'

/**
 * Style packages. A build may leave styles out of the exe (tools/packs.mjs); the shell downloads, checks
 * and serves them (src-tauri/src/packs.rs), and this is what the page knows about them. In a build that
 * carries every style, and in the browser, the list is empty and every style is simply there.
 *
 * Nothing may ask for a package's files before it is here: the shell answers a missing file with the
 * app's own page, not with an error. So every way to a style goes through `havePack` or `getPack`.
 */
export interface Pack {
  /** bytes in all, and how many are not here yet */
  size: number
  left: number
  /** the listener asked for it once: after an update it is fetched again by itself */
  want: boolean
  have: boolean
}
interface Shelf {
  all: Record<string, Pack>
  get(id: string, cb: (bytes: number) => void): Promise<void>
  drop(id: string): Promise<void>
  on(cb: (all: Record<string, Pack>) => void): () => void
}
const shelf = () => (typeof window === 'undefined' ? undefined : (window.hibiq as { packs?: Shelf } | undefined)?.packs)

interface PacksState {
  all: Record<string, Pack>
  /** downloads under way: the share that is in, 0 to 1 */
  busy: Record<string, number>
}
export const usePacks = create<PacksState>(() => ({ all: shelf()?.all ?? {}, busy: {} }))
shelf()?.on((all) => usePacks.setState({ all }))

export const havePack = (id: string) => usePacks.getState().all[id]?.have ?? true

export const megabytes = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`)

const going = new Map<string, Promise<void>>()
/** fetch a package, unless it is here; asking twice waits for the same download */
export function getPack(id: string): Promise<void> {
  const s = shelf()
  if (!s || havePack(id)) return Promise.resolve()
  const was = going.get(id)
  if (was) return was
  const set = (k: number | null) => usePacks.setState(({ busy: { [id]: _, ...rest } }) => ({ busy: k === null ? rest : { ...rest, [id]: k } }))
  const left = Math.max(1, usePacks.getState().all[id].left)
  set(0)
  const p = s
    .get(id, (n) => set(Math.min(1, n / left)))
    .then(() => usePacks.setState(({ all }) => ({ all: { ...all, [id]: { ...all[id], left: 0, want: true, have: true } } })))
    .catch((e) => { throw new Error(typeof e === 'string' ? e : 'the download did not get through') })
    .finally(() => { going.delete(id); set(null) })
  going.set(id, p)
  return p
}
export const dropPack = (id: string) => shelf()?.drop(id)

/** after an update: what the listener had is fetched again, one at a time and without a word */
export async function refreshPacks() {
  for (const [id, p] of Object.entries(usePacks.getState().all)) if (p.want && !p.have) await getPack(id).catch(() => {})
}
