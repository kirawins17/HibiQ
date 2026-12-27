export interface Word {
  text: string
  start: number // ms
  end: number // ms
  /** false when no space follows (CJK characters inside one phrase) */
  sp?: boolean
}

type LineKind = 'main' | 'backing'

export interface Line {
  index: number
  start: number
  end: number
  text: string
  words: Word[]
  kind: LineKind
  /**
   * From the parser: whatever other lines share this timestamp, joined by " / " (a translation, a
   * romanisation or both). In lyrics handed to a style: what the line means in English, nothing else.
   */
  translation?: string
  /** how the line sounds, in English letters (filled in by planEnglish, never by the parser) */
  letters?: string
}

/** How trustworthy the timing is: word tags, line tags, or our own estimate from plain text. */
export type Timing = 'word' | 'line' | 'estimated'

export interface Lyrics {
  lines: Line[]
  timing: Timing
  instrumental: boolean
  source: 'lrclib' | 'local' | 'demo'
  /** artist credit as written on the matched lyrics record (often lists features) */
  credit?: string
  /** set when timed from the original of a sped-up/slowed edit: playback speed relative to it */
  speed?: number
  /** length of the cut the lyrics record was synced to (ms), when the record says */
  recordMs?: number
}

export interface Track {
  /** Stable key: Spotify id, or a hash of title/artist for local files. */
  id: string
  title: string
  artist: string
  album: string
  durationMs: number
  artUrl?: string
  /** every credited artist, primary first (from the player plus metadata lookups) */
  artists?: string[]
}

export type LyricsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; lyrics: Lyrics }
  | { status: 'instrumental' }
  | { status: 'none' }
  | { status: 'error'; message: string }
