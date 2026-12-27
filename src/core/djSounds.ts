/**
 * The DJ's recorded sounds: short crops of real recordings, each credited to the video it came from
 * (menu, Credits, and docs/credits.md). Taking one down is deleting its row here and its file in
 * public/djmiz; everything that names it reads this list.
 */
import type { SoundKind } from './djplan'

export interface Clip {
  /** file name in public/djmiz, without .webm */
  id: string
  kind: SoundKind
  /** the uploader and the video the crop was taken from */
  by: string
  video: string
}
export const CLIPS: Clip[] = [
  { id: 'rewind-1', kind: 'rewind', by: 'MgLaEn', video: 'pxsC1z_EYDg' },
  { id: 'scratch-1', kind: 'scratch', by: 'SFX GARF', video: 'gHqYUkKXHPs' },
  { id: 'scratch-2', kind: 'scratch', by: 'SFX GARF', video: 'gHqYUkKXHPs' },
  { id: 'scratch-4', kind: 'scratch', by: 'Free Sounds Collection', video: 'c2xXmfb9iO8' },
  { id: 'riser-1', kind: 'riser', by: 'Sound Central', video: 'Am4wYTiHHx8' },
  { id: 'riser-2', kind: 'riser', by: 'Kundu shab', video: '01nkcrZjHLU' },
  { id: 'impact-1', kind: 'impact', by: 'as production', video: 'Yzq8c2Xv5IY' },
  { id: 'flex-bomb', kind: 'impact', by: 'PTW', video: 'lAFZnvTfFAs' },
]
export const clipUrl = (c: Clip) => `https://www.youtube.com/watch?v=${c.video}`
