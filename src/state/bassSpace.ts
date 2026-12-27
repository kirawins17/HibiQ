import { useEffect } from 'react'
import { create } from 'zustand'
import { cleanSettings, fxTarget, getFxStatus, setFx, startApps, startLocal, stopFx, subscribeFx, type FxSettings } from '@/core/soundfx'
import { inShell } from '@/core/bridge'
import { usePlayback } from './playback'

/**
 * Bass + space for the whole app: the switch, its settings (kept under their old key) and the follower
 * that points the effect at whatever plays now. It used to live inside Neon, looked at the music only at
 * the moment of the click and stopped when the style changed.
 */
const KEY = 'hibiq.soundfx'
type Saved = FxSettings & { on: boolean }

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>
    return { on: s?.on === true, ...cleanSettings(s) }
  } catch {
    return { on: false, ...cleanSettings(null) }
  }
}

export const useBassSpace = create<Saved & { set: (p: Partial<Saved>) => void }>((set, get) => ({
  ...load(),
  set(p) {
    const { on, bass, space, room } = { ...get(), ...p }
    const next = { on, ...cleanSettings({ bass, space, room }) }
    set(next)
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private mode */ }
  },
}))

/** what it can work on right now */
export function useFxTarget() {
  const mode = usePlayback((x) => x.mode)
  return fxTarget({ mode, shell: inShell() })
}

/** how long other apps stay heard after a pause, so the room rings out and a short pause costs nothing */
const LINGER_MS = 8000

/** mounted once, in App */
export function useBassSpaceEngine(audio: () => HTMLAudioElement | null) {
  const { on, bass, space, room } = useBassSpace()
  const playing = usePlayback((x) => x.playing)
  const { kind } = useFxTarget()
  useEffect(() => setFx({ bass, space, room }), [bass, space, room])
  useEffect(() => {
    const st = getFxStatus()
    if (!on || (kind !== 'local' && kind !== 'apps')) {
      if (st.state !== 'error' && st.state !== 'off') void stopFx()
      return
    }
    if (!playing) {
      const t = window.setTimeout(() => void stopFx(), LINGER_MS)
      return () => clearTimeout(t)
    }
    if ((st.state === 'on' || st.state === 'starting') && st.mode === kind) return
    const el = audio()
    if (kind === 'apps') void startApps()
    else if (el) void startLocal(el)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, kind, playing])
  useEffect(() => {
    // a refusal or the runaway guard turns the switch off, so it never starts again by itself
    const off = subscribeFx(() => {
      if (getFxStatus().state === 'error' && useBassSpace.getState().on) useBassSpace.getState().set({ on: false })
    })
    const leave = () => void stopFx() // a reload must not leave the shell's capture running
    window.addEventListener('pagehide', leave)
    return () => {
      off()
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [])
}
