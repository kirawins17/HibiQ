/**
 * Renderer side of the Windows media bridge. In the Electron app it talks to the main process
 * over IPC (preload exposes `window.hibiq`); in the browser it uses the dev/preview server's SSE
 * feed and a token-guarded POST for commands.
 */
export interface BridgeControls {
  play?: boolean
  pause?: boolean
  next?: boolean
  prev?: boolean
  seek?: boolean
  shuffle?: boolean
  repeat?: boolean
}

export interface BridgeMsg {
  ok: boolean
  ack?: string
  app?: boolean
  appId?: string
  appName?: string
  error?: string
  title?: string
  artist?: string
  album?: string
  albumArtist?: string
  playing?: boolean
  rate?: number
  shuffle?: boolean | null
  repeat?: 'none' | 'track' | 'list' | null
  positionMs?: number
  durationMs?: number
  updatedAt?: number
  now?: number
  controls?: BridgeControls
  volume?: number | null
  muted?: boolean | null
  art?: string | null
  token?: string
  /** how many outside apps are playing */
  playingApps?: number
}

export type BridgeCommand =
  | { cmd: 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'hush' | 'repick' }
  | { cmd: 'seek'; ms: number }
  | { cmd: 'volume'; value: number }
  | { cmd: 'mute' | 'shuffle'; on: boolean }
  | { cmd: 'repeat'; mode: 'none' | 'track' | 'list' }

interface HibiqShell {
  /** 'win32' or 'darwin' (src/core/platform.ts) */
  platform?: string
  /** a Mac: the small page YouTube's player lives in, and the word it answers to (src/core/youtubeFrame.ts) */
  player?: { url: string; token: string }
  /** only where the page cannot do it itself (a Mac): a folder the listener picked, read by the shell */
  folderPick?: (id: string) => Promise<string | null>
  folderList?: (id: string) => Promise<{ name: string | null; files: { path: string; size: number; at: number }[] } | null>
  folderRead?: (id: string, path: string) => Promise<ArrayBuffer>
  folderForget?: (id: string) => void
  battery?: () => Promise<{ charging: boolean; level: number } | null>
  shell: true
  onNowPlaying(cb: (line: string) => void): () => void
  command(c: BridgeCommand): Promise<boolean>
  toggleMini(on?: boolean): void
  pinMini?(on: boolean): void
  /** keyless YouTube Music search (InnerTube), done by the shell; raw JSON or null */
  deezer?(path: string): Promise<unknown>
  ytmSearch?(query: string, params?: string): Promise<unknown>
  /** YouTube Music's radio for one song (read-only, no account) */
  ytmRadio?(videoId: string): Promise<unknown>
  /** one page of a playlist (VL...) or an album page (MPREb_...); `more` is the next page's token */
  ytmList?(id: string, more?: string): Promise<unknown>
  ytLink?(o: { clientId: string; clientSecret?: string }): Promise<{ access_token?: string; refresh_token?: string; expires_in?: number; error?: string } | null>
  ytRefresh?(o: { clientId: string; clientSecret?: string; refreshToken: string }): Promise<{ access_token?: string; expires_in?: number; error?: string } | null>
  expand(): void
  publishStyles(list: { id: string; name: string }[], current: string): void
  onShell(cb: (m: { type: string; id?: string; what?: string; delta?: number }) => void): () => void
  log?(m: string): void
  /** Google Cast (src/core/cast.ts): speakers on this network; play these bytes on one; tell it something */
  castFind?(): Promise<{ id: string; name: string; model: string }[]>
  castStart?(id: string, bytes: Uint8Array, o: { mime: string; title: string; artist: string; at: number; play: boolean }, cb: (r: import('./cast').CastReport) => void): Promise<void>
  castCmd?(cmd: 'play' | 'pause' | 'seek' | 'volume' | 'stop', value?: number): void
  /** cast HibiQ's own sound, live */
  castLive?(id: string, o: { title: string; artist: string; mute: boolean }, cb: (r: import('./cast').CastReport) => void): Promise<void>
  /** this PC's speakers off (true) or back (false) during a live cast */
  castPcMute?(on: boolean): Promise<boolean>
  /** every other app's sound, live, HibiQ's own left out: 48 kHz stereo 16-bit; an empty chunk means it cannot be heard. Resolves to a stop */
  othersSound?(cb: (pcm: ArrayBuffer) => void): Promise<() => void>
  /** the last lines of the app's own log, for Pest control */
  logTail?(lines: number): Promise<string>
  /** a style or a game was just left: throw out what it used now */
  tidy?(): void
  /** bytes the browser engine keeps to load faster; `clear` empties it first. Settings and sign-ins are not part of it */
  /** 'can' asks if there is an uninstaller; 'clean' removes what can go while HibiQ is open; 'go' closes it, and the rest goes */
  uninstall?(step: 'can' | 'clean' | 'go'): Promise<unknown>
  webCache?(clear?: boolean): Promise<number>
  displayInfo?(): Promise<import('./hardware').DisplayInfo | null>
  onDisplay?(cb: (d: import('./hardware').DisplayInfo | null) => void): () => void
}
declare global {
  interface Window {
    hibiq?: HibiqShell
  }
}

export const inShell = () => typeof window !== 'undefined' && !!window.hibiq

let token = ''

// the shell keeps one listener per window, so everyone here shares it
const listeners = new Set<(line: string) => void>()
let stopShell: (() => void) | null = null

export function connectBridge(onMsg: (m: BridgeMsg) => void, onError: () => void): () => void {
  const handle = (line: string) => {
    try {
      const m = JSON.parse(line) as BridgeMsg & { type?: string }
      if (m.type === 'hello' && m.token) {
        token = m.token
        return
      }
      if (m.ack) return
      onMsg(m)
    } catch {
      /* ignore partial lines */
    }
  }
  if (window.hibiq) {
    listeners.add(handle)
    // asked again for each newcomer: the shell answers a new listener with what plays now
    const old = stopShell
    stopShell = window.hibiq.onNowPlaying((line) => listeners.forEach((f) => f(line)))
    old?.()
    return () => {
      listeners.delete(handle)
      if (listeners.size) return
      stopShell?.()
      stopShell = null
    }
  }
  const es = new EventSource('/__nowplaying')
  es.onmessage = (ev) => handle(ev.data)
  es.onerror = onError
  return () => es.close()
}

export async function sendCommand(c: BridgeCommand): Promise<boolean> {
  if (window.hibiq) return window.hibiq.command(c)
  try {
    const res = await fetch('/__nowplaying/cmd', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hibiq-Token': token },
      body: JSON.stringify(c),
    })
    return res.ok
  } catch {
    return false
  }
}
