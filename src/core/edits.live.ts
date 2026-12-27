/**
 * Live check of sped-up / slowed / nightcore handling on real edit uploads found on LRCLIB
 * (titles, uploader names and lengths as listed there). Run: LIVE=1 npx vitest run
 */
import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadLyrics } from './lyrics/lrclib'
import type { Track } from './lyrics/types'

const T = (title: string, artist: string, sec: number, kind: string) => ({ kind, id: `edit-${title}`, title, artist, album: '', durationMs: sec * 1000 }) as Track & { kind: string }
const TRACKS = [
  T('moral of the story - slowed + reverb', 'slowed + reverb tazzy', 252, 'slowed edit, no lyrics of its own'),
  T('Flores (Sped Up)', 'sped up nightcore', 138, 'sped-up edit, no lyrics of its own'),
  T('Starships (Sped Up)', 'Sped Up Mage', 106, 'sped-up edit, very short (likely a cut, not only faster)'),
  T('Firework (Sped Up)', 'Sped Up Tunes', 144, 'edit with its own synced lyrics'),
]

describe('edit handling (live)', () => {
  const rows: unknown[] = []
  for (const t of TRACKS) {
    it(`${t.kind}: ${t.title}`, async () => {
      const s = await loadLyrics(t)
      const row: Record<string, unknown> = { kind: t.kind, track: `${t.artist} - ${t.title}`, status: s.status }
      if (s.status === 'ready') {
        const L = s.lyrics.lines
        Object.assign(row, { speed: s.lyrics.speed ?? null, from: s.lyrics.credit, lines: L.length, firstLineS: +(L[0].start / 1000).toFixed(1), lastLineS: +(L.at(-1)!.start / 1000).toFixed(1) })
        expect(L.at(-1)!.start).toBeLessThan(t.durationMs + 2000)
      }
      rows.push(row)
      writeFileSync('reference/edit-tracks.json', JSON.stringify(rows, null, 2))
    })
  }
})
