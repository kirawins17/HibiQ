/**
 * The song's beat without hearing it. YouTube plays in its own frame, so most of the time nothing
 * is analysed; the beat then comes from the song's BPM (tempo.ts) and the playback clock. Its phase
 * is lined up with the lyrics: a sung line almost always starts on a beat, so the beat grid is
 * counted from the latest line that has started. With no lyric times it counts from the song's start.
 * When real audio is analysed (audio.ts), its onsets win.
 */
import { clock } from './clock'
import { bpmFor } from './tempo'
import { audioKind, levels, tempo } from './audio'
import { usePlayback } from '@/state/playback'

/** fold a listed BPM into the range where a pulse feels like the beat, not half or double of it */
export function foldBpm(bpm: number) {
  if (!(bpm > 0)) return 0
  while (bpm < 72) bpm *= 2
  while (bpm > 165) bpm /= 2
  return bpm
}

/** the index of the last start at or before t (starts sorted), or -1 */
function lastAtOrBefore(starts: number[], t: number) {
  let lo = 0, hi = starts.length - 1, at = -1
  while (lo <= hi) {
    const m = (lo + hi) >> 1
    if (starts[m] <= t) (at = m), (lo = m + 1)
    else hi = m - 1
  }
  return at
}

/**
 * Where in the beat a moment of the song is. `phase` runs 0..1 from one beat to the next, `n`
 * counts beats from the anchor (a line start, or 0), and `bar` is true on every fourth one from it.
 * Exported for tests.
 */
export function beatAt(posMs: number, bpm: number, starts: number[]) {
  const period = 60000 / bpm
  const i = lastAtOrBefore(starts, posMs)
  const anchor = i >= 0 ? starts[i] : 0
  const beats = (posMs - anchor) / period
  const n = Math.floor(beats)
  // a beat id that stays the same between frames but changes on every beat, across line anchors too
  return { phase: beats - n, n, bar: ((n % 4) + 4) % 4 === 0, id: `${i}:${n}`, period }
}

/** a 0..1 flash that lands on the beat and dies away before the next */
export const beatFlash = (phase: number, period: number) => Math.exp(-(phase * period) / Math.min(140, period * 0.22))

const state = { bpm: 0, starts: [] as number[], track: '' }
/** read per frame by the edge light: how hard the beat is now, its id, whether it opens a bar, and its length in ms */
export const beat = { pulse: 0, id: '', bar: false, period: 500, phase: 0, known: false }

let wired = false
function wire() {
  if (wired) return
  wired = true
  const look = (s = usePlayback.getState()) => {
    const t = s.track
    const key = t ? `${t.title}|${t.artist}` : ''
    if (key !== state.track) {
      state.track = key
      state.bpm = 0
      if (t) void bpmFor(t.title, t.artist).then((b) => { if (state.track === key) state.bpm = foldBpm(b) }).catch(() => {})
    }
    const ly = s.lyrics.status === 'ready' && s.lyrics.lyrics.timing !== 'estimated' ? s.lyrics.lyrics.lines : []
    state.starts = ly.filter((l) => l.kind !== 'backing').map((l) => l.start)
  }
  look()
  usePlayback.subscribe((s) => look(s))
}

/** move the beat on to `now` (performance time); returns the same `beat` object */
export function tickBeat() {
  wire()
  if (audioKind() !== 'off') {
    // real onsets: the analysed beat, its own period, and a new id whenever an onset lands
    beat.pulse = levels.beat
    beat.period = tempo.period ? tempo.period * 1000 : 500
    beat.id = String(tempo.lastOnset)
    beat.bar = false
    beat.known = true
    return beat
  }
  beat.known = !!state.bpm
  if (!clock.isPlaying()) {
    beat.pulse = 0
    return beat
  }
  // until (or unless) the BPM is found, a moderate 100 still lands its beats on the lyric lines
  const b = beatAt(clock.now(), state.bpm || 100, state.starts)
  beat.pulse = beatFlash(b.phase, b.period) * (b.bar ? 1 : 0.72)
  beat.id = b.id
  beat.bar = b.bar
  beat.period = b.period
  beat.phase = b.phase
  return beat
}
