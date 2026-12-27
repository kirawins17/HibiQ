import type { BridgeMsg } from './bridge'

/** Spotify Free's ad breaks: named "Advertisement" or just "Spotify", or no album and no way to skip. */
export function isAd(m: Pick<BridgeMsg, 'title' | 'album' | 'appId' | 'controls'>): boolean {
  const spotify = /spotify/i.test(m.appId ?? '')
  return /^(advertisement|spotify)$/i.test((m.title ?? '').trim()) || (spotify && !m.album && m.controls?.next === false)
}
/** nothing is playing that HibiQ could show */
export const isIdle = (m: Pick<BridgeMsg, 'app' | 'title'>) => !m.app || !m.title
/** the same song reads as the same id, whatever app it plays in */
export const desktopTrackId = (m: Pick<BridgeMsg, 'title' | 'artist' | 'album'>) =>
  'desktop:' + Array.from(`${m.title}|${m.artist}|${m.album}`).reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7).toString(36)
