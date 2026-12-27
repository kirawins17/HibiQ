/**
 * YouTube's player for the Mac app. The app's page is tauri://, and YouTube refuses a page without a web address behind it
 * (error 153). So each player sits in a frame that shows the shell's own small page (src-tauri/src/os/macos/player.html);
 * this class is that player to the rest of the app, with the calls and events of YouTube's own.
 */
import { youTubeFailed } from './noYouTube'
import type { YTPlayer } from './youtube'

type Heard = (e: { target: YTPlayer; data: number }) => void
interface Options {
  width?: string | number
  height?: string | number
  videoId?: string
  host?: string
  playerVars?: Record<string, unknown>
  events?: Partial<Record<string, Heard>>
}
interface Now {
  at: number // performance.now() when it came in: the frame's own clock is not needed, and a corrected clock moves nothing
  time: number
  duration: number
  state: number
  rate: number
  data: { video_id: string; author: string; title: string }
  levels: string[]
  quality: string
}
/** the page answers within a moment; this long without a word means it is not allowed to load */
const SILENT_MS = 10_000
/** the time is read five times a second; between two readings it runs on, but never far on its own */
const RUN_ON_S = 1.5

/** how far the last player came, for the test on a Mac (watch.js) */
export const youTubeSteps: { step: string; error: number | null } = { step: 'none', error: null }
;(window as unknown as Record<string, unknown>).__hibiqYouTube = youTubeSteps

class FramedPlayer implements YTPlayer {
  private readonly frame = document.createElement('iframe')
  private readonly to = window.hibiq!.player!
  private readonly o: Options
  private readonly late: number
  private now: Now = { at: 0, time: 0, duration: 0, state: -1, rate: 1, data: { video_id: '', author: '', title: '' }, levels: [], quality: '' }

  constructor(el: HTMLElement, o: Options) {
    this.o = o
    const f = this.frame
    f.title = 'YouTube video player'
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'
    f.width = String(o.width ?? 640)
    f.height = String(o.height ?? 360)
    f.src = this.to.url
    addEventListener('message', this.hear)
    this.late = window.setTimeout(() => youTubeFailed('its page did not answer'), SILENT_MS)
    youTubeSteps.step = 'asked'
    el.replaceWith(f)
  }

  private readonly hear = (e: MessageEvent) => {
    const m = e.data as { token?: string; now?: Now; event?: string; data?: number | null } | null
    if (e.source !== this.frame.contentWindow || e.origin !== new URL(this.to.url).origin || m?.token !== this.to.token) return
    if (m.now) return void (this.now = { ...m.now, at: performance.now() })
    const { event } = m
    if (!event) return
    if (event === 'onPage') {
      clearTimeout(this.late)
      const { events: _, ...o } = this.o
      this.send({ make: o })
    }
    if (event === 'onStateChange') youTubeSteps.step = `state ${m.data}`
    else if (event === 'onError') youTubeSteps.error = m.data ?? null
    else youTubeSteps.step = event
    // the page itself is refused: no other video would play either
    if (event === 'onError' && m.data === 153) youTubeFailed('YouTube refused its page (error 153)')
    this.o.events?.[event]?.({ target: this, data: m.data ?? 0 })
  }
  private send(m: object) {
    this.frame.contentWindow?.postMessage({ token: this.to.token, ...m }, new URL(this.to.url).origin)
  }
  private call = (name: string, ...args: unknown[]) => this.send({ call: name, args })

  loadVideoById = (o: { videoId: string; startSeconds: number }) => this.call('loadVideoById', o)
  cueVideoById = (o: { videoId: string; startSeconds: number }) => this.call('cueVideoById', o)
  playVideo = () => this.call('playVideo')
  pauseVideo = () => this.call('pauseVideo')
  stopVideo = () => this.call('stopVideo')
  mute = () => this.call('mute')
  unMute = () => this.call('unMute')
  seekTo = (s: number, allow: boolean) => this.call('seekTo', s, allow)
  setVolume = (v: number) => this.call('setVolume', v)
  setPlaybackRate = (r: number) => this.call('setPlaybackRate', r)
  setOption = (module: string, key: string, value: object) => this.call('setOption', module, key, value)
  unloadModule = (module: string) => this.call('unloadModule', module)
  getCurrentTime = () => {
    const { at, time, duration, state, rate } = this.now
    if (state !== 1) return time
    const t = time + Math.min(RUN_ON_S, Math.max(0, (performance.now() - at) / 1000)) * rate
    return duration ? Math.min(t, duration) : t
  }
  getDuration = () => this.now.duration
  getPlayerState = () => this.now.state
  getPlaybackRate = () => this.now.rate
  getVideoData = () => this.now.data
  getAvailableQualityLevels = () => this.now.levels
  getPlaybackQuality = () => this.now.quality
  getIframe = () => this.frame
  destroy = () => {
    clearTimeout(this.late)
    removeEventListener('message', this.hear)
    this.frame.remove()
  }
}

/** stands in for the script YouTube's own player comes with */
export const framedYT = { Player: FramedPlayer as unknown as NonNullable<Window['YT']>['Player'], PlayerState: { PLAYING: 1, ENDED: 0 } }
