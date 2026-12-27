/**
 * When the decorative loops and the system-audio beat feed need to run. Plain functions so the
 * decisions can be tested without the app (src/core/loops.test.ts).
 */
import type { AudioSourceKind } from './audio'

/** Idle rate for loops whose picture changes slowly (the edge light drift, the metal rim). */
export const IDLE_FPS = 30

/**
 * True when a loop capped at `fps` should draw this frame. Every capped loop counts in the same
 * 1/fps slots of the page clock, so they all draw on the same frames: two 30 fps loops a frame apart
 * would make the window repaint 60 times a second anyway.
 */
export const frameDue = (now: number, last: number, fps: number) => !fps || Math.floor((now * fps) / 1000) !== Math.floor((last * fps) / 1000)

/**
 * Edge light: 'stop' while nobody can see it, 'static' when nothing it draws changes (a poll every
 * so often instead of a frame loop), 'idle' for slow drift without sound and for a tube that only
 * breathes (30 fps), 'full' while sound moves its lights or an effect flashes it.
 */
export type EdgePace = 'stop' | 'static' | 'idle' | 'full'
export function edgePace(i: { hidden: boolean; reduced: boolean; animation: string; camBeat: boolean; audioLive: boolean; fxActive: boolean; playing?: boolean }): EdgePace {
  if (i.hidden) return 'stop'
  if (i.fxActive) return 'full'
  // a soft tube that only swells looks the same at the idle rate, on the frames the other slow loops draw on
  if (i.audioLive) return i.animation === 'breathe' || i.animation === 'none' ? 'idle' : 'full'
  // beat ripples and moving words are fast: every frame while a song plays
  if (i.playing && !i.reduced && (i.animation === 'beat' || i.animation === 'marquee')) return 'full'
  const still = (i.reduced || i.animation === 'none') && (i.reduced || !i.camBeat)
  return still ? 'static' : 'idle'
}

/**
 * The shell's loopback beat feed (Tauri: 25 IPC chunks a second). Wanted only while something is
 * playing and the window can be seen.
 */
export function feedWanted(i: { mode: string; playing: boolean; hidden: boolean }) {
  return i.mode !== 'none' && i.playing && !i.hidden
}

/**
 * Starts the feed as soon as it is wanted and stops it `graceMs` after it is not (a skip or a
 * short pause must not restart the capture). It only stops what it started itself, and only
 * starts when no source (mic, local file, the user's own choice) is already running.
 */
export function createFeed(io: { kind: () => AudioSourceKind; start: () => Promise<void> | void; stop: () => void; graceMs?: number }) {
  let ours = false
  let pending = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const clear = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }
  return {
    set(want: boolean) {
      if (want) {
        clear()
        if (pending) return
        const k = io.kind()
        if (k === 'off') {
          pending = ours = true
          Promise.resolve(io.start()).then(() => void (pending = false), () => void (pending = ours = false))
        } else if (k !== 'tab') ours = false // someone else took over
      } else if (ours && !timer) {
        timer = setTimeout(() => {
          timer = null
          ours = false
          if (io.kind() === 'tab') io.stop()
        }, io.graceMs ?? 4000)
      }
    },
    /** the page is going away or reloading: release the capture now */
    dispose() {
      clear()
      if (ours && io.kind() === 'tab') io.stop()
      ours = false
    },
    get started() { return ours },
  }
}
