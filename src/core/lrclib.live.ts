/**
 * Live LRCLIB check on varied tracks, using Spotify-style metadata (titles with suffixes, feat.
 * credits, Spotify-style durations; Weightless and Hurt Feelings durations are approximate). Run: LIVE=1 npx vitest run
 * Writes reference/sync-tracks.json with what was matched and how it is timed.
 */
import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { findRecord, lyricsFromRecord } from './lyrics/lrclib'
import type { Track } from './lyrics/types'

const TRACKS: (Track & { kind: string })[] = [
  { kind: 'pop', id: 'live-1', title: 'Blinding Lights', artist: 'The Weeknd', album: 'After Hours', durationMs: 200040 },
  { kind: 'rap, fast lines', id: 'live-2', title: 'Rap God', artist: 'Eminem', album: 'The Marshall Mathers LP2 (Deluxe)', durationMs: 363520 },
  { kind: 'ballad', id: 'live-3', title: 'Someone Like You', artist: 'Adele', album: '21', durationMs: 285240 },
  { kind: 'non-English (Spanish)', id: 'live-4', title: 'Despacito', artist: 'Luis Fonsi, Daddy Yankee', album: 'VIDA', durationMs: 229360 },
  { kind: 'non-English (Japanese)', id: 'live-5', title: 'Lemon', artist: '米津玄師', album: 'Lemon', durationMs: 255626 },
  { kind: 'remaster suffix', id: 'live-6', title: 'Bohemian Rhapsody - Remastered 2011', artist: 'Queen', album: 'A Night At The Opera (2011 Remaster)', durationMs: 354320 },
  { kind: 'feat. credit (the reel song)', id: 'live-7', title: 'Flashing Lights', artist: 'Kanye West, Dwele', album: 'Graduation', durationMs: 237506 },
  { kind: 'instrumental', id: 'live-8', title: 'Weightless', artist: 'Marconi Union', album: 'Weightless (Ambient Transmission Vol. 2)', durationMs: 480000 },
  { kind: 'not on LRCLIB', id: 'live-9', title: 'Hurt Feelings', artist: 'Flight of the Conchords', album: 'Flight of the Conchords', durationMs: 263000 },
  { kind: 'plain lyrics only (no sync)', id: 'live-10', title: 'what love is - acoustic demo', artist: 'loser_theorem', album: 'throwaways (acoustic demo)', durationMs: 131000 },
]

describe('LRCLIB live matching', () => {
  const report: unknown[] = []
  for (const t of TRACKS) {
    it(`${t.kind}: ${t.title}`, async () => {
      const r = await findRecord(t)
      const state = r ? lyricsFromRecord(r, t) : { status: 'none' as const }
      const row: Record<string, unknown> = { kind: t.kind, query: `${t.artist} - ${t.title}`, status: state.status }
      if (r) Object.assign(row, { matched: `${r.artistName} - ${r.trackName}`, durationDiffS: +(r.duration - t.durationMs / 1000).toFixed(1), hasSynced: !!r.syncedLyrics, instrumental: r.instrumental })
      if (state.status === 'ready') {
        const L = state.lyrics.lines
        const monotonic = L.every((l, i) => i === 0 || l.start >= L[i - 1].start)
        const wordsOk = L.every((l) => l.words.every((w, j) => w.end >= w.start && (j === 0 || w.start >= l.words[j - 1].start) && w.start >= l.start - 1))
        const wps = L.map((l) => l.words.length / Math.max(0.3, (l.end - l.start) / 1000))
        Object.assign(row, { timing: state.lyrics.timing, lines: L.length, firstLineS: +(L[0].start / 1000).toFixed(2), lastLineS: +(L.at(-1)!.start / 1000).toFixed(2), maxWordsPerSec: +Math.max(...wps).toFixed(1), monotonic, wordsOk, sample: L[Math.floor(L.length / 3)].text, translations: L.filter((l) => l.translation).length })
        expect(monotonic).toBe(true)
        expect(wordsOk).toBe(true)
        expect(L.at(-1)!.start).toBeLessThan(t.durationMs + 3000)
      }
      report.push(row)
      writeFileSync('reference/sync-tracks.json', JSON.stringify(report, null, 2))
    })
  }
})
