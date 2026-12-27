import { connectBridge, type BridgeMsg } from './bridge'
import { useCast } from './cast'
import { showToast } from '@/state/toast'
import { usePlayback } from '@/state/playback'

const LOYAL_TEXT = "Stay loyal to one. Don't enjoy threesomes."
export const LOYAL_MS = 3000

interface Timers {
  set: (f: () => void, ms: number) => unknown
  clear: (h: unknown) => void
}

/**
 * Warns once per overlap when Spotify (seen through the bridge) and HibiQ's own YouTube player
 * have both been playing for LOYAL_MS. Casting never warns. The overlap ends when either one stops,
 * so the next overlap can warn again.
 */
export function createLoyal(warn: () => void, t: Timers = { set: (f, ms) => window.setTimeout(f, ms), clear: (h) => window.clearTimeout(h as number) }) {
  let bridge = false
  let app = false
  let casting = false
  let warned = false
  let timer: unknown = null
  const stop = () => {
    if (timer !== null) t.clear(timer)
    timer = null
  }
  const check = () => {
    if (!(bridge && app)) {
      stop()
      warned = false
      return
    }
    if (casting) return stop()
    if (warned || timer !== null) return
    timer = t.set(() => {
      timer = null
      if (bridge && app && !casting && !warned) {
        warned = true
        warn()
      }
    }, LOYAL_MS)
  }
  return {
    update(p: { bridge?: boolean; app?: boolean; casting?: boolean }) {
      if (p.bridge !== undefined) bridge = p.bridge
      if (p.app !== undefined) app = p.app
      if (p.casting !== undefined) casting = p.casting
      check()
    },
    dispose: stop,
  }
}

const castOn = (c: ReturnType<typeof useCast.getState>) => !!c.device && c.state !== 'ended'
const appOn = (p: ReturnType<typeof usePlayback.getState>) => p.mode === 'mix' && p.playing
/** Spotify itself, playing now: a browser, a speaker's own page or any other app on this PC never counts */
export const spotifyOn = (m: Pick<BridgeMsg, 'ok' | 'playing' | 'appId' | 'appName'>) => !!m.ok && !!m.playing && /^spotify/i.test(m.appId || m.appName || '')

/** Mount once from App. Returns the cleanup. */
export function startLoyal(): () => void {
  const loyal = createLoyal(() => showToast(LOYAL_TEXT))
  loyal.update({ app: appOn(usePlayback.getState()), casting: castOn(useCast.getState()) })
  const unPb = usePlayback.subscribe((p) => loyal.update({ app: appOn(p) }))
  const unCast = useCast.subscribe((c) => loyal.update({ casting: castOn(c) }))
  let pretend = false // a test says what Spotify does: the real answer must not talk over it
  const unBridge = connectBridge((m: BridgeMsg) => !pretend && loyal.update({ bridge: spotifyOn(m) }), () => loyal.update({ bridge: false }))
  // tests can inject the PC player state without a real player
  ;(window as unknown as { __hibiqLoyalBridge?: (on: boolean) => void }).__hibiqLoyalBridge = (on) => {
    pretend = true
    loyal.update({ bridge: on })
  }
  return () => {
    unPb()
    unCast()
    unBridge()
    loyal.dispose()
  }
}
