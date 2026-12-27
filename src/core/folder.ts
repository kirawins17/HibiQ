import { handleStore } from './handleStore'
import { create } from 'zustand'

/**
 * A folder of the listener's own files. HibiQ ships with none: they pick a folder, the browser keeps
 * its handle in IndexedDB (never a copy of the files), and it is read again at the next start.
 */
type DirHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>
  queryPermission(o: { mode: 'read' }): Promise<PermissionState>
  requestPermission(o: { mode: 'read' }): Promise<PermissionState>
}

const idb = handleStore('hibiq-clips', 'glow-lyrics-clips')

export interface Folder {
  supported: boolean
  files: File[]
  folder: string | null
  /** the browser wants to be asked again before it reads the folder */
  needsOk: boolean
  pick: () => Promise<void>
  reconnect: () => Promise<void>
  forget: () => Promise<void>
  /** read the remembered folder; safe to call again */
  load: () => Promise<void>
}

/** `key` names it in IndexedDB, `id` is the picker's memory of where it last was; `deep` reads the folders inside it too */
export function createFolder(key: string, id: string, kinds: RegExp, { max = 300, deep = false } = {}) {
  const list = async (dir: DirHandle) => {
    const out: File[] = []
    const walk = async (d: DirHandle) => {
      for await (const h of d.values()) {
        if (out.length >= max) return
        if (h.kind === 'file' && kinds.test(h.name)) out.push(await (h as FileSystemFileHandle).getFile())
        else if (deep && h.kind === 'directory') await walk(h as DirHandle)
      }
    }
    await walk(dir)
    return out
  }
  const shell = typeof window !== 'undefined' && !deep ? window.hibiq : undefined
  if (shell?.folderPick) return shellFolder(shell, id, kinds, max)
  const saved = () => idb<DirHandle | undefined>('readonly', (s) => s.get(key) as IDBRequest<DirHandle | undefined>).catch(() => undefined)
  let loading: Promise<void> | null = null
  return create<Folder>((set, get) => ({
    supported: typeof (globalThis as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function',
    files: [],
    folder: null,
    needsOk: false,
    load: () => (loading ??= (async () => {
      if (!get().supported) return
      const dir = await saved()
      if (!dir) return
      set({ folder: dir.name })
      if ((await dir.queryPermission({ mode: 'read' })) === 'granted') set({ files: await list(dir) })
      else set({ needsOk: true })
    })().catch(() => {})),
    pick: async () => {
      const dir = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker({ id, mode: 'read' }).catch(() => null)
      if (!dir) return
      await idb('readwrite', (s) => s.put(dir, key)).catch(() => {})
      set({ folder: dir.name, needsOk: false, files: await list(dir) })
    },
    reconnect: async () => {
      const dir = await saved()
      if (!dir) return get().pick()
      if ((await dir.requestPermission({ mode: 'read' })) !== 'granted') return
      set({ needsOk: false, files: await list(dir) })
    },
    forget: async () => {
      await idb('readwrite', (s) => s.delete(key)).catch(() => {})
      set({ folder: null, files: [], needsOk: false })
    },
  }))
}

/** what a page may hold at once when the shell reads the files for it */
const HOLD = 600e6
/** a page without a folder picker (a Mac's): the shell picks, remembers and reads. The files are read whole, so no more than HOLD */
function shellFolder(shell: NonNullable<Window['hibiq']>, id: string, kinds: RegExp, max: number) {
  const read = async () => {
    const l = await shell.folderList!(id)
    if (!l) return null
    const files: File[] = []
    let held = 0
    for (const f of l.files.filter((x) => !/[\\/]/.test(x.path) && kinds.test(x.path)).slice(0, max)) {
      if ((held += f.size) > HOLD) break
      const b = await shell.folderRead!(id, f.path).catch(() => null)
      if (b) files.push(new File([b], f.path, { lastModified: f.at }))
    }
    return { folder: l.name, files }
  }
  let loading: Promise<void> | null = null
  return create<Folder>((set, get) => ({
    supported: true,
    files: [],
    folder: null,
    needsOk: false,
    load: () => (loading ??= read().then((r) => { if (r) set(r) }, () => {})),
    pick: async () => {
      if (!(await shell.folderPick!(id))) return
      const r = await read()
      if (r) set(r)
    },
    reconnect: () => get().pick(),
    forget: async () => {
      shell.folderForget!(id)
      set({ folder: null, files: [], needsOk: false })
    },
  }))
}
