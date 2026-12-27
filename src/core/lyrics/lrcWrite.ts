import type { Lyrics, Track } from './types'

/** mm:ss.xx (LRC uses hundredths); negative times clamp to zero */
export function lrcStamp(ms: number): string {
  const cs = Math.max(0, Math.round(ms / 10))
  const m = Math.floor(cs / 6000)
  const s = Math.floor((cs % 6000) / 100)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

const tag = (v: string) => v.replace(/[\r\n]+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').trim()

/**
 * The loaded lyrics as an .lrc file. `offsetMs` is the song's saved offset (positive shows lyrics
 * later), so the file plays in time without it. Translations go on a second line with the same
 * stamp, word timing as enhanced `<mm:ss.xx>` tags, and long gaps as blank lines.
 */
export function toLrc(lyrics: Lyrics, track: Pick<Track, 'title' | 'artist' | 'album' | 'durationMs'>, offsetMs = 0): string {
  const at = (t: number) => lrcStamp(t + offsetMs)
  const head = [`[ti:${tag(track.title)}]`, `[ar:${tag(track.artist)}]`]
  if (track.album) head.push(`[al:${tag(track.album)}]`)
  if (track.durationMs > 0) head.push(`[length:${lrcStamp(track.durationMs).slice(0, 5)}]`)
  head.push('[re:HibiQ]')
  const body: string[] = []
  lyrics.lines.forEach((l, i) => {
    const words = lyrics.timing === 'word' && l.words.length > 1
    const text = words ? l.words.map((w, j) => `<${at(w.start)}>${w.text}${w.sp === false || j === l.words.length - 1 ? '' : ' '}`).join('') : l.text
    body.push(`[${at(l.start)}]${text}`)
    if (l.translation) body.push(`[${at(l.start)}]${l.translation}`)
    const next = lyrics.lines[i + 1]
    // an instrumental break: end the line so players don't hold it until the next one
    if (!next || next.start - l.end > 3000) body.push(`[${at(l.end)}]`)
  })
  return [...head, '', ...body, ''].join('\n')
}

/** a safe file name: "Artist - Title.lrc" */
export function lrcFileName(track: Pick<Track, 'title' | 'artist'>): string {
  const clean = (s: string) => s.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim()
  const name = [clean(track.artist), clean(track.title)].filter(Boolean).join(' - ').slice(0, 120).replace(/[. ]+$/, '')
  return `${name || 'lyrics'}.lrc`
}
