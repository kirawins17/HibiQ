import { useEffect, useState } from 'react'

/* Desktop-shell preferences that live in the main process (they must work before any page loads):
   system-wide shortcuts and the mini window. Plus saving and opening files through the shell. */

export type MiniSize = 'small' | 'medium' | 'large'
export interface MiniPrefs { size: MiniSize; opacity: number; snap: boolean }
interface HotkeyStatus { id: string; label: string; accel: string; ok: boolean }
export interface ShellPrefs { hotkeys: boolean; mini: MiniPrefs; miniPinned?: boolean; hotkeyList: HotkeyStatus[] }
type SaveResult = { ok: boolean; name?: string; canceled?: boolean; error?: string }
type OpenResult = { ok: boolean; text?: string; canceled?: boolean; error?: string }

interface ShellExtra {
  shellPrefs?(): Promise<ShellPrefs | null>
  setShellPrefs?(p: { hotkeys?: boolean; mini?: Partial<MiniPrefs> }): Promise<ShellPrefs | null>
  onShellPrefs?(cb: (p: ShellPrefs) => void): () => void
  saveFile?(o: { name: string; text: string; kind: 'json' | 'lrc' }): Promise<SaveResult>
  openFile?(o: { kind: 'json' }): Promise<OpenResult>
}
const shell = () => (typeof window === 'undefined' ? undefined : (window.hibiq as unknown as ShellExtra | undefined))

export const MINI_DEFAULT: MiniPrefs = { size: 'medium', opacity: 0.9, snap: true }

/** Live shell prefs; null outside the desktop app (or before the first answer). */
export function useShellPrefs(): [ShellPrefs | null, (p: { hotkeys?: boolean; mini?: Partial<MiniPrefs> }) => void] {
  const [prefs, setPrefs] = useState<ShellPrefs | null>(null)
  useEffect(() => {
    const s = shell()
    if (!s?.shellPrefs) return
    let live = true
    void s.shellPrefs().then((p) => live && p && setPrefs(p))
    const off = s.onShellPrefs?.((p) => setPrefs(p))
    return () => {
      live = false
      off?.()
    }
  }, [])
  // optimistic, so a slider held down moves from its own last value, not the last answer
  const set = (p: { hotkeys?: boolean; mini?: Partial<MiniPrefs> }) => {
    setPrefs((cur) => (cur ? { ...cur, ...(p.hotkeys !== undefined && { hotkeys: p.hotkeys }), mini: { ...cur.mini, ...p.mini } } : cur))
    void shell()?.setShellPrefs?.(p).then((n) => n && setPrefs(n))
  }
  return [prefs, set]
}

export const getShellPrefs = () => shell()?.shellPrefs?.() ?? Promise.resolve(null)
export const setShellPrefs = (p: { hotkeys?: boolean; mini?: Partial<MiniPrefs> }) => shell()?.setShellPrefs?.(p) ?? Promise.resolve(null)

/** Save text to a file: the shell's save dialog on desktop, a download in the browser. */
export async function saveTextFile(name: string, text: string, kind: 'json' | 'lrc'): Promise<SaveResult> {
  const s = shell()
  if (s?.saveFile) return s.saveFile({ name, text, kind })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: kind === 'json' ? 'application/json' : 'text/plain' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  return { ok: true, name }
}

/** Pick a JSON file and read it: the shell's open dialog on desktop, a file input in the browser. */
export function openJsonFile(): Promise<OpenResult> {
  const s = shell()
  if (s?.openFile) return s.openFile({ kind: 'json' })
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'application/json,.json'
    input.hidden = true
    document.body.append(input) // a detached input may never fire change
    const done = (r: OpenResult) => {
      input.remove()
      resolve(r)
    }
    input.oncancel = () => done({ ok: false, canceled: true })
    input.onchange = async () => {
      const f = input.files?.[0]
      if (!f) return done({ ok: false, canceled: true })
      if (f.size > 2_000_000) return done({ ok: false, error: 'That file is too big to be HibiQ settings.' })
      done({ ok: true, text: await f.text() })
    }
    input.click()
  })
}

/** "CommandOrControl+Alt+[" -> "Ctrl Alt [" (Cmd on a Mac) */
export const prettyAccel = (a: string) => a.replace('CommandOrControl', /Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl').split('+').join(' ')
