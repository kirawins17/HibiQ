/**
 * One remembered folder handle per small IndexedDB store. `was` is the store's name before 3.19: what it
 * holds is brought over the first time the new one is made, so a chosen folder stays chosen.
 */
const open = (name: string, make: boolean) => new Promise<{ db: IDBDatabase; fresh: boolean }>((res, rej) => {
  let fresh = false
  const r = indexedDB.open(name, 1)
  r.onupgradeneeded = () => {
    fresh = true
    if (make) r.result.createObjectStore('h')
    else r.transaction?.abort() // only looking: do not leave an empty store behind
  }
  r.onsuccess = () => res({ db: r.result, fresh })
  r.onerror = () => rej(r.error)
})
const ask = <T,>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((res, rej) => {
  const q = fn(db.transaction('h', mode).objectStore('h'))
  q.onsuccess = () => res(q.result)
  q.onerror = () => rej(q.error)
})

export function handleStore(name: string, was: string) {
  let ready: Promise<IDBDatabase> | null = null
  const db = () => (ready ??= (async () => {
    const now = await open(name, true)
    if (now.fresh) {
      const old = await open(was, false).catch(() => null)
      if (old) {
        const [keys, vals] = [await ask(old.db, 'readonly', (s) => s.getAllKeys()), await ask(old.db, 'readonly', (s) => s.getAll())]
        for (let i = 0; i < keys.length; i++) await ask(now.db, 'readwrite', (s) => s.put(vals[i], keys[i]))
        old.db.close()
        indexedDB.deleteDatabase(was)
      }
    }
    return now.db
  })().catch((e: unknown) => { ready = null; throw e }))
  return async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => ask(await db(), mode, fn)
}
