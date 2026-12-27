import { handleStore } from './handleStore'
/**
 * The owner's easter egg media: edits and GIFs in a folder they pick, the same way Car edit loads its
 * own clips (src/styles/caredit/localClips.ts): the browser keeps the folder handle in IndexedDB,
 * never a copy of the files. HibiQ ships with none.
 *
 *   beat-it.gif             the glove (a GIF or a short video)
 *   tokyo-drift.mp4         one or more edits: tokyo-drift-1.mp4, tokyo-drift-2.mp4 and so on
 *   beat-it.txt             optional: the credit line, next to the file with the same name
 */
export type EggKey = 'beat-it' | 'tokyo-drift'
export interface EggFile { url: string; kind: 'video' | 'image'; name: string; credit: string }

const VIDEO = /\.(mp4|m4v|webm|mov|mkv)$/i
const IMAGE = /\.(gif|apng|webp|png|jpe?g)$/i
const MAX_FILES = 8

const stemOf = (name: string) => name.replace(/\.[^.]+$/, '')
/** "Tokyo Drift 2.MP4" to "tokyo-drift-2" */
export const keyOf = (name: string) => stemOf(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const matchesKey = (name: string, key: EggKey) => {
  const k = keyOf(name)
  return k === key || k.startsWith(key + '-')
}
/** the media files for one egg, in name order (pure, tested) */
export function pickFiles(names: string[], key: EggKey): string[] {
  return names.filter((n) => (VIDEO.test(n) || IMAGE.test(n)) && matchesKey(n, key)).sort((a, b) => keyOf(a).localeCompare(keyOf(b), undefined, { numeric: true })).slice(0, MAX_FILES)
}
/** the credit line: the first line of the .txt next to the file, else the file's own words */
export function creditFrom(text: string | undefined, name: string): string {
  const line = text?.split(/\r?\n/).map((l) => l.trim()).find(Boolean)
  return (line ?? stemOf(name).replace(/[-_]+/g, ' ')).slice(0, 120)
}

type DirHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>
  queryPermission(o: { mode: 'read' }): Promise<PermissionState>
  requestPermission(o: { mode: 'read' }): Promise<PermissionState>
}

const idb = handleStore('hibiq-eggs', 'glow-lyrics-eggs')
const saved = () => idb<DirHandle | undefined>('readonly', (s) => s.get('dir') as IDBRequest<DirHandle | undefined>).catch(() => undefined)

export const eggFolderSupported = () => typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'

/** the files for one egg, as object URLs (call `release` when done); empty when there is no folder or file */
export async function loadEggFiles(key: EggKey): Promise<EggFile[]> {
  if (!eggFolderSupported()) return []
  try {
    const dir = await saved()
    if (!dir || (await dir.queryPermission({ mode: 'read' })) !== 'granted') return []
    const handles = new Map<string, FileSystemFileHandle>()
    for await (const h of dir.values()) if (h.kind === 'file') handles.set(h.name, h as FileSystemFileHandle)
    const out: EggFile[] = []
    for (const name of pickFiles([...handles.keys()], key)) {
      const file = await handles.get(name)!.getFile()
      const txt = handles.get(stemOf(name) + '.txt')
      const credit = creditFrom(txt ? await (await txt.getFile()).text() : undefined, name)
      out.push({ url: URL.createObjectURL(file), kind: VIDEO.test(name) ? 'video' : 'image', name, credit })
    }
    return out
  } catch {
    return []
  }
}
export const release = (files: EggFile[]) => files.forEach((f) => URL.revokeObjectURL(f.url))

/** pick the folder (needs a click); an earlier folder only needs its permission asked again */
export async function chooseEggFolder(): Promise<boolean> {
  if (!eggFolderSupported()) return false
  const old = await saved()
  // a folder that only lost its permission is asked again; one that is allowed but empty means pick another
  if (old && (await old.queryPermission({ mode: 'read' }).catch(() => 'denied')) !== 'granted' && (await old.requestPermission({ mode: 'read' }).catch(() => 'denied')) === 'granted') return true
  const dir = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker({ id: 'glow-eggs', mode: 'read' }).catch(() => null)
  if (!dir) return false
  await idb('readwrite', (s) => s.put(dir, 'dir')).catch(() => {})
  return true
}
