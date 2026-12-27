import { MAC_APP } from './platform'
import { NOT_ON_MAC, youTubeOff } from './noYouTube'
import { framedYT } from './youtubeFrame'

/** The YouTube IFrame player API, loaded once and shared by the automix decks, Drive and Car edit. */
export interface YTPlayer {
  loadVideoById: (o: { videoId: string; startSeconds: number }) => void
  cueVideoById: (o: { videoId: string; startSeconds: number }) => void
  playVideo: () => void
  pauseVideo: () => void
  mute: () => void
  unMute?: () => void
  stopVideo?: () => void
  setPlaybackRate?: (r: number) => void
  getPlaybackRate?: () => number
  seekTo: (s: number, allow: boolean) => void
  setVolume: (v: number) => void
  getCurrentTime: () => number
  getDuration: () => number
  getPlayerState: () => number
  getVideoData?: () => { video_id: string; author?: string; title?: string }
  getAvailableQualityLevels?: () => string[]
  getPlaybackQuality?: () => string
  getIframe?: () => HTMLIFrameElement
  destroy: () => void
}
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, o: object) => YTPlayer; PlayerState: { PLAYING: number; ENDED: number } }
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiReady: Promise<void> | null = null
export function loadYouTubeApi(): Promise<void> {
  if (MAC_APP) {
    if (youTubeOff()) return Promise.reject(new Error(NOT_ON_MAC))
    window.YT = framedYT
    return Promise.resolve()
  }
  apiReady ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve()
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prev?.()
      resolve()
    }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => {
      apiReady = null // allow a retry later
      reject(new Error('YouTube unreachable'))
    }
    document.head.appendChild(s)
  })
  return apiReady
}
